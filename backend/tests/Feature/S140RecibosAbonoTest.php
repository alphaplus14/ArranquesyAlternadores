<?php

use App\Enums\Rol;
use App\Models\AbonoCliente;
use App\Models\AplicacionSaldoFavor;
use App\Models\Cliente;
use App\Models\ReciboAbono;
use App\Services\CajaService;
use App\Services\CarteraService;
use App\Services\VencimientoService;
use App\Support\RangoFechas;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

/*
 * S-140 (RF-15, RF-17, RF-18, RF-24 a RF-26; ajusta S-79, S-104, S-105): recibo de abono. Un pago del
 * cliente se reparte en varias facturas o remisiones (más antiguas o más nuevas primero, o a mano); lo
 * que sobra queda como saldo a favor, que se aplica después sin mover la caja. Se anula completo.
 */

beforeEach(function () {
    sembrarDemo();
    Carbon::setTestNow('2026-12-02 15:00:00'); // 10:00 en Bogotá
});

afterEach(fn () => Carbon::setTestNow());

/**
 * Tres facturas a crédito de un cliente, de la más antigua a la más nueva (300.000, 400.000, 500.000).
 *
 * @return array{0: Cliente, 1: int, 2: int, 3: int}
 */
function s140Cliente(array $precios = [300000, 400000, 500000]): array
{
    $cliente = Cliente::factory()->create();
    $ids = [];
    foreach ($precios as $i => $precio) {
        [$venta] = ventaCredito($cliente, [$precio]);
        fecharVenta($venta, '2026-11-'.str_pad((string) (10 + $i), 2, '0', STR_PAD_LEFT), '2026-12-30');
        $ids[] = $venta;
    }

    return [$cliente, ...$ids];
}

function s140Recibo(Cliente $cliente, mixed $valor, array $aplicaciones, array $extra = [])
{
    return test()->postJson("/api/clientes/{$cliente->id}/recibos", ['valor' => $valor, 'cuenta_pago_id' => cuentaEfectivo()->id, 'aplicaciones' => $aplicaciones, ...$extra]);
}

function s140Pendiente(Cliente $cliente, int $venta): string
{
    return app(CarteraService::class)->pendienteDeVenta($cliente, $venta);
}

it('S-140: «más antiguas primero» reparte $800.000 en las facturas más viejas hasta agotarlo', function () {
    [$cliente, $a, $b, $c] = s140Cliente();
    actuarComo(Rol::Mostrador);

    $r = $this->getJson("/api/clientes/{$cliente->id}/recibos/propuesta?modo=antiguas&valor=800000")->assertOk();

    expect($r->json('aplicaciones'))->toBe([
        ['venta_id' => $a, 'valor' => '300000.00', 'pendiente' => '300000.00'],
        ['venta_id' => $b, 'valor' => '400000.00', 'pendiente' => '400000.00'],
        ['venta_id' => $c, 'valor' => '100000.00', 'pendiente' => '500000.00'],
    ])->and($r->json('aplicado'))->toBe('800000.00')->and($r->json('saldo_a_favor'))->toBe('0.00');
});

it('S-140: «más nuevas primero» empieza por la factura de cierre más reciente', function () {
    [$cliente, $a, $b, $c] = s140Cliente();
    actuarComo(Rol::Mostrador);

    $r = $this->getJson("/api/clientes/{$cliente->id}/recibos/propuesta?modo=nuevas&valor=800000")->assertOk();

    expect(array_column($r->json('aplicaciones'), 'valor', 'venta_id'))->toBe([$c => '500000.00', $b => '300000.00']);
});

it('S-140: la propuesta de un valor mayor a la deuda deja el resto como saldo a favor y no escribe nada', function () {
    [$cliente] = s140Cliente([100000]);
    actuarComo(Rol::Mostrador);

    $r = $this->getJson("/api/clientes/{$cliente->id}/recibos/propuesta?modo=antiguas&valor=150000")->assertOk();

    expect($r->json('aplicado'))->toBe('100000.00')->and($r->json('saldo_a_favor'))->toBe('50000.00')
        ->and(ReciboAbono::count())->toBe(0)->and(AbonoCliente::count())->toBe(0);
});

