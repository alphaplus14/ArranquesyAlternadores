<?php

use App\Enums\Rol;
use App\Models\Auditoria;
use App\Models\Categoria;
use App\Models\Referencia;

/*
 * S-130 (RF-01, RF-04, RF-20; ajusta S-71, S-107) y S-132: al CREAR una referencia el costo neto unitario (sin IVA) es OPCIONAL;
 * si viene debe ser mayor que 0 y se guarda en `referencias.costo_inicial`. Solo se escribe al crear; no es el costo de compra: el último
 * costo, el anterior y la variación siguen saliendo de las compras confirmadas (S-71). Inventario lo muestra, marcado
 * «inicial», mientras la referencia no tenga compras confirmadas. La creación queda auditada con usuario y fecha.
 */

beforeEach(fn () => sembrarDemo());

function s130Datos(string $codigo, array $extra = []): array
{
    return [
        'codigo_referencia' => $codigo,
        'proveedor_id' => Referencia::orderBy('id')->value('proveedor_id'),
        'categoria_id' => Categoria::where('admite_codigo_universal', false)->value('id'),
        'descripcion' => 'Arranque Renault 9',
        'precio_venta' => 50000,
        ...$extra,
    ];
}

it('S-130: crear una referencia guarda el costo neto en costo_inicial', function () {
    actuarComo(Rol::Logistica);

    $id = $this->postJson('/api/referencias', s130Datos('S130-A', ['costo_inicial' => '31500.50']))->assertCreated()->json('id');

    expect(Referencia::find($id)->costo_inicial)->toBe('31500.50');
});

it('S-132: sin costo (omitido, null o vacío) la referencia se crea sin costo inicial', function (mixed $costo) {
    actuarComo(Rol::Logistica);

    $datos = s130Datos('S130-B', $costo === '__falta__' ? [] : ['costo_inicial' => $costo]);
    $id = $this->postJson('/api/referencias', $datos)->assertCreated()->json('id');

    expect(Referencia::find($id)->costo_inicial)->toBeNull();
})->with(['__falta__', null, '']);

it('S-132: un costo con 0, negativo o no numérico responde 422 y no crea la referencia', function (mixed $costo) {
    actuarComo(Rol::Logistica);

    $this->postJson('/api/referencias', s130Datos('S130-F', ['costo_inicial' => $costo]))->assertUnprocessable()->assertJsonValidationErrors('costo_inicial');

    expect(Referencia::where('codigo_referencia', 'S130-F')->exists())->toBeFalse();
})->with([0, '0.00', -1000, 'abc']);

it('S-132: el precio de venta sigue siendo obligatorio y mayor que 0, con o sin costo', function () {
    actuarComo(Rol::Logistica);

    $this->postJson('/api/referencias', s130Datos('S130-G', ['precio_venta' => 0, 'costo_inicial' => 1000]))->assertUnprocessable()->assertJsonValidationErrors('precio_venta');
    $sin = s130Datos('S130-G');
    unset($sin['precio_venta']);
    $this->postJson('/api/referencias', $sin)->assertUnprocessable()->assertJsonValidationErrors('precio_venta');
});

it('S-130: los mensajes de error son claros', function () {
    actuarComo(Rol::Logistica);

    $this->postJson('/api/referencias', s130Datos('S130-C', ['costo_inicial' => 0]))->assertJsonPath('errors.costo_inicial.0', 'El costo neto debe ser mayor que 0.');
    $this->postJson('/api/referencias', s130Datos('S130-C', ['costo_inicial' => 'abc']))->assertJsonPath('errors.costo_inicial.0', 'El costo neto debe ser un número.');
});

it('S-130: el admin también puede crear (con o sin costo) y el mostrador no crea (403)', function () {
    actuarComo(Rol::Admin);
    $this->postJson('/api/referencias', s130Datos('S130-D'))->assertCreated();
    $this->postJson('/api/referencias', s130Datos('S130-H', ['costo_inicial' => 1000]))->assertCreated();

    actuarComo(Rol::Mostrador);
    $this->postJson('/api/referencias', s130Datos('S130-E', ['costo_inicial' => 1000]))->assertForbidden();
});

