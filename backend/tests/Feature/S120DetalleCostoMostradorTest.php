<?php

use App\Enums\Rol;

// S-120 (amplía S-118; RF-09): detalle de costo de una referencia en solo lectura (último y anterior), también para el
// mostrador. Reutiliza ingresoCostos() y refCostos() de S71CostosTest.

beforeEach(fn () => sembrarDemo());

require_once __DIR__.'/S71CostosTest.php';

it('S-120: el mostrador ve último y anterior con proveedor, fecha, documento y variación, sin ids de ingreso', function () {
    actuarComo(Rol::Logistica);
    $ref = refCostos();
    ingresoCostos($ref, '2026-10-01', [['cantidad' => 1, 'costo_unitario' => 100000]]);
    ingresoCostos($ref, '2026-11-01', [['cantidad' => 1, 'costo_unitario' => 110000]]);

    foreach ([Rol::Mostrador, Rol::Logistica, Rol::Admin] as $rol) {
        actuarComo($rol);
        $r = $this->getJson("/api/referencias/{$ref->id}/costo")->assertOk();
        expect($r->json('ultimo.fecha'))->toBe('2026-11-01')
            ->and($r->json('ultimo.proveedor'))->not->toBeNull()
            ->and($r->json('ultimo.numero_documento'))->not->toBeNull()
            ->and($r->json('anterior.fecha'))->toBe('2026-10-01')
            ->and((float) $r->json('variacion.porcentaje'))->toBe(10.0)
            ->and((float) $r->json('variacion.valor'))->toBe(10000.0)
            ->and($r->json('ultimo'))->not->toHaveKey('ingreso_id');
    }
});

it('S-120: con una sola compra no hay anterior ni variación; sin compras todo viene vacío', function () {
    actuarComo(Rol::Logistica);
    $una = refCostos();
    ingresoCostos($una, '2026-11-02', [['cantidad' => 1, 'costo_unitario' => 50000]]);
    $ninguna = refCostos();

    actuarComo(Rol::Mostrador);
    $r = $this->getJson("/api/referencias/{$una->id}/costo")->assertOk();
    expect($r->json('ultimo.valor'))->not->toBeNull()->and($r->json('anterior'))->toBeNull()->and($r->json('variacion'))->toBeNull();
    $v = $this->getJson("/api/referencias/{$ninguna->id}/costo")->assertOk();
    expect($v->json('ultimo'))->toBeNull()->and($v->json('anterior'))->toBeNull();
});

it('S-120: el contable no tiene este detalle (403) y el mostrador sigue sin la pantalla Costos por producto', function () {
    actuarComo(Rol::Logistica);
    $ref = refCostos();
    ingresoCostos($ref, '2026-11-02', [['cantidad' => 1, 'costo_unitario' => 50000]]);

    actuarComo(Rol::Contable);
    $this->getJson("/api/referencias/{$ref->id}/costo")->assertForbidden();
    actuarComo(Rol::Mostrador);
    $this->getJson('/api/costos')->assertForbidden();
});