it('S-140: un recibo de $800.000 entra UNA vez a la caja por el total y baja cada factura lo aplicado', function () {
    [$cliente, $a, $b, $c] = s140Cliente();
    actuarComo(Rol::Mostrador);

    $respuesta = s140Recibo($cliente, 800000, [
        ['venta_id' => $a, 'valor' => 300000], ['venta_id' => $b, 'valor' => 400000], ['venta_id' => $c, 'valor' => 100000],
    ])->assertCreated();

    expect($respuesta->json('recibo.valor'))->toBe('800000.00')
        ->and($respuesta->json('resumen.saldo'))->toBe('400000.00')
        ->and(s140Pendiente($cliente, $a))->toBe('0.00')->and(s140Pendiente($cliente, $b))->toBe('0.00')
        ->and(s140Pendiente($cliente, $c))->toBe('400000.00');

    $dia = $this->getJson('/api/caja/dias/'.RangoFechas::hoy())->assertOk();
    expect($dia->json('resumen.efectivo.recaudo'))->toBe('800000.00')
        ->and($dia->json('abonos'))->toHaveCount(1)
        ->and($dia->json('abonos.0.valor'))->toBe('800000.00')
        ->and($dia->json('abonos.0.recibo_id'))->toBe($respuesta->json('recibo.id'))
        ->and($dia->json('abonos_totales'))->toBe(['cantidad' => 1, 'total' => '800000.00']);
});

it('S-140: el mostrador reparte a mano y marca solo algunas facturas, parcial sobre la elegida', function () {
    [$cliente, $a, $b, $c] = s140Cliente();
    actuarComo(Rol::Mostrador);

    s140Recibo($cliente, 250000, [['venta_id' => $b, 'valor' => 150000], ['venta_id' => $c, 'valor' => 100000]])->assertCreated();

    expect(s140Pendiente($cliente, $a))->toBe('300000.00')
        ->and(s140Pendiente($cliente, $b))->toBe('250000.00')
        ->and(s140Pendiente($cliente, $c))->toBe('400000.00');
});

it('S-140: lo que sobra queda como saldo a favor (suma exacta), no se rechaza ni se reparte solo a otras facturas', function () {
    [$cliente, $a, $b] = s140Cliente([100000, 200000]);
    actuarComo(Rol::Mostrador);

    $r = s140Recibo($cliente, '150000.50', [['venta_id' => $a, 'valor' => 100000]])->assertCreated();

    $filas = AbonoCliente::where('recibo_id', $r->json('recibo.id'))->orderBy('id')->get();
    expect($filas)->toHaveCount(2)
        ->and((string) $filas[1]->valor)->toBe('50000.50')->and($filas[1]->saldo_a_favor)->toBeTrue()->and($filas[1]->venta_id)->toBeNull()
        ->and(bcadd((string) $filas[0]->valor, (string) $filas[1]->valor, 2))->toBe('150000.50')
        // La otra factura sigue debiéndose completa: el saldo a favor no se come sola (no hay FIFO).
        ->and(s140Pendiente($cliente, $b))->toBe('200000.00')
        ->and($r->json('resumen.a_favor_disponible'))->toBe('50000.50')
        ->and($r->json('resumen.saldo'))->toBe('149999.50');
});

it('S-140: un recibo puede quedar todo como saldo a favor (sin facturas marcadas)', function () {
    [$cliente, $a] = s140Cliente([100000]);
    actuarComo(Rol::Mostrador);

    $r = s140Recibo($cliente, 40000, [])->assertCreated();

    expect($r->json('resumen.a_favor_disponible'))->toBe('40000.00')
        ->and(s140Pendiente($cliente, $a))->toBe('100000.00');
});

