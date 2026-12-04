<?php

use App\Enums\Rol;
use App\Models\AbonoCliente;
use App\Models\Cliente;
use App\Models\RecaudoDocumento;
use App\Models\Venta;
use App\Services\CarteraService;
use App\Support\RangoFechas;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

/*
 * S-146 (RF-29, RF-30; abonos de RF-15 y S-140, Henry de S-105, recaudo SAS de S-76): GET /api/reportes/recaudo-cartera.
 * Solo lectura: abonos reales (un recibo = una fila) y anotaciones «Recaudo de cartera SAS» en un solo listado con su
 * Origen, por la fecha del registro; mes vigente por defecto; lo anulado nunca suma; una anotación SAS no cambia saldos.
 */

beforeEach(function () {
    sembrarDemo();
    Carbon::setTestNow('2026-12-02 15:00:00'); // 10:00 en Bogotá
});

afterEach(fn () => Carbon::setTestNow());

/** Anotación SAS escrita directo (fecha y cuenta controladas). */
function s146Sas(string $fecha, int $valor, string $numero = 'FE-900', ?int $cuenta = null, ?string $obs = null): RecaudoDocumento
{
    return RecaudoDocumento::create([
        'fecha' => $fecha, 'tipo_documento' => 'factura', 'numero_documento' => $numero, 'valor' => $valor,
        'cuenta_pago_id' => $cuenta ?? cuentaEfectivo()->id, 'observacion' => $obs, 'usuario_id' => test()->mostrador->id,
    ]);
}

/** Abono real escrito directo, con su fecha y cuenta. */
function s146Abono(Cliente $c, int $valor, string $fecha, ?int $venta = null, ?int $cuenta = null, array $extra = []): AbonoCliente
{
    return AbonoCliente::create([
        'cliente_id' => $c->id, 'venta_id' => $venta, 'fecha' => $fecha, 'valor' => $valor, 'medio' => 'efectivo',
        'cuenta_pago_id' => $cuenta ?? cuentaEfectivo()->id, 'usuario_id' => test()->mostrador->id, ...$extra,
    ]);
}

function s146(array $params = [])
{
    return test()->getJson('/api/reportes/recaudo-cartera?'.http_build_query($params))->assertOk();
}

beforeEach(function () {
    $this->mostrador = actuarComo(Rol::Mostrador);
    $this->contable = actuarComo(Rol::Contable);
});

it('S-146: por defecto toma el mes vigente (1 al 2 de diciembre) y no trae meses anteriores', function () {
    $c = Cliente::factory()->create();
    s146Abono($c, 100, '2026-12-01');
    s146Abono($c, 200, '2026-11-30');
    s146Sas('2026-12-02', 300);
    s146Sas('2026-11-15', 400);

    $r = s146();
    expect(collect($r->json('data'))->pluck('valor')->all())->toBe(['300.00', '100.00'])
        ->and($r->json('totales.total_recaudado'))->toBe('400.00');
    // `desde`/`hasta` vacíos = sin límite.
    expect(s146(['desde' => '', 'hasta' => ''])->json('totales.total_recaudado'))->toBe('1000.00');
});

it('S-146: lista abonos (incluido Henry) y anotaciones SAS con su origen, ordenados por fecha', function () {
    $c = Cliente::factory()->create(['nombre' => 'Talleres Henry']);
    [$venta] = ventaCredito($c, [100000]);
    s146Abono($c, 30000, '2026-12-01', $venta, cuentaBanco()->id, ['referencia' => 'TRF-1']);
    s146Sas('2026-12-02', 50000, 'FE-777');

    $d = s146()->json('data');
    expect($d)->toHaveCount(2)
        ->and($d[0]['origen'])->toBe('sas')
        ->and($d[0]['documento_contapyme']['numero'])->toBe('FE-777')
        ->and($d[0]['cliente'])->toBeNull()
        ->and($d[0]['aplicado'])->toBeNull()
        ->and($d[1]['origen'])->toBe('abono')
        ->and($d[1]['cliente']['nombre'])->toBe('Talleres Henry')
        ->and($d[1]['referencia'])->toBe('TRF-1')
        ->and($d[1]['aplicado'])->toBe('30000.00')
        ->and($d[1]['saldo_a_favor'])->toBe('0.00')
        ->and($d[1]['documentos'])->toHaveCount(1);
});

