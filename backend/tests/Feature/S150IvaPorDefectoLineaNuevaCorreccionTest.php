<?php

use App\Enums\Rol;
use App\Models\Categoria;
use App\Models\Referencia;
use Illuminate\Support\Facades\DB;

/*
 * RF-28, RF-16, S-15, S-150 (provisional): una línea nueva al corregir una factura arranca en 19 %. La causa era que el
 * alta de una referencia respondía con `iva_venta_porcentaje` null (Eloquent no relee el `default 19` de la columna) y
 * el frontend lo leía como 0 %. Una referencia con IVA explícito (5, 0) conserva el suyo (regla 11).
 */

beforeEach(function () {
    $this->logistica = actuarComo(Rol::Logistica);
});

function s150Ref(?int $proveedorId, ?float $iva = null): Referencia
{
    return Referencia::factory()->create(array_filter(['proveedor_id' => $proveedorId, 'precio_venta' => 50000, 'iva_venta_porcentaje' => $iva], fn ($v) => $v !== null));
}

it('RF-28, S-150: el alta de una referencia responde con IVA de venta 19 (no null) y no toca las existentes', function () {
    sembrarDemo();
    $existente = s150Ref(null, 5);

    $resp = $this->postJson('/api/referencias', [
        'codigo_referencia' => 'N-'.uniqid(),
        'proveedor_id' => $existente->proveedor_id,
        'categoria_id' => Categoria::where('admite_codigo_universal', false)->value('id'),
        'descripcion' => 'Pieza nueva', 'precio_venta' => 1000,
    ])->assertCreated();

    expect((float) $resp->json('iva_venta_porcentaje'))->toBe(19.0)
        ->and(DB::table('referencias')->where('id', $existente->id)->value('iva_venta_porcentaje'))->toBe('5.00');
});

it('RF-28, RF-16, S-150: corregir con una línea de referencia nueva sin IVA enviado → 19 en vista previa y confirmación', function () {
    $ref = s150Ref(null);
    $ingreso = compra($ref, 1, 1000);
    $nueva = s150Ref($ref->proveedor_id);
    $linea = ['referencia_id' => $nueva->id, 'cantidad' => 2, 'costo_unitario' => 1000];

    $this->postJson("/api/ingresos/{$ingreso->id}/correcciones/vista-previa", ['items' => [$linea]])->assertOk();
    $this->postJson("/api/ingresos/{$ingreso->id}/correcciones", ['items' => [$linea], 'motivo' => 'Faltaba una línea'])
        ->assertCreated()
        ->assertJsonPath('ingreso.total', '2380.00');

    expect((float) $ingreso->items()->where('referencia_id', $nueva->id)->value('iva_porcentaje'))->toBe(19.0);
});

it('RF-28, S-150: referencia existente con IVA 5 o 0 conserva el suyo en la corrección', function () {
    $ref = s150Ref(null);
    $ingreso = compra($ref, 1, 1000);
    $cinco = s150Ref($ref->proveedor_id, 5);
    $exenta = s150Ref($ref->proveedor_id, 0);

    $this->postJson("/api/ingresos/{$ingreso->id}/correcciones", ['motivo' => 'Dos líneas', 'items' => [
        ['referencia_id' => $cinco->id, 'cantidad' => 1, 'costo_unitario' => 1000],
        ['referencia_id' => $exenta->id, 'cantidad' => 1, 'costo_unitario' => 1000],
    ]])->assertCreated();

    expect((float) $ingreso->items()->where('referencia_id', $cinco->id)->value('iva_porcentaje'))->toBe(5.0)
        ->and((float) $ingreso->items()->where('referencia_id', $exenta->id)->value('iva_porcentaje'))->toBe(0.0);
});
