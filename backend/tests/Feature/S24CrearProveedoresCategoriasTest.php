<?php

use App\Enums\Rol;
use App\Models\Auditoria;
use App\Models\Categoria;
use App\Models\CodigoUniversal;
use App\Models\Proveedor;
use App\Models\Referencia;

/*
 * S-24 (RF-04, RF-20, regla 12): logística y admin crean proveedores y categorías; mostrador no crea nada de
 * esto. Toda creación se audita (RF-11). AJUSTADO POR S-138: logística también ve y edita proveedores y
 * categorías y activa «admite código universal»; borrar sigue siendo solo del admin.
 */

beforeEach(fn () => sembrarDemo());

it('S-24 (a): logística y admin crean un proveedor; mostrador recibe 403', function () {
    actuarComo(Rol::Logistica);
    $this->postJson('/api/proveedores', ['nombre' => 'Eléctricos Ochoa', 'nit' => ' 900.123.456-8 ', 'plazo_dias' => 45])
        ->assertCreated()
        ->assertExactJson(['id' => Proveedor::where('nombre', 'Eléctricos Ochoa')->value('id'), 'nombre' => 'Eléctricos Ochoa', 'nit' => '900.123.456-8', 'dv' => 8, 'asesor' => null, 'plazo_dias' => 45]);

    actuarComo(Rol::Admin);
    $this->postJson('/api/proveedores', ['nombre' => 'Baterías del Sur', 'nit' => '811.222.333-2'])->assertCreated();

    actuarComo(Rol::Mostrador);
    $this->postJson('/api/proveedores', ['nombre' => 'No debe existir', 'nit' => '811.000.000-2'])->assertForbidden();
    expect(Proveedor::where('nombre', 'No debe existir')->exists())->toBeFalse();
});

it('S-24 (b), S-138: logística edita un proveedor (200) pero no lo borra (403); mostrador y contable, 403', function () {
    $proveedor = Proveedor::where('nombre', 'Autopartes Central')->first();

    $logistica = actuarComo(Rol::Logistica);
    $this->patchJson("/api/proveedores/{$proveedor->id}", ['nombre' => 'Otro nombre'])->assertOk();
    $this->deleteJson("/api/proveedores/{$proveedor->id}")->assertForbidden();
    expect($proveedor->fresh()->nombre)->toBe('Otro nombre');
    $auditoria = Auditoria::where('tabla', 'proveedores')->where('registro_id', $proveedor->id)->where('campo', 'nombre')->latest('id')->first();
    expect($auditoria->valor_anterior)->toBe('Autopartes Central')->and($auditoria->valor_nuevo)->toBe('Otro nombre')->and($auditoria->usuario_id)->toBe($logistica->id);

    foreach ([Rol::Mostrador, Rol::Contable] as $rol) {
        actuarComo($rol);
        $this->patchJson("/api/proveedores/{$proveedor->id}", ['nombre' => 'Intruso'])->assertForbidden();
    }
    expect($proveedor->fresh()->nombre)->toBe('Otro nombre');
});

it('S-24 (c): un nombre de proveedor repetido con otras mayúsculas o tildes responde 422', function (string $nombre) {
    actuarComo(Rol::Logistica);
    $existente = Proveedor::where('nombre', 'Distribuidora Eléctrica')->first();

    $this->postJson('/api/proveedores', ['nombre' => $nombre])
        ->assertUnprocessable()
        ->assertJsonValidationErrors('nombre')
        ->assertJsonPath('proveedor_existente_id', $existente->id);
})->with(['DISTRIBUIDORA ELECTRICA', 'distribuidora eléctrica', '  Distribuidora Electrica ']);

it('S-24 (d): un NIT repetido en otra forma responde 422 con proveedor_existente_id', function (string $nit) {
    actuarComo(Rol::Logistica);
    $existente = Proveedor::create(['nombre' => 'Repuestos Ochoa', 'nit' => '900.123.456-8']);

    $this->postJson('/api/proveedores', ['nombre' => 'Otro proveedor', 'nit' => $nit])
        ->assertUnprocessable()
        ->assertJsonValidationErrors('nit')
        ->assertJsonPath('proveedor_existente_id', $existente->id)
        ->assertJsonPath('proveedor_existente', 'Repuestos Ochoa');
})->with(['9001234568', '900 123 456 8', '900-123-456-8', '900123456']);

it('S-24 (e): plazo fuera de 0 a 365 responde 422; sin plazo se crea (S-29: el NIT sí es obligatorio)', function (mixed $plazo) {
    actuarComo(Rol::Logistica);

    $this->postJson('/api/proveedores', ['nombre' => 'Con plazo raro', 'nit' => '811.333.444-8', 'plazo_dias' => $plazo])
        ->assertUnprocessable()->assertJsonValidationErrors('plazo_dias');
    $this->postJson('/api/proveedores', ['nombre' => 'Sin plazo', 'nit' => '811.333.444-8'])
        ->assertCreated()->assertJsonPath('asesor', null)->assertJsonPath('plazo_dias', null);
})->with([-1, 366, 2.5]);

it('S-24 (f): logística y admin crean una categoría; mostrador recibe 403', function () {
    actuarComo(Rol::Logistica);
    $this->postJson('/api/categorias', ['nombre' => 'Bobinas'])->assertCreated()->assertJsonPath('nombre', 'Bobinas');

    actuarComo(Rol::Admin);
    $this->postJson('/api/categorias', ['nombre' => 'Rectificadores', 'admite_codigo_universal' => true])
        ->assertCreated()->assertJsonPath('admite_codigo_universal', true);

    actuarComo(Rol::Mostrador);
    $this->postJson('/api/categorias', ['nombre' => 'No debe existir'])->assertForbidden();
});