it('S-146: un recibo repartido en varias facturas con saldo a favor es UNA fila con sus subtotales', function () {
    $c = Cliente::factory()->create();
    [$a] = ventaCredito($c, [300000]);
    [$b] = ventaCredito($c, [400000]);
    $this->actingAs($this->mostrador);
    $this->postJson("/api/clientes/{$c->id}/recibos", [
        'valor' => 800000, 'cuenta_pago_id' => cuentaEfectivo()->id,
        'aplicaciones' => [['venta_id' => $a, 'valor' => 300000], ['venta_id' => $b, 'valor' => 400000]],
    ])->assertCreated();
    $this->actingAs($this->contable);

    $r = s146();
    $fila = $r->json('data.0');
    expect($r->json('data'))->toHaveCount(1)
        ->and($fila['valor'])->toBe('800000.00')
        ->and($fila['aplicado'])->toBe('700000.00')
        ->and($fila['saldo_a_favor'])->toBe('100000.00')
        ->and($fila['documentos'])->toHaveCount(2)
        ->and($r->json('totales.abonos'))->toBe('800000.00')
        ->and($r->json('totales.aplicado_a_facturas'))->toBe('700000.00')
        ->and($r->json('totales.saldo_a_favor'))->toBe('100000.00');
});

it('S-146: subtotales y total con abonos parciales y anotaciones SAS; lo anulado no suma y el estado lo deja ver', function () {
    $c = Cliente::factory()->create();
    [$venta] = ventaCredito($c, [500000]);
    s146Abono($c, 100000, '2026-12-01', $venta);
    s146Abono($c, 50000, '2026-12-01', $venta, cuentaBanco()->id);
    $mal = s146Abono($c, 70000, '2026-12-02', $venta);
    DB::table('abono_anulaciones')->insert(['abono_id' => $mal->id, 'motivo' => 'Duplicado', 'usuario_id' => $this->contable->id, 'created_at' => now()]);
    s146Sas('2026-12-01', 30000);
    $sasMal = s146Sas('2026-12-02', 20000, 'FE-X');
    DB::table('recaudo_documento_anulaciones')->insert(['recaudo_id' => $sasMal->id, 'motivo' => 'Error', 'usuario_id' => $this->contable->id, 'created_at' => now()]);

    $r = s146();
    expect($r->json('data'))->toHaveCount(3)
        ->and($r->json('totales.abonos'))->toBe('150000.00')
        ->and($r->json('totales.recaudo_sas'))->toBe('30000.00')
        ->and($r->json('totales.total_recaudado'))->toBe('180000.00')
        ->and($r->json('totales.total_anulado'))->toBe('90000.00')
        ->and($r->json('totales.cantidad_anulados'))->toBe(2);
    $cuentas = collect($r->json('totales.por_cuenta'))->keyBy('cuenta_id');
    expect($cuentas[cuentaEfectivo()->id]['total'])->toBe('130000.00')
        ->and($cuentas[cuentaBanco()->id]['total'])->toBe('50000.00');

    $anulados = s146(['estado' => 'anulados']);
    expect($anulados->json('data'))->toHaveCount(2)
        ->and(collect($anulados->json('data'))->pluck('motivo_anulacion')->sort()->values()->all())->toBe(['Duplicado', 'Error'])
        // Los totales no dependen del estado listado.
        ->and($anulados->json('totales.total_recaudado'))->toBe('180000.00')
        ->and(s146(['estado' => 'todos'])->json('data'))->toHaveCount(5);
});

