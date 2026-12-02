<?php

use App\Enums\Rol;
use App\Models\Proveedor;
use App\Models\Referencia;

/*
 * S-132 (RF-20, RF-28): sugerencias del lector de un ingreso. Solo referencias ACTIVAS del proveedor del documento,
 * por referencia, código de barras, código del local o descripción; lo exacto primero; mínimo 2 caracteres; máximo 10.
 */

beforeEach(function () {
    sembrarDemo();
    $this->prov = Proveedor::factory()->create();
    $this->otro = Proveedor::factory()->create();
});

function sugerir(string $q, int $proveedorId)
{
    return test()->getJson('/api/referencias/buscar-proveedor?'.http_build_query(['q' => $q, 'proveedor_id' => $proveedorId]));
}

it('S-132 (a): encuentra por código y descripción solo del proveedor, con el exacto primero', function () {
    actuarComo(Rol::Logistica);
    Referencia::factory()->create(['proveedor_id' => $this->prov->id, 'codigo_referencia' => 'ALT-100', 'descripcion' => 'ALTERNADOR HILUX 6V']);
    Referencia::factory()->create(['proveedor_id' => $this->prov->id, 'codigo_referencia' => 'ALT-10', 'descripcion' => 'ALTERNADOR CORSA']);
    Referencia::factory()->create(['proveedor_id' => $this->otro->id, 'codigo_referencia' => 'ALT-10', 'descripcion' => 'ALTERNADOR DE OTRO']);

    $r = sugerir('ALT-10', $this->prov->id)->assertOk();
    expect(array_column($r->json(), 'codigo_referencia'))->toBe(['ALT-10', 'ALT-100']);
    expect(collect($r->json())->pluck('proveedor_id')->unique()->all())->toBe([$this->prov->id]);

    // Palabras de 1-2 letras: no usan el índice FULLTEXT (que no ve filas sin confirmar en un test con transacción).
    expect(sugerir('6v', $this->prov->id)->assertOk()->json('0.codigo_referencia'))->toBe('ALT-100');
});

it('S-132 (b): por código de barras del producto y por código del local de una unidad', function () {
    actuarComo(Rol::Logistica);
    $r = Referencia::factory()->create(['proveedor_id' => $this->prov->id, 'codigo_referencia' => 'REG-1', 'codigo_fabricante' => '7701234567890']);
    sugerir('7701234567890', $this->prov->id)->assertOk()->assertJsonPath('0.id', $r->id);

    $codigoLocal = compra($r, 1, 1000)->items()->first() ? \DB::table('unidades')->where('referencia_id', $r->id)->value('codigo_barras') : null;
    expect($codigoLocal)->not->toBeNull();
    sugerir($codigoLocal, $this->prov->id)->assertOk()->assertJsonPath('0.id', $r->id);
});

it('S-132 (c): no devuelve inactivas y trae existencia y calidad', function () {
    actuarComo(Rol::Logistica);
    Referencia::factory()->create(['proveedor_id' => $this->prov->id, 'codigo_referencia' => 'OFF-1', 'activo' => false]);
    Referencia::factory()->create(['proveedor_id' => $this->prov->id, 'codigo_referencia' => 'OFF-2', 'calidad' => 'fino', 'existencia' => 3]);

    $datos = sugerir('OFF', $this->prov->id)->assertOk()->json();
    expect(array_column($datos, 'codigo_referencia'))->toBe(['OFF-2']);
    expect($datos[0]['calidad'])->toBe('fino')->and($datos[0]['existencia'])->toBe(3);
});

it('S-132 (d): máximo 10 resultados y mínimo 2 caracteres', function () {
    actuarComo(Rol::Logistica);
    foreach (range(1, 14) as $n) {
        Referencia::factory()->create(['proveedor_id' => $this->prov->id, 'codigo_referencia' => 'MAS-'.str_pad((string) $n, 2, '0', STR_PAD_LEFT)]);
    }
    expect(sugerir('MAS', $this->prov->id)->assertOk()->json())->toHaveCount(10);
    sugerir('M', $this->prov->id)->assertUnprocessable();
});

it('S-132 (e): admin sí; mostrador y contable 403', function () {
    actuarComo(Rol::Admin);
    sugerir('AB', $this->prov->id)->assertOk();
    foreach ([Rol::Mostrador, Rol::Contable] as $rol) {
        actuarComo($rol);
        sugerir('AB', $this->prov->id)->assertForbidden();
    }
});