it('S-140: rechaza aplicar más que el pendiente, más que lo recibido, una factura repetida o ajena', function () {
    [$cliente, $a, $b] = s140Cliente([100000, 200000]);
    [$otro, $ajena] = s140Cliente([50000]);
    actuarComo(Rol::Mostrador);

    s140Recibo($cliente, 500000, [['venta_id' => $a, 'valor' => 100001]])->assertUnprocessable()
        ->assertJsonPath('campo', 'aplicaciones')->assertJsonPath('pendiente', '100000.00');
    s140Recibo($cliente, 100000, [['venta_id' => $a, 'valor' => 60000], ['venta_id' => $b, 'valor' => 60000]])->assertUnprocessable()
        ->assertJsonPath('message', 'Lo aplicado a las facturas supera lo recibido.');
    s140Recibo($cliente, 500000, [['venta_id' => $a, 'valor' => 1], ['venta_id' => $a, 'valor' => 2]])->assertUnprocessable();
    s140Recibo($cliente, 500000, [['venta_id' => $ajena, 'valor' => 1]])->assertUnprocessable();
    s140Recibo($cliente, 0, [])->assertUnprocessable();
    s140Recibo($cliente, 100, [['venta_id' => $a, 'valor' => 0]])->assertUnprocessable();

    expect(ReciboAbono::count())->toBe(0)->and(AbonoCliente::count())->toBe(0);
});

it('S-140: con la caja de hoy cerrada el recibo responde 422 y no deja nada', function () {
    [$cliente, $a] = s140Cliente([100000]);
    actuarComo(Rol::Mostrador);
    $this->postJson('/api/caja/cierres', ['fecha' => RangoFechas::hoy(), 'efectivo_contado' => 0])->assertCreated();

    s140Recibo($cliente, 10000, [['venta_id' => $a, 'valor' => 10000]])->assertUnprocessable();

    expect(ReciboAbono::count())->toBe(0)->and(AbonoCliente::count())->toBe(0);
});

it('S-140: el recibo valida con las ventas bloqueadas, en orden de id, antes de insertar', function () {
    [$cliente, $a, $b] = s140Cliente([100000, 200000]);
    actuarComo(Rol::Mostrador);

    DB::enableQueryLog();
    s140Recibo($cliente, 300000, [['venta_id' => $b, 'valor' => 200000], ['venta_id' => $a, 'valor' => 100000]])->assertCreated();
    $consultas = collect(DB::getQueryLog())->pluck('query');
    DB::disableQueryLog();

    $bloqueo = $consultas->search(fn ($q) => str_contains($q, 'from `ventas`') && str_contains($q, 'order by `id` asc') && str_contains($q, 'for update'));
    $insercion = $consultas->search(fn ($q) => str_starts_with($q, 'insert into `abonos_clientes`'));
    expect($bloqueo)->not->toBeFalse()->and($bloqueo)->toBeLessThan($insercion);
});

it('S-140: el mostrador anula el recibo de hoy completo: aplicaciones, saldo a favor y caja vuelven atrás', function () {
    [$cliente, $a, $b] = s140Cliente([100000, 200000]);
    actuarComo(Rol::Mostrador);
    $neto = app(CajaService::class)->resumenDia(RangoFechas::hoy())['efectivo_neto_dia'];
    $recibo = s140Recibo($cliente, 150000, [['venta_id' => $a, 'valor' => 100000]])->assertCreated()->json('recibo.id');

    $r = $this->postJson("/api/recibos/{$recibo}/anulaciones", ['motivo' => 'Se registró por error'])->assertCreated();

    expect($r->json('resumen.saldo'))->toBe('300000.00')->and($r->json('resumen.a_favor_disponible'))->toBe('0.00')
        ->and(s140Pendiente($cliente, $a))->toBe('100000.00')
        ->and(app(CajaService::class)->resumenDia(RangoFechas::hoy())['efectivo_neto_dia'])->toBe($neto)
        ->and(ReciboAbono::count())->toBe(1)->and(AbonoCliente::count())->toBe(2) // nada se borra
        ->and(DB::table('abono_anulaciones')->count())->toBe(2)
        ->and(DB::table('recibo_anulaciones')->count())->toBe(1);

    $this->postJson("/api/recibos/{$recibo}/anulaciones", ['motivo' => 'Otra vez'])->assertUnprocessable();
    // La fila de un recibo no se anula sola.
    $fila = AbonoCliente::where('recibo_id', $recibo)->first();
    $this->postJson("/api/abonos/{$fila->id}/anulaciones", ['motivo' => 'Una sola fila'])->assertUnprocessable();
});

