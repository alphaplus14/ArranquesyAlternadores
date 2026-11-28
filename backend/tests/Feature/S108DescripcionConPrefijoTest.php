<?php

use App\Enums\Rol;
use App\Models\Auditoria;
use App\Models\Categoria;
use App\Models\Referencia;

/*
 * S-108 (RF-04, RF-20; S-85; reemplaza el comportamiento de S-106): al CREAR una referencia el servidor
 * completa la descripción con el prefijo de la categoría (su «prefijo de descripción» o, si no, su nombre);
 * quien la crea solo escribe el vehículo o el detalle. Al editar no se antepone nada. El prefijo lo fija el
 * admin y no cambia las referencias ya guardadas.
 */

beforeEach(fn () => sembrarDemo());

function s108Categoria(string $nombre, ?string $prefijo = null): Categoria
{
    return Categoria::create(['nombre' => $nombre, 'prefijo_descripcion' => $prefijo, 'admite_codigo_universal' => false]);
}

function s108Crear(Categoria $categoria, string $codigo, ?string $descripcion, array $extra = [])
{
    $proveedorId = Referencia::orderBy('id')->value('proveedor_id');

    return test()->postJson('/api/referencias', [
        'codigo_referencia' => $codigo, 'proveedor_id' => $proveedorId, 'categoria_id' => $categoria->id,
        'descripcion' => $descripcion, 'precio_venta' => 50000, ...$extra,
    ]);
}

it('S-108: con prefijo de la categoría, «jhon derez 12v» se guarda como «AUTOMÁTICO JHON DEREZ 12V»', function () {
    actuarComo(Rol::Logistica);
    $categoria = s108Categoria('Automáticos / solenoides S108', 'automático');

    $id = s108Crear($categoria, 'S108-A', '  jhon derez 12v ')->assertCreated()
        ->assertJsonPath('descripcion', 'AUTOMÁTICO JHON DEREZ 12V')->json('id');

    expect(Referencia::find($id)->descripcion)->toBe('AUTOMÁTICO JHON DEREZ 12V');
});

it('S-108: sin prefijo usa el nombre de la categoría', function () {
    actuarComo(Rol::Logistica);
    $categoria = s108Categoria('Arranque S108');

    s108Crear($categoria, 'S108-B', 'renault 9')->assertCreated()->assertJsonPath('descripcion', 'ARRANQUE S108 RENAULT 9');
    // Un prefijo en blanco también cuenta como «sin prefijo».
    $categoria->update(['prefijo_descripcion' => '   ']);
    s108Crear($categoria, 'S108-B2', 'mazda')->assertCreated()->assertJsonPath('descripcion', 'ARRANQUE S108 MAZDA');
});

it('S-108: lo escrito que ya empieza por el prefijo no se duplica (sin distinguir mayúsculas), pero solo como palabra completa', function () {
    actuarComo(Rol::Logistica);
    $categoria = s108Categoria('Arranque', 'ARRANQUE');

    s108Crear($categoria, 'S108-C1', 'ARRANQUE RENAULT 9')->assertCreated()->assertJsonPath('descripcion', 'ARRANQUE RENAULT 9');
    s108Crear($categoria, 'S108-C2', 'arranque renault 12')->assertCreated()->assertJsonPath('descripcion', 'ARRANQUE RENAULT 12');
    // «ARRANQUES» es otra palabra: sí se antepone.
    s108Crear($categoria, 'S108-C3', 'arranques de moto')->assertCreated()->assertJsonPath('descripcion', 'ARRANQUE ARRANQUES DE MOTO');
});

it('S-108: si solo queda el prefijo (o nada) responde 422 «Agregue el vehículo o el detalle»', function (?string $escrito) {
    actuarComo(Rol::Logistica);
    $categoria = s108Categoria('Arranque', 'ARRANQUE');

    s108Crear($categoria, 'S108-D', $escrito)->assertUnprocessable()
        ->assertJsonValidationErrors(['descripcion' => 'Agregue el vehículo o el detalle (p. ej. RENAULT 9)']);

    expect(Referencia::where('codigo_referencia', 'S108-D')->exists())->toBeFalse();
})->with([null, '', '   ', 'arranque', ' ARRANQUE ']);

it('S-108: el máximo de 255 se valida sobre la descripción final (con el prefijo)', function () {
    actuarComo(Rol::Logistica);
    $categoria = s108Categoria('Arranque', 'ARRANQUE');

    s108Crear($categoria, 'S108-E1', str_repeat('A', 247))->assertUnprocessable()->assertJsonValidationErrors('descripcion'); // 8 + 1 + 247 = 256
    s108Crear($categoria, 'S108-E2', str_repeat('A', 246))->assertCreated();                                              // 255
});

