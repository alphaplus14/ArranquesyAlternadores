<?php

use App\Enums\Rol;
use App\Models\AbonoCliente;
use App\Models\Cliente;
use App\Models\MovimientoInventario;
use App\Models\RecaudoDocumento;
use App\Models\Venta;
use App\Services\CarteraService;
use App\Support\RangoFechas;
use Illuminate\Support\Carbon;

/*
 * S-105 (RF-15, RF-18, RF-26; S-76, S-97): verificación de negocio, solo lectura de las reglas. «Henry» (abono real
 * a la cartera de un cliente) aparece en «Cartera recuperada»; «SAS» (recaudo de un documento de Contapyme) NO, y
 * sí en «Recaudos de cartera SAS». Ninguno de los dos mueve inventario, y SAS tampoco crea ventas ni toca la
 * cartera. En la caja del día cada uno cuenta una sola vez.
 */

beforeEach(function () {
    sembrarDemo();
    Carbon::setTestNow('2026-11-26 15:00:00'); // 10:00 en Bogotá
});

afterEach(fn () => Carbon::setTestNow());

it('S-105: Henry sale en Cartera recuperada con cliente, cuenta y usuario; SAS no, y SAS sale en Recaudos', function () {
    $cliente = Cliente::factory()->create(['nombre' => 'Talleres Henry', 'documento' => '900123456']);
    [$venta] = ventaCredito($cliente, [100000]);
    $mostrador = actuarComo(Rol::Mostrador);
    $hoy = RangoFechas::hoy();
    abrirCaja($hoy, 0);

    $ventas = Venta::count();
    $movimientos = MovimientoInventario::count();

    // «Henry»: abono real por Bancolombia (o la cuenta de banco de demostración).
    $banco = cuentaBanco();
    abonar($cliente, 30000, ['venta_id' => $venta, 'cuenta_pago_id' => $banco->id])->assertCreated();
    $movimientosTrasHenry = MovimientoInventario::count();

    // «SAS»: recaudo de un documento de Contapyme, en efectivo.
    $this->postJson("/api/caja/dias/{$hoy}/recaudos", [
        'tipo_documento' => 'factura', 'numero_documento' => 'SAS-777', 'valor' => 50000, 'cuenta_pago_id' => cuentaEfectivo()->id,
    ])->assertCreated();

    // Ni Henry ni SAS mueven inventario; SAS no crea ventas ni abonos de clientes.
    expect(MovimientoInventario::count())->toBe($movimientos)->toBe($movimientosTrasHenry)
        ->and(Venta::count())->toBe($ventas)
        ->and(AbonoCliente::count())->toBe(1)
        ->and(RecaudoDocumento::count())->toBe(1);

    // Cartera de clientes: solo baja con Henry (100.000 − 30.000); SAS no la toca.
    expect(app(CarteraService::class)->pendienteDeVenta($cliente, $venta))->toBe('70000.00');

    $contable = actuarComo(Rol::Contable);
    $q = http_build_query(['desde' => '2026-11-01', 'hasta' => '2026-11-30']);

    // Cartera recuperada: solo el abono de Henry, con cliente, cuenta y usuario; suma al total y a SU cuenta.
    $r = $this->getJson("/api/reportes/cartera-recuperada?{$q}")->assertOk();
    expect($r->json('data'))->toHaveCount(1)
        ->and($r->json('data.0.valor'))->toStartWith('30000')
        ->and($r->json('data.0.cliente.nombre'))->toBe('Talleres Henry')
        ->and($r->json('data.0.cuenta.id'))->toBe($banco->id)
        ->and($r->json('data.0.usuario.id'))->toBe($mostrador->id)
        ->and($r->json('totales.total_recuperado'))->toStartWith('30000')
        ->and($r->json('totales.cantidad_abonos'))->toBe(1)
        ->and(collect($r->json('totales.por_cuenta'))->map(fn ($c) => [$c['cuenta_id'], substr($c['total'], 0, 5)])->all())->toBe([[$banco->id, '30000']]);

    // Buscar por nombre y por documento del cliente encuentra el abono; «SAS-777» no lo encuentra (no es un abono).
    foreach (['Henry', 'talleres', '900123456', '900.123.456'] as $texto) {
        expect(collect($this->getJson("/api/reportes/cartera-recuperada?{$q}&".http_build_query(['q' => $texto]))->json('data'))->count())->toBe(1, "q={$texto}");
    }
    expect($this->getJson("/api/reportes/cartera-recuperada?{$q}&q=SAS-777")->json('data'))->toBe([]);

    // Recaudos de cartera SAS: solo el recaudo del documento de Contapyme.
    $s = $this->getJson("/api/recaudos-documento?{$q}")->assertOk();
    expect($s->json('data'))->toHaveCount(1)
        ->and($s->json('data.0.documento'))->toContain('SAS-777')
        ->and($s->json('data.0.valor'))->toBe('50000.00');

    // Caja del día: cada uno cuenta UNA vez (efectivo 50.000 por SAS; banco 30.000 por Henry; 80.000 en total).
    actuarComo(Rol::Admin);
    $dia = $this->getJson("/api/caja/dias/{$hoy}")->assertOk()->json();
    $cuenta = fn (int $id) => collect($dia['resumen']['cuentas'])->firstWhere('cuenta_pago_id', $id);
    expect($dia['resumen']['recaudo_cartera'])->toBe('80000.00')
        ->and($cuenta(cuentaEfectivo()->id)['recaudo'])->toBe('50000.00')
        ->and($cuenta($banco->id)['recaudo'])->toBe('30000.00')
        ->and($dia['resumen']['totales_movimientos']['recaudos'])->toBe(['cantidad' => 1, 'total' => '50000.00']) // solo SAS
        ->and($dia['abonos_totales'])->toBe(['cantidad' => 1, 'total' => '30000.00']) // solo Henry
        ->and($dia['recaudos'])->toHaveCount(1)
        ->and($dia['abonos'])->toHaveCount(1);
});
