<?php

use App\Enums\EstadoIngreso;
use App\Enums\Rol;
use App\Models\Categoria;
use App\Models\Ingreso;
use App\Models\IngresoItem;
use App\Models\Referencia;

/*
 * S-124 (RF-04, RF-09, RF-20): costo neto inicial al crear una referencia.
 *  - Crear en Inventario (POST /referencias) exige `costo_inicial` > 0; se guarda en la referencia.
 *  - El alta desde un ingreso (`desde_ingreso`) no lo pide: el costo se escribe en la línea del documento.
 *  - Solo prellena la primera línea de compra; con una compra confirmada manda el último costo, y
 *    «Costos por producto» (que lee solo ingresos confirmados) no cambia.
 */

beforeEach(fn () => sembrarDemo());

function s124Payload(string $codigo, array $extra = []): array
{
    $base = referencia('RN-4410');

    return [
        'codigo_referencia' => $codigo, 'proveedor_id' => $base->proveedor_id, 'descripcion' => 'ARRANQUE RENAULT 9', 'precio_venta' => 50000,
        'categoria_id' => Categoria::where('admite_codigo_universal', false)->value('id') ?? Categoria::value('id'),
        ...$extra,
    ];
}

function s124Borrador(int $proveedorId, string $numero): int
{
    return test()->postJson('/api/ingresos', [
        'tipo' => 'factura', 'proveedor_id' => $proveedorId, 'numero_documento' => $numero, 'fecha' => '2026-11-28',
    ])->assertCreated()->json('id');
}

it('S-124: crear una referencia sin costo_inicial responde 422 y no la crea', function () {
    actuarComo(Rol::Logistica);

    test()->postJson('/api/referencias', s124Payload('S124-A'))->assertUnprocessable()->assertJsonValidationErrors('costo_inicial');

    expect(Referencia::where('codigo_referencia', 'S124-A')->exists())->toBeFalse();
});

it('S-124: el costo inicial debe ser un número mayor que 0', function (mixed $costo) {
    actuarComo(Rol::Admin);

    test()->postJson('/api/referencias', s124Payload('S124-B', ['costo_inicial' => $costo]))->assertUnprocessable()->assertJsonValidationErrors('costo_inicial');
})->with([0, '0.00', -1000, 'abc']);

it('S-124: con costo_inicial > 0 la referencia se crea y lo guarda', function () {
    actuarComo(Rol::Logistica);

    test()->postJson('/api/referencias', s124Payload('S124-C', ['costo_inicial' => 88000.5]))->assertCreated();

    expect(Referencia::where('codigo_referencia', 'S124-C')->value('costo_inicial'))->toBe('88000.50');
});

it('S-124: el alta desde un ingreso no pide el costo inicial y la referencia queda sin él', function () {
    actuarComo(Rol::Logistica);

    test()->postJson('/api/referencias', s124Payload('S124-D', ['desde_ingreso' => true]))->assertCreated();

    $r = Referencia::where('codigo_referencia', 'S124-D')->firstOrFail();
    expect($r->costo_inicial)->toBeNull()
        ->and($r->getAttributes())->not->toHaveKey('desde_ingreso');
});

it('S-124: editar una referencia no pide el costo y no deja cambiarlo por aquí', function () {
    actuarComo(Rol::Admin);
    $r = referencia('RN-4410');

    test()->putJson("/api/referencias/{$r->id}", ['descripcion' => 'OTRA DESCRIPCION'])->assertOk();
    test()->putJson("/api/referencias/{$r->id}", ['costo_inicial' => 1000])->assertUnprocessable()->assertJsonValidationErrors('costo_inicial');
});

it('S-124: la primera línea de compra nace con el costo inicial; una compra confirmada pasa a mandar el último costo', function () {
    actuarComo(Rol::Logistica);
    $base = referencia('RN-4410');
    test()->postJson('/api/referencias', s124Payload('S124-E', ['costo_inicial' => 88000]))->assertCreated();

    // Primer ingreso: la referencia nunca entró, la línea nace con su costo inicial.
    $uno = s124Borrador($base->proveedor_id, 'S124-001');
    $linea = lineaEscaneada(test()->postJson("/api/ingresos/{$uno}/escanear", ['codigo' => 'S124-E'])->assertCreated());
    expect($linea['costo_unitario'])->toBe('88000.00');

    // El costo real es el del documento: se corrige en la línea y se confirma.
    test()->patchJson("/api/ingresos/{$uno}/items/{$linea['id']}", ['costo_unitario' => 90000])->assertOk();
    test()->postJson("/api/ingresos/{$uno}/confirmar")->assertOk();

    // Segundo ingreso: ya hay una compra confirmada, manda su costo y no el inicial.
    $dos = s124Borrador($base->proveedor_id, 'S124-002');
    $otra = lineaEscaneada(test()->postJson("/api/ingresos/{$dos}/escanear", ['codigo' => 'S124-E'])->assertCreated());
    expect($otra['costo_unitario'])->toBe('90000.00');
});