it('S-108: editar no antepone nada y cambiar la categoría no toca la descripción', function () {
    actuarComo(Rol::Logistica);
    $arranque = s108Categoria('Arranque', 'ARRANQUE');
    $alternador = s108Categoria('Alternador', 'ALTERNADOR');
    $id = s108Crear($arranque, 'S108-F', 'renault 9')->assertCreated()->json('id');

    $this->patchJson("/api/referencias/{$id}", ['descripcion' => 'solo el detalle'])->assertOk()->assertJsonPath('descripcion', 'SOLO EL DETALLE');
    $this->patchJson("/api/referencias/{$id}", ['categoria_id' => $alternador->id])->assertOk()->assertJsonPath('descripcion', 'SOLO EL DETALLE');
    // Al editar, dejar solo el prefijo tampoco se rechaza: la edición no compone nada.
    $this->patchJson("/api/referencias/{$id}", ['descripcion' => 'alternador'])->assertOk()->assertJsonPath('descripcion', 'ALTERNADOR');
});

it('S-108: el flujo del ingreso (crear la referencia y escanearla con su costo) usa la misma descripción compuesta', function () {
    actuarComo(Rol::Logistica);
    $categoria = s108Categoria('Regulador', 'REGULADOR');
    $proveedorId = Referencia::orderBy('id')->value('proveedor_id');
    $ingreso = test()->postJson('/api/ingresos', ['tipo' => 'factura', 'proveedor_id' => $proveedorId, 'numero_documento' => 'S108-1', 'fecha' => '2026-11-28'])->assertCreated()->json('id');

    s108Crear($categoria, 'S108-G', 'renault 9')->assertCreated()->assertJsonPath('descripcion', 'REGULADOR RENAULT 9');
    $linea = lineaEscaneada(test()->postJson("/api/ingresos/{$ingreso}/escanear", ['codigo' => 'S108-G', 'costo_unitario' => 30000])->assertCreated());

    expect($linea['referencia']['descripcion'])->toBe('REGULADOR RENAULT 9')->and($linea['costo_unitario'])->toBe('30000.00');
});

it('S-108: el admin guarda el prefijo normalizado y queda auditado; vacío lo quita; más de 60 → 422', function () {
    actuarComo(Rol::Admin);
    $categoria = s108Categoria('Automáticos / solenoides S108');

    $this->patchJson("/api/categorias/{$categoria->id}", ['prefijo_descripcion' => '  automático '])->assertOk()->assertJsonPath('prefijo_descripcion', 'AUTOMÁTICO');
    expect($categoria->fresh()->prefijo_descripcion)->toBe('AUTOMÁTICO')
        ->and(Auditoria::where(['tabla' => 'categorias', 'registro_id' => $categoria->id, 'campo' => 'prefijo_descripcion'])->count())->toBe(1);

    $fila = Auditoria::where(['tabla' => 'categorias', 'registro_id' => $categoria->id, 'campo' => 'prefijo_descripcion'])->first();
    expect($fila->valor_nuevo)->toBe('AUTOMÁTICO');

    $this->patchJson("/api/categorias/{$categoria->id}", ['prefijo_descripcion' => ''])->assertOk()->assertJsonPath('prefijo_descripcion', null);
    $this->patchJson("/api/categorias/{$categoria->id}", ['prefijo_descripcion' => str_repeat('A', 61)])->assertUnprocessable()->assertJsonValidationErrors('prefijo_descripcion');
});

it('S-108: logística y mostrador no editan la categoría (403) y, al crear una, el prefijo se ignora', function () {
    $categoria = s108Categoria('Arranque');

    actuarComo(Rol::Logistica);
    $this->patchJson("/api/categorias/{$categoria->id}", ['prefijo_descripcion' => 'X'])->assertForbidden();
    $this->postJson('/api/categorias', ['nombre' => 'Creada por logística S108', 'prefijo_descripcion' => 'COLADO'])
        ->assertCreated()->assertJsonPath('prefijo_descripcion', null);

    actuarComo(Rol::Mostrador);
    $this->patchJson("/api/categorias/{$categoria->id}", ['prefijo_descripcion' => 'X'])->assertForbidden();

    expect($categoria->fresh()->prefijo_descripcion)->toBeNull();
});

it('S-108: el listado de categorías trae el prefijo (la vista previa no pide nada más) y cambiarlo no toca las referencias ya guardadas', function () {
    actuarComo(Rol::Admin);
    $categoria = s108Categoria('Arranque', 'ARRANQUE');
    $id = s108Crear($categoria, 'S108-H', 'renault 9')->assertCreated()->json('id');

    $this->patchJson("/api/categorias/{$categoria->id}", ['prefijo_descripcion' => 'MOTOR DE ARRANQUE'])->assertOk();

    actuarComo(Rol::Logistica);
    $lista = collect($this->getJson('/api/categorias')->assertOk()->json());
    expect($lista->firstWhere('id', $categoria->id)['prefijo_descripcion'])->toBe('MOTOR DE ARRANQUE')
        ->and(Referencia::find($id)->descripcion)->toBe('ARRANQUE RENAULT 9');
});
