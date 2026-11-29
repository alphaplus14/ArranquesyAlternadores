<?php

use App\Enums\Rol;
use App\Models\Auditoria;
use App\Models\Proveedor;
use App\Support\DigitoVerificacion;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/*
 * S-1xx PROVISIONAL (el número lo confirma docs). RF-04, RF-20, S-24: el dígito de verificación (DV)
 * del NIT del proveedor lo calcula el backend (módulo 11 DIAN) y se guarda en proveedores.dv; el
 * nombre sigue digitándose a mano. Un DV pegado con guion que no coincide responde 422
 * «El dígito de verificación no coincide: debería ser N.»
 */

beforeEach(fn () => sembrarDemo());

/** Misma tabla que el test de paridad del frontend (digitoVerificacion.test.ts). */
dataset('nits_con_dv', [
    ['800197268', 4], ['860002400', 2], ['899999999', 1], ['899999001', 7], ['890900608', 9],
    ['860034313', 7], ['890903938', 8], ['899999068', 1], ['900123456', 8], ['12345678', 8],
    ['1', 8], ['5', 7], ['000000000000001', 8], ['123456789012345', 2],
    ['10001', 0], // suma mod 11 = 0
    ['10005', 1], // suma mod 11 = 1
]);

it('S-1xx RF-04: calcula el DV de la tabla (módulo 11 DIAN)', function (string $base, int $dv) {
    expect(DigitoVerificacion::calcular($base))->toBe($dv);
})->with('nits_con_dv');

it('S-1xx RF-04: separar toma el DV solo con guion final de un dígito', function () {
    expect(DigitoVerificacion::separar('900.123.456-8'))->toBe(['base' => '900123456', 'dv' => 8])
        ->and(DigitoVerificacion::separar(' 900 123 456 - 8 '))->toBe(['base' => '900123456', 'dv' => 8])
        ->and(DigitoVerificacion::separar('900-123-456'))->toBe(['base' => '900123456', 'dv' => null])
        ->and(DigitoVerificacion::separar('9001234568'))->toBe(['base' => '9001234568', 'dv' => null]);
});

it('S-1xx RF-04: la clase pura rechaza una base vacía, de más de 15 dígitos o con letras', function (string $base) {
    DigitoVerificacion::calcular($base);
})->with(['', '1234567890123456', '12a45'])->throws(InvalidArgumentException::class);

it('S-1xx RF-20: crear guarda dv calculado; con límites de 5 y 15 dígitos', function (string $nit, int $dv) {
    actuarComo(Rol::Logistica);

    $id = $this->postJson('/api/proveedores', ['nombre' => 'Límite '.$nit, 'nit' => $nit])
        ->assertCreated()->assertJsonPath('nit', $nit)->assertJsonPath('dv', $dv)->json('id');

    expect(Proveedor::find($id)->only('nit', 'dv'))->toBe(['nit' => $nit, 'dv' => $dv]);
})->with([['10001', 0], ['10005', 1], ['123456789012345', 2], ['900.123.456', 8]]);

it('S-1xx RF-20: 4 o 16 dígitos, letras o solo guiones responden 422', function (string $nit) {
    actuarComo(Rol::Logistica);

    $this->postJson('/api/proveedores', ['nombre' => 'Inválido', 'nit' => $nit])
        ->assertUnprocessable()->assertJsonValidationErrors('nit');
    expect(Proveedor::where('nombre', 'Inválido')->exists())->toBeFalse();
})->with(['1234', '1234567890123456', '12a456789', '---', '9001-4']);

it('S-1xx RF-20: un DV pegado correcto se guarda como se digitó y el dv queda calculado', function () {
    actuarComo(Rol::Logistica);

    $this->postJson('/api/proveedores', ['nombre' => 'Pegado', 'nit' => '900123456-8'])
        ->assertCreated()->assertJsonPath('nit', '900123456-8')->assertJsonPath('dv', 8);
});

it('S-1xx RF-20: un DV pegado erróneo responde 422 con el que debería ser', function () {
    actuarComo(Rol::Logistica);

    $this->postJson('/api/proveedores', ['nombre' => 'Mal DV', 'nit' => '900123456-7'])
        ->assertUnprocessable()
        ->assertJsonValidationErrors(['nit' => 'El dígito de verificación no coincide: debería ser 8.']);
    expect(Proveedor::where('nombre', 'Mal DV')->exists())->toBeFalse();
});

it('S-1xx RF-20: el dv que mande el cliente se ignora y siempre se recalcula', function () {
    actuarComo(Rol::Logistica);

    $this->postJson('/api/proveedores', ['nombre' => 'Dv ajeno', 'nit' => '900123456', 'dv' => 3])
        ->assertCreated()->assertJsonPath('dv', 8);
});