it('S-146: filtros por origen, cliente, cuenta y búsqueda', function () {
    $ana = Cliente::factory()->create(['nombre' => 'Ana Motors']);
    $beto = Cliente::factory()->create(['nombre' => 'Beto Taller']);
    [$va] = ventaCredito($ana, [100000]);
    DB::table('ventas')->where('id', $va)->update(['factura_contapyme' => 'FC-001']);
    s146Abono($ana, 10000, '2026-12-01', $va, null, ['referencia' => 'REC-A']);
    s146Abono($beto, 20000, '2026-12-01', null, cuentaBanco()->id);
    s146Sas('2026-12-02', 30000, 'SAS-123', null, 'cobro pendiente');

    expect(s146(['origen' => 'abono'])->json('data'))->toHaveCount(2)
        ->and(s146(['origen' => 'sas'])->json('data.0.origen'))->toBe('sas')
        ->and(s146(['cliente_id' => $ana->id])->json('data'))->toHaveCount(1) // SAS no tiene cliente
        ->and(s146(['origen' => 'sas', 'cliente_id' => $ana->id])->json('data'))->toHaveCount(0)
        ->and(s146(['cuenta_pago_id' => cuentaBanco()->id])->json('data'))->toHaveCount(1)
        ->and(s146(['q' => 'SAS-123'])->json('data'))->toHaveCount(1)
        ->and(s146(['q' => 'pendiente'])->json('data.0.origen'))->toBe('sas')
        ->and(s146(['q' => 'beto'])->json('data'))->toHaveCount(1)
        ->and(s146(['q' => 'REC-A'])->json('data.0.cliente.nombre'))->toBe('Ana Motors')
        ->and(s146(['q' => 'FC-001'])->json('data.0.cliente.nombre'))->toBe('Ana Motors')
        ->and(s146(['q' => 'nada-que-coincida'])->json('data'))->toHaveCount(0);
});

it('S-146: una anotación SAS no crea ventas ni abonos y no cambia ningún saldo de cartera', function () {
    $c = Cliente::factory()->create();
    [$venta] = ventaCredito($c, [100000]);
    $antes = app(CarteraService::class)->pendienteDeVenta($c, $venta);
    $ventas = Venta::count();
    $abonos = AbonoCliente::count();

    s146Sas('2026-12-02', 999000);
    s146(); // consultar tampoco escribe

    expect(app(CarteraService::class)->pendienteDeVenta($c, $venta))->toBe($antes)
        ->and(Venta::count())->toBe($ventas)->and(AbonoCliente::count())->toBe($abonos);
});

it('S-146: permisos (contable y admin 200; mostrador y logística 403)', function () {
    actuarComo(Rol::Admin);
    $this->getJson('/api/reportes/recaudo-cartera')->assertOk();
    actuarComo(Rol::Contable);
    $this->getJson('/api/reportes/recaudo-cartera')->assertOk();
    actuarComo(Rol::Mostrador);
    $this->getJson('/api/reportes/recaudo-cartera')->assertForbidden();
    actuarComo(Rol::Logistica);
    $this->getJson('/api/reportes/recaudo-cartera')->assertForbidden();
});

it('S-146: valida el rango y el estado (422)', function () {
    $this->getJson('/api/reportes/recaudo-cartera?desde=2026-12-10&hasta=2026-12-01')->assertUnprocessable()->assertJsonValidationErrors('hasta');
    $this->getJson('/api/reportes/recaudo-cartera?estado=otro')->assertUnprocessable();
    $this->getJson('/api/reportes/recaudo-cartera?origen=otro')->assertUnprocessable();
});

it('S-146: pagina en servidor y no hace una consulta por fila (sin N+1)', function () {
    $c = Cliente::factory()->create();
    foreach (range(1, 12) as $i) {
        s146Abono($c, 1000 + $i, '2026-12-01');
        s146Sas('2026-12-02', 2000 + $i, "FE-{$i}");
    }

    DB::flushQueryLog();
    DB::enableQueryLog();
    $r = s146(['por_pagina' => 10]);
    $consultas = count(DB::getQueryLog());
    DB::disableQueryLog();

    expect($r->json('data'))->toHaveCount(10)->and($r->json('total'))->toBe(24)->and($r->json('last_page'))->toBe(3)
        // Con 24 filas el número de consultas es el mismo que con 2: autenticación, página, conteo, totales y lotes.
        ->and($consultas)->toBeLessThan(20);
});