it('S-130: editar no pide ni cambia el costo; un costo_inicial enviado al editar se ignora', function () {
    actuarComo(Rol::Logistica);
    $id = $this->postJson('/api/referencias', s130Datos('S130-F', ['costo_inicial' => 20000]))->assertCreated()->json('id');

    $this->patchJson("/api/referencias/{$id}", ['descripcion' => 'Otra descripción'])->assertOk();
    $this->patchJson("/api/referencias/{$id}", ['precio_venta' => 61000, 'costo_inicial' => 999])->assertOk();

    expect(Referencia::find($id)->costo_inicial)->toBe('20000.00');
});

it('S-130: las referencias existentes (sin costo inicial) se siguen editando sin pedirlo', function () {
    actuarComo(Rol::Logistica);
    $existente = Referencia::first();
    expect($existente->costo_inicial)->toBeNull();

    $this->patchJson("/api/referencias/{$existente->id}", ['descripcion' => 'Editada sin costo'])->assertOk();

    expect($existente->fresh()->costo_inicial)->toBeNull();
});

it('S-130: la creación queda auditada con usuario y fecha, y trae el costo inicial', function () {
    $usuario = actuarComo(Rol::Logistica);
    $id = $this->postJson('/api/referencias', s130Datos('S130-G', ['costo_inicial' => 45000]))->assertCreated()->json('id');

    $fila = Auditoria::where(['tabla' => 'referencias', 'registro_id' => $id, 'campo' => '*'])->firstOrFail();
    expect($fila->usuario_id)->toBe($usuario->id)
        ->and($fila->created_at)->not->toBeNull()
        ->and((float) json_decode($fila->valor_nuevo, true)['costo_inicial'])->toBe(45000.0);
});

it('S-130: la respuesta de crear, el escaneo y la búsqueda no llevan el costo inicial (S-71: sin costos fuera de Inventario)', function () {
    actuarComo(Rol::Logistica);
    $creada = $this->postJson('/api/referencias', s130Datos('S130-H', ['costo_inicial' => 45000]))->assertCreated();
    $creada->assertJsonMissingPath('costo_inicial');

    $this->getJson('/api/buscar?q=S130-H')->assertOk()->assertJsonMissingPath('referencias.0.costo_inicial');
    expect($creada->json())->not->toHaveKey('ultimo_costo');
});

it('S-130: Inventario muestra el costo inicial («inicial») mientras no haya compras, y la compra confirmada lo reemplaza', function () {
    actuarComo(Rol::Logistica);
    $id = $this->postJson('/api/referencias', s130Datos('S130-I', ['costo_inicial' => 45000]))->assertCreated()->json('id');

    $fila = fn () => collect($this->getJson('/api/inventario?q=S130-I')->assertOk()->json('data'))->firstWhere('id', $id);

    expect($fila()['ultimo_costo'])->toMatchArray(['valor' => '45000.00', 'inicial' => true]);
    // Es solo el costo inicial: el historial de compras sigue vacío y no hay documento.
    expect($fila()['ultimo_costo'])->not->toHaveKey('numero_documento');
    $this->getJson("/api/costos?referencia_id={$id}")->assertOk()->assertJsonCount(0, 'data');

    // Una compra confirmada con otro costo manda: el costo de compra, sin marca «inicial».
    $proveedor = Referencia::find($id)->proveedor_id;
    $ingreso = $this->postJson('/api/ingresos', ['tipo' => 'factura', 'proveedor_id' => $proveedor, 'numero_documento' => 'S130-F1', 'fecha' => '2026-11-28'])->assertCreated()->json('id');
    $this->postJson("/api/ingresos/{$ingreso}/escanear", ['codigo' => 'S130-I', 'costo_unitario' => 52000])->assertCreated();
    $this->postJson("/api/ingresos/{$ingreso}/confirmar")->assertOk();

    $despues = $fila()['ultimo_costo'];
    expect($despues['valor'])->toBe('52000.00')->and($despues)->not->toHaveKey('inicial');
});

it('S-130: el mostrador ve el costo inicial en Inventario solo si tiene el permiso del último costo; el contable no entra a Inventario', function () {
    actuarComo(Rol::Logistica);
    $id = $this->postJson('/api/referencias', s130Datos('S130-J', ['costo_inicial' => 45000]))->assertCreated()->json('id');

    actuarComo(Rol::Mostrador);
    $fila = collect($this->getJson('/api/inventario?q=S130-J')->assertOk()->json('data'))->firstWhere('id', $id);
    expect($fila['ultimo_costo'])->toMatchArray(['valor' => '45000.00', 'inicial' => true]);

    actuarComo(Rol::Contable);
    $this->getJson('/api/inventario?q=S130-J')->assertForbidden();
});
