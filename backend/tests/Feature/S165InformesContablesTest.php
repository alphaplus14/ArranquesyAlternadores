<?php

use App\Enums\Rol;
use App\Enums\TipoReverso;
use App\Models\Cliente;
use App\Services\ReversoService;

beforeEach(fn () => sembrarDemo());

it('S-165: cada venta a crédito trae su saldo pendiente de hoy, con abonos parciales y totales', function () {
    $cliente = Cliente::factory()->create();
    ingresar(referencia('RN-4410'), 1);
    $pagada = ventaCreditoCerrada($cliente, 1, 100);
    $parcial = ventaCreditoCerrada($cliente, 1, 300);
    $debe = ventaCreditoCerrada($cliente, 1, 200);
    actuarComo(Rol::Admin);
    abonar($cliente, 100, ['venta_id' => $pagada->id])->assertCreated();
    abonar($cliente, 120, ['venta_id' => $parcial->id])->assertCreated();

    $r = $this->getJson('/api/reportes/ventas-credito')->assertOk();
    $saldos = collect($r->json('data'))->pluck('saldo_pendiente', 'id');

    expect($saldos[$pagada->id])->toBe('0.00')
        ->and($saldos[$parcial->id])->toBe('180.00')
        ->and($saldos[$debe->id])->toBe('200.00')
        // El total vendido no cambia por los abonos.
        ->and($r->json('totales.total'))->toBe('600.00');
});

it('S-165: una venta anulada no tiene saldo pendiente', function () {
    $cliente = Cliente::factory()->create();
    $venta = ventaCreditoCerrada($cliente, 1, 100);
    $admin = actuarComo(Rol::Admin);
    app(ReversoService::class)->reversar($venta, TipoReverso::Anulacion, 'Error de cliente', null, $admin);

    $this->getJson('/api/reportes/ventas-credito?estado=anuladas')
        ->assertOk()
        ->assertJsonPath('data.0.id', $venta->id)
        ->assertJsonPath('data.0.saldo_pendiente', '0.00');
});