it('S-1xx RF-20: el mismo NIT con o sin DV se detecta como existente (la base manda)', function (string $nit) {
    actuarComo(Rol::Logistica);
    $existente = Proveedor::create(['nombre' => 'Ochoa', 'nit' => '900123456']);

    $this->postJson('/api/proveedores', ['nombre' => 'Otro', 'nit' => $nit])
        ->assertUnprocessable()->assertJsonPath('proveedor_existente_id', $existente->id);
})->with(['900123456-8', '900.123.456', ' 900 123 456 - 8 ']);

it('S-1xx RF-20: editar el NIT recalcula el dv y queda auditado', function () {
    actuarComo(Rol::Admin);
    $p = Proveedor::create(['nombre' => 'Editable', 'nit' => '900123456']);
    expect($p->fresh()->dv)->toBe(8);

    $this->patchJson("/api/proveedores/{$p->id}", ['nit' => '800197268'])
        ->assertOk()->assertJsonPath('dv', 4);

    expect($p->fresh()->dv)->toBe(4);
    $fila = Auditoria::where('tabla', 'proveedores')->where('registro_id', $p->id)->where('campo', 'dv')->firstOrFail();
    expect($fila->valor_anterior)->toBe('8')->and($fila->valor_nuevo)->toBe('4')->and($fila->usuario_id)->not->toBeNull();
});

it('S-1xx RF-20: editar con un DV pegado erróneo responde 422', function () {
    actuarComo(Rol::Admin);
    $p = Proveedor::create(['nombre' => 'Editable', 'nit' => '900123456']);

    $this->patchJson("/api/proveedores/{$p->id}", ['nit' => '800197268-1'])
        ->assertUnprocessable()->assertJsonValidationErrors(['nit' => 'El dígito de verificación no coincide: debería ser 4.']);
});

it('S-1xx RF-20: un NIT antiguo inválido reenviado igual no bloquea editar el resto', function () {
    actuarComo(Rol::Admin);
    $p = Proveedor::create(['nombre' => 'Antiguo', 'nit' => '800.1']);
    expect($p->fresh()->dv)->toBeNull();

    $this->patchJson("/api/proveedores/{$p->id}", ['nit' => '800.1', 'asesor' => 'Luis'])
        ->assertOk()->assertJsonPath('dv', null)->assertJsonPath('asesor', 'Luis');
});

it('S-1xx RF-20 / S-83: el mostrador no crea (403) y no recibe nit ni dv', function () {
    actuarComo(Rol::Mostrador);
    $this->postJson('/api/proveedores', ['nombre' => 'No', 'nit' => '900123456'])->assertForbidden();

    foreach ($this->getJson('/api/proveedores')->assertOk()->json() as $p) {
        expect(array_keys($p))->toEqualCanonicalizing(['id', 'nombre', 'plazo_dias']);
    }
});

it('S-1xx RF-20: el plazo en días queda vacío si no se envía', function () {
    actuarComo(Rol::Logistica);
    $this->postJson('/api/proveedores', ['nombre' => 'Sin plazo', 'nit' => '900123456'])
        ->assertCreated()->assertJsonPath('plazo_dias', null);
});

it('S-1xx RF-20: la migración rellena el dv de los NIT existentes sin tocar el nit', function () {
    $migracion = require database_path('migrations/2026_12_14_000100_proveedores_dv.php');
    $fila = fn (string $n, ?string $nit) => DB::table('proveedores')->insertGetId(['nombre' => $n, 'nit' => $nit, 'created_at' => now(), 'updated_at' => now()]);
    $a = $fila('A', '900.123.456-8');
    $b = $fila('B', '800197268');
    $c = $fila('C', '800.1');   // base de 3 dígitos: inválido
    $d = $fila('D', null);
    $e = $fila('E', '12a456789');

    $migracion->down();
    expect(Schema::hasColumn('proveedores', 'dv'))->toBeFalse();
    $migracion->up();

    $leer = fn (int $id) => DB::table('proveedores')->where('id', $id)->first(['nit', 'dv']);
    expect($leer($a))->nit->toBe('900.123.456-8')->dv->toBe(8)
        ->and($leer($b))->nit->toBe('800197268')->dv->toBe(4)
        ->and($leer($c))->nit->toBe('800.1')->dv->toBeNull()
        ->and($leer($d))->dv->toBeNull()
        ->and($leer($e))->nit->toBe('12a456789')->dv->toBeNull();
});