it('S-140: el recibo de un día anterior solo lo anula el admin; el mostrador 403; logística y contable 403', function () {
    [$cliente, $a] = s140Cliente([100000]);
    actuarComo(Rol::Mostrador);
    $recibo = s140Recibo($cliente, 10000, [['venta_id' => $a, 'valor' => 10000]])->assertCreated()->json('recibo.id');
    DB::table('recibos_abono')->where('id', $recibo)->update(['fecha' => '2026-12-01']);

    $this->postJson("/api/recibos/{$recibo}/anulaciones", ['motivo' => 'Error de registro'])->assertForbidden();
    actuarComo(Rol::Logistica);
    $this->postJson("/api/recibos/{$recibo}/anulaciones", ['motivo' => 'Error de registro'])->assertForbidden();
    actuarComo(Rol::Contable);
    $this->postJson("/api/recibos/{$recibo}/anulaciones", ['motivo' => 'Error de registro'])->assertForbidden();

    actuarComo(Rol::Admin);
    $this->postJson("/api/recibos/{$recibo}/anulaciones", ['motivo' => 'Error de registro'])->assertCreated();
});

it('S-140: aplicar saldo a favor baja la factura sin mover la caja ni crear abonos', function () {
    [$cliente, $a, $b] = s140Cliente([100000, 200000]);
    actuarComo(Rol::Mostrador);
    s140Recibo($cliente, 120000, [['venta_id' => $a, 'valor' => 20000]])->assertCreated(); // 100.000 a favor
    $caja = fn () => $this->getJson('/api/caja/dias/'.RangoFechas::hoy())->json('resumen.efectivo.recaudo');
    $filas = AbonoCliente::count();
    expect($caja())->toBe('120000.00');

    $r = $this->postJson("/api/clientes/{$cliente->id}/saldo-a-favor/aplicaciones", ['aplicaciones' => [['venta_id' => $b, 'valor' => 70000]]])->assertCreated();

    expect($r->json('resumen.a_favor_disponible'))->toBe('30000.00')
        ->and($r->json('resumen.saldo'))->toBe('180000.00')
        ->and(s140Pendiente($cliente, $b))->toBe('130000.00')
        ->and(s140Pendiente($cliente, $a))->toBe('80000.00')
        ->and($caja())->toBe('120000.00')
        ->and(AbonoCliente::count())->toBe($filas)
        ->and(AplicacionSaldoFavor::count())->toBe(1);

    // No se puede aplicar más que lo disponible.
    $this->postJson("/api/clientes/{$cliente->id}/saldo-a-favor/aplicaciones", ['aplicaciones' => [['venta_id' => $b, 'valor' => 30001]]])->assertUnprocessable();
    $this->postJson("/api/clientes/{$cliente->id}/saldo-a-favor/aplicaciones", ['aplicaciones' => []])->assertUnprocessable();
});

it('S-140: aplicar saldo a favor mayor que el pendiente de la factura responde 422', function () {
    [$cliente, $a] = s140Cliente([100000]);
    actuarComo(Rol::Mostrador);
    s140Recibo($cliente, 500000, [])->assertCreated();

    $this->postJson("/api/clientes/{$cliente->id}/saldo-a-favor/aplicaciones", ['aplicaciones' => [['venta_id' => $a, 'valor' => 100001]]])
        ->assertUnprocessable()->assertJsonPath('pendiente', '100000.00');
});

it('S-140: no se anula un recibo si parte de su saldo a favor ya se aplicó a otra factura', function () {
    [$cliente, $a, $b] = s140Cliente([100000, 200000]);
    actuarComo(Rol::Mostrador);
    $recibo = s140Recibo($cliente, 150000, [['venta_id' => $a, 'valor' => 100000]])->assertCreated()->json('recibo.id');
    $this->postJson("/api/clientes/{$cliente->id}/saldo-a-favor/aplicaciones", ['aplicaciones' => [['venta_id' => $b, 'valor' => 10000]]])->assertCreated();

    $this->postJson("/api/recibos/{$recibo}/anulaciones", ['motivo' => 'Quiero anularlo'])->assertUnprocessable()
        ->assertJsonPath('message', 'No se puede anular: parte del saldo a favor de este recibo ya se aplicó a otra factura.');

    expect(DB::table('recibo_anulaciones')->count())->toBe(0);
});

