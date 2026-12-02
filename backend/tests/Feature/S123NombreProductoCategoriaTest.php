<?php

use App\Enums\Rol;
use App\Models\Auditoria;
use App\Models\Categoria;
use App\Models\Referencia;

/*
 * S-123 (RF-01, RF-04, RF-20; S-85; REEMPLAZA a S-108 en el origen del prefijo): cada categoría puede tener un «nombre
 * del producto» en singular (`categorias.nombre_producto`). Al CREAR una referencia el servidor completa la descripción
 * con él («REGULADOR» + «mazda 3» → «REGULADOR MAZDA 3»); sin nombre del producto no se antepone nada (ya no se usa el
 * nombre de la categoría). Al editar no se antepone nada. Admin y logística lo fijan al crear la categoría; editarlo es
 * solo del admin, queda auditado y no reescribe las referencias ya guardadas.
 */

beforeEach(fn () => sembrarDemo());

function s123Categoria(string $nombre, ?string $producto = null): Categoria
{
    return Categoria::create(['nombre' => $nombre, 'nombre_producto' => $producto, 'admite_codigo_universal' => false]);
}

function s123Crear(Categoria $categoria, string $codigo, ?string $descripcion, array $extra = [])
{
    $proveedorId = Referencia::orderBy('id')->value('proveedor_id');

    return test()->postJson('/api/referencias', [
        'codigo_referencia' => $codigo, 'proveedor_id' => $proveedorId, 'categoria_id' => $categoria->id,
        'descripcion' => $descripcion, 'precio_venta' => 50000, 'costo_inicial' => 10000, ...$extra,
    ]);
}

it('S-123: con nombre del producto, «mazda 3» se guarda como «REGULADOR MAZDA 3»', function () {
    actuarComo(Rol::Logistica);
    $categoria = s123Categoria('Reguladores S123', 'regulador');

    $id = s123Crear($categoria, 'S123-A', '  mazda 3 ')->assertCreated()
        ->assertJsonPath('descripcion', 'REGULADOR MAZDA 3')->json('id');

    expect(Referencia::find($id)->descripcion)->toBe('REGULADOR MAZDA 3');
});

it('S-123: una categoría sin nombre del producto funciona como siempre: la descripción queda como se escribió', function () {
    actuarComo(Rol::Logistica);
    $categoria = s123Categoria('Arranque S123');

    s123Crear($categoria, 'S123-B', 'renault 9')->assertCreated()->assertJsonPath('descripcion', 'RENAULT 9');
    // Un nombre del producto en blanco también cuenta como «sin nombre».
    $categoria->update(['nombre_producto' => '   ']);
    s123Crear($categoria, 'S123-B2', 'mazda')->assertCreated()->assertJsonPath('descripcion', 'MAZDA');
    // Y no exige detalle más allá de lo que ya exigía (la descripción es obligatoria).
    s123Crear($categoria, 'S123-B3', null)->assertUnprocessable()->assertJsonValidationErrors('descripcion');
});

it('S-123: lo escrito que ya empieza por el nombre del producto no se duplica (sin distinguir mayúsculas), pero solo como palabra completa', function () {
    actuarComo(Rol::Logistica);
    $categoria = s123Categoria('Arranques S123b', 'ARRANQUE');

    s123Crear($categoria, 'S123-C1', 'ARRANQUE RENAULT 9')->assertCreated()->assertJsonPath('descripcion', 'ARRANQUE RENAULT 9');
    s123Crear($categoria, 'S123-C2', 'arranque renault 12')->assertCreated()->assertJsonPath('descripcion', 'ARRANQUE RENAULT 12');
    // «ARRANQUES» es otra palabra: sí se antepone.
    s123Crear($categoria, 'S123-C3', 'arranques de moto')->assertCreated()->assertJsonPath('descripcion', 'ARRANQUE ARRANQUES DE MOTO');
});

it('S-123: si solo queda el nombre del producto (o nada) responde 422 «Agregue el vehículo o el detalle»', function (?string $escrito) {
    actuarComo(Rol::Logistica);
    $categoria = s123Categoria('Arranques S123b', 'ARRANQUE');

    s123Crear($categoria, 'S123-D', $escrito)->assertUnprocessable()
        ->assertJsonValidationErrors(['descripcion' => 'Agregue el vehículo o el detalle (p. ej. RENAULT 9)']);

    expect(Referencia::where('codigo_referencia', 'S123-D')->exists())->toBeFalse();
})->with([null, '', '   ', 'arranque', ' ARRANQUE ']);