it('S-124: un costo escrito al escanear (S-107) sigue ganándole al costo inicial', function () {
    actuarComo(Rol::Logistica);
    $base = referencia('RN-4410');
    test()->postJson('/api/referencias', s124Payload('S124-F', ['costo_inicial' => 88000]))->assertCreated();
    $id = s124Borrador($base->proveedor_id, 'S124-003');

    $linea = lineaEscaneada(test()->postJson("/api/ingresos/{$id}/escanear", ['codigo' => 'S124-F', 'costo_unitario' => 12345])->assertCreated());

    expect($linea['costo_unitario'])->toBe('12345.00');
});

it('S-124: una referencia creada desde el ingreso nace sin costo (se escribe en la línea) y no se confirma sin él', function () {
    actuarComo(Rol::Logistica);
    $base = referencia('RN-4410');
    test()->postJson('/api/referencias', s124Payload('S124-G', ['desde_ingreso' => true]))->assertCreated();
    $id = s124Borrador($base->proveedor_id, 'S124-004');

    $linea = lineaEscaneada(test()->postJson("/api/ingresos/{$id}/escanear", ['codigo' => 'S124-G'])->assertCreated());
    expect($linea['costo_unitario'])->toBe('0.00');
    test()->postJson("/api/ingresos/{$id}/confirmar")->assertUnprocessable(); // no se confirma con líneas sin costo
});

it('S-124: «Costos por producto» no cambia: el costo inicial no es una compra', function () {
    actuarComo(Rol::Admin);
    test()->postJson('/api/referencias', s124Payload('S124-H', ['costo_inicial' => 77000]))->assertCreated();
    $r = Referencia::where('codigo_referencia', 'S124-H')->firstOrFail();

    $resp = test()->getJson("/api/costos?referencia_id={$r->id}")->assertOk();

    expect($resp->json('data'))->toBe([])
        ->and(json_encode($resp->json()))->not->toContain('77000');
    // Y el último costo de Inventario sigue sin compras confirmadas.
    $ficha = test()->getJson("/api/referencias/{$r->id}?con_costo=1")->assertOk();
    expect($ficha->json('data.ultimo_costo') ?? $ficha->json('ultimo_costo'))->toBeNull();
});

it('S-124: los ingresos ya confirmados y su corrección (RF-28) no dependen del costo inicial', function () {
    actuarComo(Rol::Logistica);
    $base = referencia('RN-4410');
    test()->postJson('/api/referencias', s124Payload('S124-I', ['costo_inicial' => 88000]))->assertCreated();
    $id = s124Borrador($base->proveedor_id, 'S124-005');
    $linea = lineaEscaneada(test()->postJson("/api/ingresos/{$id}/escanear", ['codigo' => 'S124-I'])->assertCreated());
    test()->patchJson("/api/ingresos/{$id}/items/{$linea['id']}", ['costo_unitario' => 95000])->assertOk();
    test()->postJson("/api/ingresos/{$id}/confirmar")->assertOk();

    // Corregir el costo del confirmado: la vista previa usa lo digitado, no el costo inicial de la referencia.
    $cuerpo = [
        'motivo' => 'Se corrigió el costo de la línea',
        'items' => [['id' => $linea['id'], 'cantidad' => 1, 'costo_unitario' => 96000, 'descuento_porcentaje' => 0, 'iva_porcentaje' => 19]],
    ];
    test()->postJson("/api/ingresos/{$id}/correcciones/vista-previa", $cuerpo)->assertOk();
    test()->postJson("/api/ingresos/{$id}/correcciones", $cuerpo)->assertSuccessful();

    expect(Ingreso::find($id)->estado)->toBe(EstadoIngreso::Confirmado);
    expect((string) IngresoItem::find($linea['id'])->costo_unitario)->toBe('96000.00');
});
