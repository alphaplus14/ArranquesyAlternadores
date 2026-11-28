<?php

use App\Enums\Rol;
use App\Models\AbonoAnulacion;
use App\Models\Cliente;
use App\Services\CajaService;
use App\Support\RangoFechas;
use Illuminate\Support\Carbon;

/*
 * S-104 (RF-15; ajusta S-30, S-53): el mostrador anula los abonos de HOY con la caja de hoy abierta;
 * los de días anteriores siguen siendo del admin (que anula cualquiera). Motivo de 3 a 500, una sola
 * vez; la anulación devuelve el saldo al cliente y a la venta y resta en la caja de hoy.
 */

beforeEach(function () {
    sembrarDemo();
    Carbon::setTestNow('2026-11-26 15:00:00'); // 10:00 en Bogotá
});

afterEach(fn () => Carbon::setTestNow());

function s102Anular(int $abono, string $motivo = 'Se registró por error')
{
    return test()->postJson("/api/abonos/{$abono}/anulaciones", ['motivo' => $motivo]);
}

it('S-104: el mostrador anula un abono de hoy y el saldo del cliente, de la venta y la caja vuelven a como estaban', function () {
    $cliente = Cliente::factory()->create();
    [$venta] = ventaCredito($cliente, [100000]);
    actuarComo(Rol::Mostrador);
    $caja = app(CajaService::class);
    $antes = [
        $this->getJson("/api/clientes/{$cliente->id}/cartera")->json('resumen.saldo'),
        $caja->resumenDia(RangoFechas::hoy())['efectivo_neto_dia'],
    ];

    $abono = abonar($cliente, 10000, ['venta_id' => $venta])->assertCreated()->json('abono.id');
    expect($caja->resumenDia(RangoFechas::hoy())['efectivo_neto_dia'])->toBe(bcadd($antes[1], '10000', 2));

    s102Anular($abono)->assertCreated()
        ->assertJsonPath('abono.anulado', true)
        ->assertJsonPath('abono.anulacion.motivo', 'Se registró por error')
        ->assertJsonPath('abono.puede_anular', false);

    expect($this->getJson("/api/clientes/{$cliente->id}/cartera")->json('resumen.saldo'))->toBe($antes[0])
        ->and($caja->resumenDia(RangoFechas::hoy())['efectivo_neto_dia'])->toBe($antes[1])
        // La venta vuelve a tener todo su pendiente para un abono dirigido.
        ->and(app(\App\Services\CarteraService::class)->pendienteDeVenta($cliente, $venta))->toBe('100000.00');
});

it('S-104: el mostrador no anula un abono de un día anterior; el admin sí', function () {
    $cliente = Cliente::factory()->create();
    ventaCredito($cliente, [100000]);
    $ayer = abonoHistorico($cliente, 5000, '2026-11-25');

    actuarComo(Rol::Mostrador);
    s102Anular($ayer->id)->assertForbidden()->assertJsonPath('message', 'Solo el administrador puede anular abonos de días anteriores.');
    expect(AbonoAnulacion::count())->toBe(0);

    actuarComo(Rol::Admin);
    s102Anular($ayer->id)->assertCreated();
});

it('S-104: con la caja de hoy cerrada nadie anula (422)', function () {
    $cliente = Cliente::factory()->create();
    [$venta] = ventaCredito($cliente, [100000]);
    actuarComo(Rol::Mostrador);
    $abono = abonar($cliente, 10000, ['venta_id' => $venta])->assertCreated()->json('abono.id');
    abrirCaja(RangoFechas::hoy(), 0);
    $this->postJson('/api/caja/cierres', ['fecha' => RangoFechas::hoy(), 'efectivo_contado' => 10000])->assertCreated();

    s102Anular($abono)->assertUnprocessable();
    actuarComo(Rol::Admin);
    s102Anular($abono)->assertUnprocessable();
    expect(AbonoAnulacion::count())->toBe(0);
});

it('S-104: motivo de 3 a 500 caracteres y una sola anulación por abono', function () {
    $cliente = Cliente::factory()->create();
    [$venta] = ventaCredito($cliente, [100000]);
    actuarComo(Rol::Mostrador);
    $abono = abonar($cliente, 10000, ['venta_id' => $venta])->assertCreated()->json('abono.id');

    s102Anular($abono, '')->assertUnprocessable()->assertJsonValidationErrors('motivo');
    s102Anular($abono, '  ab  ')->assertUnprocessable()->assertJsonValidationErrors('motivo');
    s102Anular($abono, str_repeat('x', 501))->assertUnprocessable()->assertJsonValidationErrors('motivo');
    s102Anular($abono, 'Por error')->assertCreated();
    s102Anular($abono, 'Otra vez')->assertUnprocessable()->assertJsonPath('message', 'Este abono ya fue anulado.');
});

it('S-104: puede_anular depende del rol y de la fecha, en la cartera y en el estado de cuenta', function () {
    $cliente = Cliente::factory()->create();
    [$venta] = ventaCredito($cliente, [100000]);
    $ayer = abonoHistorico($cliente, 5000, '2026-11-25');
    actuarComo(Rol::Mostrador);
    $hoy = abonar($cliente, 10000, ['venta_id' => $venta])->assertCreated()->json('abono.id');

    $puede = fn () => collect($this->getJson("/api/clientes/{$cliente->id}/cartera")->assertOk()->json('abonos'))->pluck('puede_anular', 'id')->all();
    expect($puede())->toBe([$hoy => true, $ayer->id => false]);
    $estado = $this->getJson("/api/clientes/{$cliente->id}/estado-cuenta")->assertOk();
    expect(collect($estado->json('movimientos'))->where('tipo', 'abono')->pluck('puede_anular', 'abono_id')->all())->toEqual([$ayer->id => false, $hoy => true])
        ->and($estado->json('caja_hoy_cerrada'))->toBeFalse();

    actuarComo(Rol::Admin);
    expect($puede())->toBe([$hoy => true, $ayer->id => true]);

    actuarComo(Rol::Contable);
    expect(collect($this->getJson("/api/clientes/{$cliente->id}/abonos?desde=2026-11-01")->assertOk()->json('data'))->pluck('puede_anular')->unique()->all())->toBe([false]);
});

it('S-104: logística y contable no anulan', function (Rol $rol) {
    $cliente = Cliente::factory()->create();
    [$venta] = ventaCredito($cliente, [100000]);
    actuarComo(Rol::Mostrador);
    $abono = abonar($cliente, 10000, ['venta_id' => $venta])->assertCreated()->json('abono.id');

    actuarComo($rol);
    s102Anular($abono)->assertForbidden();
})->with([
    'logística' => [Rol::Logistica],
    'contable' => [Rol::Contable],
]);