it('S-140: abonos viejos (con venta y sin documento) y recibos nuevos conviven: el saldo y el pendiente son coherentes', function () {
    [$cliente, $a, $b] = s140Cliente([100000, 200000]);
    actuarComo(Rol::Mostrador);
    abonar($cliente, 30000, ['venta_id' => $b])->assertCreated();          // abono dirigido (S-79)
    abonoHistorico($cliente, 20000);                                          // general antiguo: FIFO a la más vieja
    s140Recibo($cliente, 90000, [['venta_id' => $b, 'valor' => 50000]])->assertCreated(); // 40.000 a favor

    $resumen = app(CarteraService::class)->resumenDe($cliente);
    expect($resumen['saldo'])->toBe('160000.00')           // 300.000 − 30.000 − 20.000 − 90.000
        ->and($resumen['a_favor_disponible'])->toBe('40000.00')
        ->and(s140Pendiente($cliente, $a))->toBe('80000.00')   // 100.000 − 20.000 del FIFO
        ->and(s140Pendiente($cliente, $b))->toBe('120000.00'); // 200.000 − 30.000 − 50.000

    // El detalle y la antigüedad (informe de cartera) dan lo mismo que la lista.
    $detalle = $this->getJson("/api/clientes/{$cliente->id}/cartera")->assertOk();
    expect(array_sum(array_map('floatval', array_column($detalle->json('ventas'), 'pendiente'))))->toBe(200000.0);
    $informe = app(CarteraService::class)->resumenClientes(RangoFechas::hoy())->firstWhere('cliente.id', $cliente->id);
    expect($informe['saldo'])->toBe('160000.00')->and($informe['a_favor_disponible'])->toBe('40000.00');
});

it('S-140: el saldo a favor disponible no se reparte FIFO en los vencimientos por cobrar (RF-30)', function () {
    [$cliente, $a, $b] = s140Cliente([100000, 200000]);
    actuarComo(Rol::Mostrador);
    s140Recibo($cliente, 150000, [['venta_id' => $a, 'valor' => 100000]])->assertCreated();

    $filas = collect(app(VencimientoService::class)->bandeja(Carbon::now(), 60, 'por_cobrar')['filas'] ?? []);
    $pendientes = $filas->pluck('pendiente', 'documento_id')->all();

    expect($pendientes)->toHaveKey($b)->and((float) $pendientes[$b])->toBe(200000.0);
});

it('S-140: permisos: mostrador y admin registran; contable y logística 403', function () {
    [$cliente, $a] = s140Cliente([100000]);
    $cuerpo = ['valor' => 1000, 'cuenta_pago_id' => cuentaEfectivo()->id, 'aplicaciones' => [['venta_id' => $a, 'valor' => 1000]]];

    actuarComo(Rol::Contable);
    $this->postJson("/api/clientes/{$cliente->id}/recibos", $cuerpo)->assertForbidden();
    $this->getJson("/api/clientes/{$cliente->id}/recibos/propuesta?modo=antiguas&valor=10")->assertForbidden();
    $this->postJson("/api/clientes/{$cliente->id}/saldo-a-favor/aplicaciones", ['aplicaciones' => [['venta_id' => $a, 'valor' => 1]]])->assertForbidden();
    actuarComo(Rol::Logistica);
    $this->postJson("/api/clientes/{$cliente->id}/recibos", $cuerpo)->assertForbidden();

    actuarComo(Rol::Admin);
    $this->postJson("/api/clientes/{$cliente->id}/recibos", $cuerpo)->assertCreated();
    actuarComo(Rol::Mostrador);
    $this->postJson("/api/clientes/{$cliente->id}/recibos", $cuerpo)->assertCreated();
});

