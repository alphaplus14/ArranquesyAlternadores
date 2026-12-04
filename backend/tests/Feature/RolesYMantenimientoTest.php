<?php

use App\Enums\Rol;
use App\Models\Referencia;
use App\Models\User;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\DB;

beforeEach(fn () => sembrarDemo());

it('roles: el mostrador no entra a logística ni al catálogo de admin', function () {
    actuarComo(Rol::Mostrador);

    $this->postJson('/api/ingresos', [])->assertForbidden();
    $this->postJson('/api/etiquetas', [])->assertForbidden();
    $this->postJson('/api/referencias', [])->assertForbidden();
    $this->getJson('/api/usuarios')->assertForbidden();
});

it('roles: logística no vende ni borra proveedores ni categorías, pero sí los edita (S-24, S-26, S-138)', function () {
    actuarComo(Rol::Logistica);

    $this->postJson('/api/ventas')->assertForbidden();
    $this->deleteJson('/api/proveedores/'.referencia('RN-4410')->proveedor_id)->assertForbidden();
    $this->deleteJson('/api/categorias/'.referencia('RN-4410')->categoria_id)->assertForbidden();
    $this->patchJson('/api/proveedores/'.referencia('RN-4410')->proveedor_id, ['plazo_dias' => 20])->assertOk();
    $this->patchJson('/api/categorias/'.referencia('RN-4410')->categoria_id, ['nombre_producto' => 'X'])->assertOk();
});

it('roles: el admin entra a todos los módulos (las ventas, solo a consultar: S-43)', function () {
    actuarComo(Rol::Admin);

    $this->getJson('/api/ventas')->assertOk();
    $this->postJson('/api/ventas')->assertForbidden();
    $this->getJson('/api/ingresos')->assertOk();
    $this->getJson('/api/usuarios')->assertOk();
});

it('roles: sin sesión responde 401 y un usuario inactivo pierde el acceso', function () {
    $this->getJson('/api/me')->assertUnauthorized();

    $inactivo = User::factory()->rol(Rol::Mostrador)->create(['activo' => false]);
    $this->actingAs($inactivo)->getJson('/api/me')->assertUnauthorized();
});

it('auth: login con usuario inactivo falla', function () {
    User::factory()->rol(Rol::Mostrador)->create(['usuario' => 'inactivo', 'activo' => false]);

    $this->postJson('/api/login', ['usuario' => 'inactivo', 'password' => 'password'])->assertUnprocessable()->assertJsonValidationErrors('usuario');
});

it('inventario:recalcular no reporta diferencias tras los ingresos y ventas normales', function () {
    $this->artisan('inventario:recalcular')->assertSuccessful();
});

it('inventario:recalcular detecta un descuadre provocado a mano y lo corrige con --corregir', function () {
    $referencia = referencia('RN-4410');
    DB::table('referencias')->where('id', $referencia->id)->update(['existencia' => 9]);

    $this->artisan('inventario:recalcular')->assertFailed();
    $this->artisan('inventario:recalcular --corregir')->assertFailed();

    expect(Referencia::find($referencia->id)->existencia)->toBe(2);
    $this->assertDatabaseHas('auditoria', ['tabla' => 'referencias', 'registro_id' => $referencia->id, 'campo' => 'existencia', 'valor_anterior' => '9', 'valor_nuevo' => '2']);
    $this->artisan('inventario:recalcular')->assertSuccessful();
});

it('velocidad: los listados no tienen N+1 (preventLazyLoading activo)', function () {
    actuarComo(Rol::Admin);

    expect(Model::preventsLazyLoading())->toBeTrue();

    DB::enableQueryLog();
    $this->getJson('/api/referencias')->assertOk();
    $pocas = count(DB::getQueryLog());

    Referencia::factory()->count(30)->create();
    DB::flushQueryLog();
    $this->getJson('/api/referencias')->assertOk();

    // Más filas no significan más consultas.
    expect(count(DB::getQueryLog()))->toBe($pocas);
});
