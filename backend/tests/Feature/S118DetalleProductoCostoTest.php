<?php

use App\Enums\Rol;
use App\Models\CodigoUniversal;
use App\Models\Referencia;

// S-118 (provisional): detalle de un producto desde Agotados y mínimos. El costo sale con el MISMO permiso de
// S-71 (admin, logística y mostrador; el mostrador solo valor, sin documento); el contable no tiene inventario.
// Este archivo reutiliza ingresoCostos() y refCostos() de S71CostosTest.

beforeEach(fn () => sembrarDemo());

require_once __DIR__.'/S71CostosTest.php';

it('S-118: el detalle de una referencia trae su último costo (admin y logística con documento, mostrador solo valor)', function () {
    actuarComo(Rol::Logistica);
    $ref = refCostos();
    ingresoCostos($ref, '2026-11-01', [['cantidad' => 2, 'costo_unitario' => 120000]]);

    $log = $this->getJson("/api/referencias/{$ref->id}?con_costo=1")->assertOk();
    expect($log->json('ultimo_costo.valor'))->not->toBeNull()
        ->and($log->json('ultimo_costo'))->toHaveKey('ingreso_id');

    actuarComo(Rol::Admin);
    expect($this->getJson("/api/referencias/{$ref->id}?con_costo=1")->json('ultimo_costo.valor'))->not->toBeNull();

    actuarComo(Rol::Mostrador);
    $mos = $this->getJson("/api/referencias/{$ref->id}?con_costo=1")->assertOk();
    expect($mos->json('ultimo_costo.valor'))->not->toBeNull()
        ->and($mos->json('ultimo_costo'))->not->toHaveKey('ingreso_id')
        ->and($mos->json())->not->toHaveKey('stock_minimo');
});

it('S-118: sin ?con_costo la ficha no lleva costo (S-71); sin compras viene vacío y el contable no entra (403)', function () {
    actuarComo(Rol::Logistica);
    $ref = refCostos();
    ingresoCostos($ref, '2026-11-03', [['cantidad' => 1, 'costo_unitario' => 50000]]);
    expect($this->getJson("/api/referencias/{$ref->id}")->assertOk()->getContent())->not->toContain('ultimo_costo');
    $sinCompras = refCostos();
    expect($this->getJson("/api/referencias/{$sinCompras->id}?con_costo=1")->assertOk()->json('ultimo_costo'))->toBeNull();

    actuarComo(Rol::Contable);
    $this->getJson("/api/referencias/{$ref->id}?con_costo=1")->assertForbidden();
});

it('S-118: el desglose del universal trae el último costo de cada referencia solo con el permiso de S-71', function () {
    actuarComo(Rol::Logistica);
    $universal = CodigoUniversal::query()->whereHas('referencias')->firstOrFail();
    $hija = Referencia::where('codigo_universal_id', $universal->id)->firstOrFail();
    ingresoCostos($hija, '2026-11-02', [['cantidad' => 1, 'costo_unitario' => 90000]]);

    $r = $this->getJson("/api/codigos-universales/{$universal->id}?con_costo=1")->assertOk();
    $fila = collect($r->json('referencias'))->firstWhere('id', $hija->id);
    expect($fila['ultimo_costo']['valor'])->not->toBeNull()
        ->and($fila['existencia'])->toBe($hija->fresh()->existencia);

    actuarComo(Rol::Mostrador);
    $m = collect($this->getJson("/api/codigos-universales/{$universal->id}?con_costo=1")->assertOk()->json('referencias'))->firstWhere('id', $hija->id);
    expect($m['ultimo_costo'])->not->toHaveKey('ingreso_id');

    actuarComo(Rol::Contable);
    $this->getJson("/api/codigos-universales/{$universal->id}?con_costo=1")->assertForbidden();
});