it('S-24 (g), S-138: una categoría creada por logística respeta lo que envía y nace en false si no lo envía', function () {
    actuarComo(Rol::Logistica);

    $this->postJson('/api/categorias', ['nombre' => 'Inducidos', 'admite_codigo_universal' => true])
        ->assertCreated()->assertJsonPath('admite_codigo_universal', true);
    $this->postJson('/api/categorias', ['nombre' => 'Escobillas'])
        ->assertCreated()->assertJsonPath('admite_codigo_universal', false);
});

it('S-24 (h), S-138: logística edita y activa el flag de una categoría pero no la borra; el admin sí', function () {
    $categoria = Categoria::create(['nombre' => 'Temporal']);

    $logistica = actuarComo(Rol::Logistica);
    $this->patchJson("/api/categorias/{$categoria->id}", ['admite_codigo_universal' => true])
        ->assertOk()->assertJsonPath('admite_codigo_universal', true);
    $this->deleteJson("/api/categorias/{$categoria->id}")->assertForbidden();
    $auditoria = Auditoria::where('tabla', 'categorias')->where('registro_id', $categoria->id)->where('campo', 'admite_codigo_universal')->latest('id')->first();
    expect($auditoria->valor_anterior)->toBe('0')->and($auditoria->valor_nuevo)->toBe('1')->and($auditoria->usuario_id)->toBe($logistica->id);

    actuarComo(Rol::Admin);
    $this->deleteJson("/api/categorias/{$categoria->id}")->assertNoContent();
});

it('S-138: mostrador y contable no editan ni ven una categoría por id (403)', function () {
    $categoria = Categoria::create(['nombre' => 'Temporal']);

    foreach ([Rol::Mostrador, Rol::Contable] as $rol) {
        actuarComo($rol);
        $this->patchJson("/api/categorias/{$categoria->id}", ['admite_codigo_universal' => true])->assertForbidden();
        $this->getJson("/api/categorias/{$categoria->id}")->assertForbidden();
    }
    expect($categoria->fresh()->admite_codigo_universal)->toBeFalse();
});

it('S-138, RF-01: logística activa el flag y luego crea un universal en esa categoría', function () {
    $categoria = Categoria::create(['nombre' => 'Temporal']);
    actuarComo(Rol::Logistica);

    $this->postJson('/api/codigos-universales', ['codigo' => 'ZZ1', 'categoria_id' => $categoria->id, 'descripcion' => 'X'])->assertUnprocessable();
    $this->patchJson("/api/categorias/{$categoria->id}", ['admite_codigo_universal' => true])->assertOk();
    $this->postJson('/api/codigos-universales', ['codigo' => 'ZZ1', 'categoria_id' => $categoria->id, 'descripcion' => 'X'])->assertCreated();
});

it('S-138, RF-01: no se desactiva el universal de una categoría con universales o con referencias con universal (422)', function () {
    actuarComo(Rol::Logistica);
    $conUniversal = Categoria::create(['nombre' => 'Con universal', 'admite_codigo_universal' => true]);
    CodigoUniversal::factory()->create(['categoria_id' => $conUniversal->id]);

    $this->patchJson("/api/categorias/{$conUniversal->id}", ['admite_codigo_universal' => false])
        ->assertUnprocessable()->assertJsonValidationErrors('admite_codigo_universal');
    expect($conUniversal->fresh()->admite_codigo_universal)->toBeTrue();

    $vacia = Categoria::create(['nombre' => 'Sin nada', 'admite_codigo_universal' => true]);
    $this->patchJson("/api/categorias/{$vacia->id}", ['admite_codigo_universal' => false])->assertOk()->assertJsonPath('admite_codigo_universal', false);

    $reg = Categoria::where('nombre', 'Reguladores')->first();
    expect(Referencia::where('categoria_id', $reg->id)->whereNotNull('codigo_universal_id')->exists())->toBeTrue();
    $this->patchJson("/api/categorias/{$reg->id}", ['admite_codigo_universal' => false])->assertUnprocessable();
});

it('S-24 (i): un nombre de categoría repetido responde 422 con la categoría existente', function () {
    actuarComo(Rol::Logistica);
    $sensores = Categoria::where('nombre', 'Sensores')->first();

    $this->postJson('/api/categorias', ['nombre' => 'SENSORES'])
        ->assertUnprocessable()
        ->assertJsonValidationErrors('nombre')
        ->assertJsonPath('categoria_existente_id', $sensores->id);
});

it('S-24 (j): crear un proveedor y una categoría queda en la auditoría', function () {
    $logistica = actuarComo(Rol::Logistica);

    $proveedorId = $this->postJson('/api/proveedores', ['nombre' => 'Auditado SAS', 'nit' => '80010-6'])->assertCreated()->json('id');
    $categoriaId = $this->postJson('/api/categorias', ['nombre' => 'Auditada'])->assertCreated()->json('id');

    $filaProveedor = Auditoria::where(['tabla' => 'proveedores', 'registro_id' => $proveedorId, 'campo' => '*'])->first();
    $filaCategoria = Auditoria::where(['tabla' => 'categorias', 'registro_id' => $categoriaId, 'campo' => '*'])->first();

    expect($filaProveedor)->not->toBeNull()
        ->and($filaProveedor->usuario_id)->toBe($logistica->id)
        ->and($filaProveedor->valor_anterior)->toBeNull()
        ->and(json_decode($filaProveedor->valor_nuevo, true))->toMatchArray(['nombre' => 'Auditado SAS', 'nit' => '80010-6'])
        ->and($filaCategoria)->not->toBeNull()
        ->and(json_decode($filaCategoria->valor_nuevo, true))->toMatchArray(['nombre' => 'Auditada']);
});