it('S-123: el máximo de 255 se valida sobre la descripción final (con el nombre del producto)', function () {
    actuarComo(Rol::Logistica);
    $categoria = s123Categoria('Arranques S123b', 'ARRANQUE');

    s123Crear($categoria, 'S123-E1', str_repeat('A', 247))->assertUnprocessable()->assertJsonValidationErrors('descripcion'); // 8 + 1 + 247 = 256
    s123Crear($categoria, 'S123-E2', str_repeat('A', 246))->assertCreated();                                              // 255
});

it('S-123: editar no antepone nada y cambiar la categoría no toca la descripción', function () {
    actuarComo(Rol::Logistica);
    $arranque = s123Categoria('Arranques S123b', 'ARRANQUE');
    $alternador = s123Categoria('Alternadores S123b', 'ALTERNADOR');
    $id = s123Crear($arranque, 'S123-F', 'renault 9')->assertCreated()->json('id');

    // El formulario de edición arma la descripción completa; el servidor la guarda tal cual (en mayúscula).
    $this->patchJson("/api/referencias/{$id}", ['descripcion' => 'solo el detalle'])->assertOk()->assertJsonPath('descripcion', 'SOLO EL DETALLE');
    $this->patchJson("/api/referencias/{$id}", ['categoria_id' => $alternador->id])->assertOk()->assertJsonPath('descripcion', 'SOLO EL DETALLE');
    // Al editar, dejar solo el nombre del producto tampoco se rechaza: la edición no compone nada.
    $this->patchJson("/api/referencias/{$id}", ['descripcion' => 'alternador'])->assertOk()->assertJsonPath('descripcion', 'ALTERNADOR');
});

it('S-123: una referencia vieja (descripción sin el nombre del producto) se edita sin que se le anteponga nada', function () {
    actuarComo(Rol::Logistica);
    $categoria = s123Categoria('Reguladores viejos', null);
    $id = s123Crear($categoria, 'S123-V', 'regulador mazda 3')->assertCreated()->assertJsonPath('descripcion', 'REGULADOR MAZDA 3')->json('id');
    // La categoría recibe su nombre del producto DESPUÉS; la referencia ya creada no cambia.
    actuarComo(Rol::Admin);
    $this->patchJson("/api/categorias/{$categoria->id}", ['nombre_producto' => 'Alternador'])->assertOk();
    expect(Referencia::find($id)->descripcion)->toBe('REGULADOR MAZDA 3');

    $this->patchJson("/api/referencias/{$id}", ['precio_venta' => 61000])->assertOk()->assertJsonPath('descripcion', 'REGULADOR MAZDA 3');
});

it('S-123: el flujo del ingreso (crear la referencia y escanearla con su costo) usa la misma descripción compuesta', function () {
    actuarComo(Rol::Logistica);
    $categoria = s123Categoria('Reguladores S123b', 'REGULADOR');
    $proveedorId = Referencia::orderBy('id')->value('proveedor_id');
    $ingreso = test()->postJson('/api/ingresos', ['tipo' => 'factura', 'proveedor_id' => $proveedorId, 'numero_documento' => 'S123-1', 'fecha' => '2026-11-28'])->assertCreated()->json('id');

    s123Crear($categoria, 'S123-G', 'renault 9')->assertCreated()->assertJsonPath('descripcion', 'REGULADOR RENAULT 9');
    $linea = lineaEscaneada(test()->postJson("/api/ingresos/{$ingreso}/escanear", ['codigo' => 'S123-G', 'costo_unitario' => 30000])->assertCreated());

    expect($linea['referencia']['descripcion'])->toBe('REGULADOR RENAULT 9')->and($linea['costo_unitario'])->toBe('30000.00');
});