it('S-140: el recibo es inmutable: sin editar ni borrar', function () {
    [$cliente, $a] = s140Cliente([100000]);
    actuarComo(Rol::Mostrador);
    $id = s140Recibo($cliente, 1000, [['venta_id' => $a, 'valor' => 1000]])->assertCreated()->json('recibo.id');

    expect(fn () => ReciboAbono::findOrFail($id)->update(['valor' => 1]))->toThrow(Exception::class)
        ->and(fn () => ReciboAbono::findOrFail($id)->delete())->toThrow(Exception::class);
    expect($this->deleteJson("/api/recibos/{$id}")->status())->toBeIn([404, 405]);
});

it('S-140: el estado de cuenta muestra el recibo como UNA fila con sus aplicaciones y, al anularlo, una sola anulación', function () {
    [$cliente, $a, $b] = s140Cliente([100000, 200000]);
    actuarComo(Rol::Mostrador);
    $recibo = s140Recibo($cliente, 150000, [['venta_id' => $a, 'valor' => 100000]])->assertCreated()->json('recibo.id');

    $cuenta = $this->getJson("/api/clientes/{$cliente->id}/estado-cuenta")->assertOk();
    $abonos = collect($cuenta->json('movimientos'))->where('tipo', 'abono')->values();
    expect($abonos)->toHaveCount(1)
        ->and($abonos[0]['abono'])->toBe('150000.00')
        ->and($abonos[0]['recibo_id'])->toBe($recibo)
        ->and($abonos[0]['con_saldo_a_favor'])->toBeTrue()
        ->and($abonos[0]['aplicaciones'])->toHaveCount(2)
        ->and($abonos[0]['puede_anular'])->toBeTrue()
        ->and($cuenta->json('saldo_final'))->toBe('150000.00');

    $this->postJson("/api/recibos/{$recibo}/anulaciones", ['motivo' => 'Se registró por error'])->assertCreated();
    $movs = collect($this->getJson("/api/clientes/{$cliente->id}/estado-cuenta")->json('movimientos'));
    expect($movs->where('tipo', 'anulacion_abono'))->toHaveCount(1)
        ->and($movs->where('tipo', 'abono')->first()['anulado'])->toBeTrue()
        ->and($movs->last()['saldo'])->toBe('300000.00');
});

it('S-140: el informe «Cartera de clientes» del contable muestra el saldo a favor de los recibos aunque el cliente aún deba', function () {
    [$cliente, $a, $b] = s140Cliente([100000, 200000]);
    actuarComo(Rol::Mostrador);
    s140Recibo($cliente, 150000, [['venta_id' => $a, 'valor' => 100000]])->assertCreated();

    actuarComo(Rol::Contable);
    $fila = collect($this->getJson('/api/reportes/cartera-clientes?a_favor=1')->assertOk()->json('data'))->firstWhere('cliente.id', $cliente->id);
    expect($fila['saldo'])->toBe('150000.00')->and($fila['a_favor'])->toBe('50000.00')->and($fila['a_favor_disponible'])->toBe('50000.00');

    // El contable solo consulta: no registra ni anula recibos.
    $this->postJson("/api/clientes/{$cliente->id}/recibos", ['valor' => 1, 'cuenta_pago_id' => cuentaEfectivo()->id, 'aplicaciones' => []])->assertForbidden();
    $this->postJson('/api/recibos/'.ReciboAbono::first()->id.'/anulaciones', ['motivo' => 'No debería'])->assertForbidden();
});

it('S-140: el saldo del cliente para el contable trae el saldo a favor disponible', function () {
    [$cliente, $a] = s140Cliente([100000, 200000]);
    actuarComo(Rol::Mostrador);
    s140Recibo($cliente, 150000, [['venta_id' => $a, 'valor' => 100000]])->assertCreated();

    actuarComo(Rol::Contable);
    $this->getJson("/api/clientes/{$cliente->id}/saldo")->assertOk()
        ->assertJsonPath('saldo', '150000.00')->assertJsonPath('a_favor', '50000.00')->assertJsonPath('favor_disponible', '50000.00');
});
