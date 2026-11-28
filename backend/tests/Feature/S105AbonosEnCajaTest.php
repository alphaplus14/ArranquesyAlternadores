<?php

use App\Enums\Rol;
use App\Models\AbonoCliente;
use App\Models\Cliente;
use App\Services\CajaService;
use App\Services\CarteraService;
use App\Support\RangoFechas;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

/*
 * S-105 (RF-15, RF-26; S-76, S-77, S-104): «Recaudo de cartera Henry» en la Caja del día registra un
 * abono REAL con el mismo endpoint del módulo Cartera; el día de caja lista esos abonos (con su
 * cliente y si el usuario puede anularlos) para mostrarlos en Movimientos. No cambia saldos, reglas de
 * abonos, permisos ni los recaudos de documento (S-76).
 */

beforeEach(function () {
    sembrarDemo();
    Carbon::setTestNow('2026-11-26 15:00:00'); // 10:00 en Bogotá
});

afterEach(fn () => Carbon::setTestNow());

function s105Dia(?string $fecha = null)
{
    return test()->getJson('/api/caja/dias/'.($fecha ?? RangoFechas::hoy()))->assertOk();
}

it('S-105: el abono hecho desde la Caja baja el saldo del cliente y de la factura y entra al día como recaudo en efectivo', function () {
    $cliente = Cliente::factory()->create(['nombre' => 'Talleres Henry']);
    [$venta] = ventaCredito($cliente, [100000]);
    actuarComo(Rol::Mostrador);
    abrirCaja(RangoFechas::hoy(), 50000);
    $netoAntes = app(CajaService::class)->resumenDia(RangoFechas::hoy())['efectivo_neto_dia'];

    abonar($cliente, 30000, ['venta_id' => $venta])->assertCreated();

    expect(app(CarteraService::class)->pendienteDeVenta($cliente, $venta))->toBe('70000.00')
        ->and($this->getJson("/api/clientes/{$cliente->id}/cartera")->json('resumen.saldo'))->toBe('70000.00');

    $dia = s105Dia();
    expect($dia->json('resumen.efectivo_neto_dia'))->toBe(bcadd($netoAntes, '30000', 2))
        ->and($dia->json('resumen.efectivo.recaudo'))->toBe('30000.00')
        // Es un abono, no un recaudo de documento (S-76): el total de «Recaudos» de documentos no cambia.
        ->and($dia->json('resumen.totales_movimientos.recaudos.cantidad'))->toBe(0)
        ->and($dia->json('recaudos'))->toBe([])
        ->and($dia->json('abonos'))->toHaveCount(1)
        ->and($dia->json('abonos.0'))->toMatchArray(['valor' => '30000.00', 'venta_id' => $venta, 'puede_anular' => true, 'anulado' => false])
        ->and($dia->json('abonos.0.cliente'))->toBe(['id' => $cliente->id, 'nombre' => 'Talleres Henry'])
        ->and($dia->json('abonos.0.aplicado_a'))->toStartWith("Venta #{$venta}")
        ->and($dia->json('abonos.0.cuenta.tipo'))->toBe('efectivo')
        ->and($dia->json('abonos_totales'))->toBe(['cantidad' => 1, 'total' => '30000.00']);
});

it('S-105: un abono parcial por banco entra al neto de su cuenta, no al efectivo, y el pendiente sigue siendo dirigido', function () {
    $cliente = Cliente::factory()->create();
    [$venta] = ventaCredito($cliente, [100000]);
    actuarComo(Rol::Mostrador);
    abrirCaja(RangoFechas::hoy(), 0);

    abonar($cliente, 40000, ['venta_id' => $venta, 'cuenta_pago_id' => cuentaBanco()->id])->assertCreated();
    abonar($cliente, 10000, ['venta_id' => $venta])->assertCreated(); // sucesivo, por efectivo

    $dia = s105Dia();
    expect($dia->json('resumen.efectivo.recaudo'))->toBe('10000.00')
        ->and($dia->json('abonos_totales'))->toBe(['cantidad' => 2, 'total' => '50000.00'])
        ->and(app(CarteraService::class)->pendienteDeVenta($cliente, $venta))->toBe('50000.00');
});

it('S-105: con la caja de hoy cerrada el abono responde 422 y no queda en el día', function () {
    $cliente = Cliente::factory()->create();
    [$venta] = ventaCredito($cliente, [100000]);
    actuarComo(Rol::Mostrador);
    abrirCaja(RangoFechas::hoy(), 0);
    $this->postJson('/api/caja/cierres', ['fecha' => RangoFechas::hoy(), 'efectivo_contado' => 0])->assertCreated();

    abonar($cliente, 10000, ['venta_id' => $venta])->assertUnprocessable();

    expect(s105Dia()->json('abonos'))->toBe([])
        ->and(AbonoCliente::count())->toBe(0);
});

it('S-105: el mostrador anula el abono de hoy y sigue visible, anulado y fuera de los totales; el de ayer solo lo anula el admin', function () {
    $cliente = Cliente::factory()->create();
    [$venta] = ventaCredito($cliente, [100000]);
    actuarComo(Rol::Mostrador);
    $hoy = abonar($cliente, 10000, ['venta_id' => $venta])->assertCreated()->json('abono.id');
    $ayer = abonoHistorico($cliente, 5000, '2026-11-25');
    DB::table('abonos_clientes')->where('id', $ayer->id)->update(['created_at' => '2026-11-25 15:00:00']);

    // Día de ayer: el abono aparece ahí (por su día de registro) y el mostrador no puede anularlo.
    $diaAyer = s105Dia('2026-11-25');
    expect($diaAyer->json('abonos'))->toHaveCount(1)
        ->and($diaAyer->json('abonos.0.id'))->toBe($ayer->id)
        ->and($diaAyer->json('abonos.0.puede_anular'))->toBeFalse();
    $this->postJson("/api/abonos/{$ayer->id}/anulaciones", ['motivo' => 'Error de registro'])->assertForbidden();

    $this->postJson("/api/abonos/{$hoy}/anulaciones", ['motivo' => 'Error de registro'])->assertCreated();
    $dia = s105Dia();
    expect($dia->json('abonos'))->toHaveCount(1)
        ->and($dia->json('abonos.0.anulado'))->toBeTrue()
        ->and($dia->json('abonos.0.puede_anular'))->toBeFalse()
        ->and($dia->json('abonos.0.anulacion.motivo'))->toBe('Error de registro')
        ->and($dia->json('abonos_totales'))->toBe(['cantidad' => 0, 'total' => '0.00']);

    actuarComo(Rol::Admin);
    expect(s105Dia('2026-11-25')->json('abonos.0.puede_anular'))->toBeTrue();
    $this->postJson("/api/abonos/{$ayer->id}/anulaciones", ['motivo' => 'Error de registro'])->assertCreated();
});

it('S-105: el admin consulta el día con los abonos; la logística no entra a la caja', function () {
    $cliente = Cliente::factory()->create();
    [$venta] = ventaCredito($cliente, [100000]);
    actuarComo(Rol::Mostrador);
    abonar($cliente, 10000, ['venta_id' => $venta])->assertCreated();

    actuarComo(Rol::Admin);
    expect(s105Dia()->json('abonos'))->toHaveCount(1);

    actuarComo(Rol::Logistica);
    $this->getJson('/api/caja/dias/'.RangoFechas::hoy())->assertForbidden();
});