it('S-123: admin y logística fijan el nombre del producto al crear la categoría, normalizado; el mostrador no crea (403)', function () {
    actuarComo(Rol::Logistica);
    $this->postJson('/api/categorias', ['nombre' => 'Reguladores creada S123', 'nombre_producto' => '  regulador   de   voltaje '])
        ->assertCreated()->assertJsonPath('nombre_producto', 'REGULADOR DE VOLTAJE');

    actuarComo(Rol::Admin);
    $this->postJson('/api/categorias', ['nombre' => 'Bobinas creada S123', 'nombre_producto' => 'bobina'])
        ->assertCreated()->assertJsonPath('nombre_producto', 'BOBINA');
    // Sin nombre del producto la categoría se crea igual (opcional); vacío = null.
    $this->postJson('/api/categorias', ['nombre' => 'Sin producto S123'])->assertCreated()->assertJsonPath('nombre_producto', null);
    $this->postJson('/api/categorias', ['nombre' => 'Vacía S123', 'nombre_producto' => '   '])->assertCreated()->assertJsonPath('nombre_producto', null);
    $this->postJson('/api/categorias', ['nombre' => 'Larga S123', 'nombre_producto' => str_repeat('A', 61)])->assertUnprocessable()->assertJsonValidationErrors('nombre_producto');

    actuarComo(Rol::Mostrador);
    $this->postJson('/api/categorias', ['nombre' => 'Del mostrador S123', 'nombre_producto' => 'X'])->assertForbidden();
});

it('S-123: el admin edita el nombre del producto, normalizado y auditado; vacío lo quita; más de 60 → 422', function () {
    actuarComo(Rol::Admin);
    $categoria = s123Categoria('Automáticos / solenoides S123');

    $this->patchJson("/api/categorias/{$categoria->id}", ['nombre_producto' => '  automático '])->assertOk()->assertJsonPath('nombre_producto', 'AUTOMÁTICO');
    $filas = Auditoria::where(['tabla' => 'categorias', 'registro_id' => $categoria->id, 'campo' => 'nombre_producto'])->get();
    expect($categoria->fresh()->nombre_producto)->toBe('AUTOMÁTICO')
        ->and($filas)->toHaveCount(1)
        ->and($filas[0]->valor_anterior)->toBeNull()
        ->and($filas[0]->valor_nuevo)->toBe('AUTOMÁTICO')
        ->and($filas[0]->usuario_id)->toBe(auth()->id());

    // Un segundo cambio guarda el valor anterior.
    $this->patchJson("/api/categorias/{$categoria->id}", ['nombre_producto' => 'Solenoide'])->assertOk();
    $ultima = Auditoria::where(['tabla' => 'categorias', 'registro_id' => $categoria->id, 'campo' => 'nombre_producto'])->orderByDesc('id')->first();
    expect($ultima->valor_anterior)->toBe('AUTOMÁTICO')->and($ultima->valor_nuevo)->toBe('SOLENOIDE');

    $this->patchJson("/api/categorias/{$categoria->id}", ['nombre_producto' => ''])->assertOk()->assertJsonPath('nombre_producto', null);
    $this->patchJson("/api/categorias/{$categoria->id}", ['nombre_producto' => str_repeat('A', 61)])->assertUnprocessable()->assertJsonValidationErrors('nombre_producto');
});

it('S-123, S-138: el mostrador no edita la categoría (403); logística sí (queda auditado)', function () {
    $categoria = s123Categoria('Arranque S123b', 'ARRANQUE');

    actuarComo(Rol::Mostrador);
    $this->patchJson("/api/categorias/{$categoria->id}", ['nombre_producto' => 'X'])->assertForbidden();
    expect($categoria->fresh()->nombre_producto)->toBe('ARRANQUE');

    actuarComo(Rol::Logistica);
    $this->patchJson("/api/categorias/{$categoria->id}", ['nombre_producto' => 'Y'])->assertOk()->assertJsonPath('nombre_producto', 'Y');
});

it('S-123: el listado de categorías trae el nombre del producto y cambiarlo NO reescribe las referencias ya guardadas', function () {
    actuarComo(Rol::Admin);
    $categoria = s123Categoria('Arranques S123b', 'ARRANQUE');
    $id = s123Crear($categoria, 'S123-H', 'renault 9')->assertCreated()->json('id');

    $this->patchJson("/api/categorias/{$categoria->id}", ['nombre_producto' => 'MOTOR DE ARRANQUE'])->assertOk();

    actuarComo(Rol::Logistica);
    $lista = collect($this->getJson('/api/categorias')->assertOk()->json());
    expect($lista->firstWhere('id', $categoria->id)['nombre_producto'])->toBe('MOTOR DE ARRANQUE')
        ->and(Referencia::find($id)->descripcion)->toBe('ARRANQUE RENAULT 9');

    // Las nuevas sí llevan el nombre nuevo.
    s123Crear($categoria, 'S123-H2', 'mazda 3')->assertCreated()->assertJsonPath('descripcion', 'MOTOR DE ARRANQUE MAZDA 3');
});
