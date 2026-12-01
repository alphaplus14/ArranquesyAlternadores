<?php

use App\Enums\EstadoIngreso;
use App\Enums\Rol;
use App\Models\Categoria;
use App\Models\IngresoItem;
use App\Models\Referencia;

/*
 * S-107 (RF-04, RF-09, RF-20; S-85, S-106): al crear una referencia desde un ingreso, el costo se
 * escribe en el mismo diálogo y viaja con el escaneo que agrega la línea. `POST /ingresos/{id}/escanear`
 * acepta `costo_unitario` (> 0): lo guarda si esa lectura crea la línea y lo ignora si la línea ya existía.
 */

beforeEach(fn () => sembrarDemo());

function s107Borrador(Referencia $referencia, string $numero = 'S107-001'): int
{
    return test()->postJson('/api/ingresos', [
        'tipo' => 'factura', 'proveedor_id' => $referencia->proveedor_id, 'numero_documento' => $numero, 'fecha' => '2026-11-28',
    ])->assertCreated()->json('id');
}

function s107Escanear(int $ingresoId, string $codigo, array $extra = [])
{
    return test()->postJson("/api/ingresos/{$ingresoId}/escanear", ['codigo' => $codigo, ...$extra]);
}

function s107Nueva(int $proveedorId, string $codigo): void
{
    test()->postJson('/api/referencias', [
        'codigo_referencia' => $codigo, 'proveedor_id' => $proveedorId, 'descripcion' => 'ARRANQUE RENAULT 9', 'precio_venta' => 50000, 'desde_ingreso' => true, // S-124
        'categoria_id' => Categoria::where('admite_codigo_universal', false)->value('id') ?? Categoria::value('id'),
    ])->assertCreated();
}

it('S-107: escanear con costo_unitario crea la línea con ese costo (sin descuento y con el IVA de la referencia)', function () {
    actuarComo(Rol::Logistica);
    $base = referencia('RN-4410');
    $id = s107Borrador($base);
    s107Escanear($id, 'NUEVA-107')->assertNotFound();
    s107Nueva($base->proveedor_id, 'NUEVA-107');

    $r = s107Escanear($id, 'NUEVA-107', ['costo_unitario' => 12345.5])->assertCreated();
    $linea = lineaEscaneada($r);

    expect($linea['costo_unitario'])->toBe('12345.50')
        ->and($linea['cantidad'])->toBe(1)
        ->and($linea['descuento_porcentaje'])->toBe('0.00')
        ->and($linea['iva_porcentaje'])->toBe('19.00');
});

it('S-107: sin costo_unitario se comporta como siempre (último costo confirmado o 0)', function () {
    actuarComo(Rol::Logistica);
    $base = referencia('RN-4410');
    $ultimo = IngresoItem::query()
        ->whereHas('ingreso', fn ($q) => $q->where('estado', EstadoIngreso::Confirmado))
        ->where('referencia_id', $base->id)->latest('id')->value('costo_unitario');
    $id = s107Borrador($base);
    expect(lineaEscaneada(s107Escanear($id, 'RN-4410')->assertCreated())['costo_unitario'])->toEqual($ultimo);

    s107Nueva($base->proveedor_id, 'NUEVA-108');
    expect(lineaEscaneada(s107Escanear($id, 'NUEVA-108')->assertCreated())['costo_unitario'])->toBe('0.00');
    // null también cuenta como «sin costo».
    s107Nueva($base->proveedor_id, 'NUEVA-109');
    expect(lineaEscaneada(s107Escanear($id, 'NUEVA-109', ['costo_unitario' => null])->assertCreated())['costo_unitario'])->toBe('0.00');
});

it('S-107: costo 0, negativo o que no es número responde 422 y no crea la línea', function (mixed $costo) {
    actuarComo(Rol::Logistica);
    $base = referencia('RN-4410');
    $id = s107Borrador($base);
    s107Nueva($base->proveedor_id, 'NUEVA-110');

    s107Escanear($id, 'NUEVA-110', ['costo_unitario' => $costo])->assertUnprocessable()->assertJsonValidationErrors('costo_unitario');

    expect(IngresoItem::where('ingreso_id', $id)->count())->toBe(0);
})->with([0, -5, 'abc']);

it('S-107: el mensaje del costo en 0 dice «El costo neto debe ser mayor que 0.»', function () {
    actuarComo(Rol::Logistica);
    $base = referencia('RN-4410');
    $id = s107Borrador($base);

    s107Escanear($id, 'RN-4410', ['costo_unitario' => 0])->assertUnprocessable()
        ->assertJsonValidationErrors(['costo_unitario' => 'El costo neto debe ser mayor que 0.']);
});

it('S-107: con la línea ya existente suma 1 y NO cambia su costo', function () {
    actuarComo(Rol::Logistica);
    $base = referencia('RN-4410');
    $id = s107Borrador($base);
    s107Nueva($base->proveedor_id, 'NUEVA-111');
    $primera = lineaEscaneada(s107Escanear($id, 'NUEVA-111', ['costo_unitario' => 8000])->assertCreated());

    $segunda = lineaEscaneada(s107Escanear($id, 'NUEVA-111', ['costo_unitario' => 99999])->assertOk());

    expect($segunda['id'])->toBe($primera['id'])
        ->and($segunda['cantidad'])->toBe(2)
        ->and($segunda['costo_unitario'])->toBe('8000.00');
});

it('S-107: un ingreso confirmado sigue sin escanear (409) aunque traiga costo; el mostrador, 403', function () {
    $logistica = actuarComo(Rol::Logistica);
    $confirmado = ingresar(referencia('RN-4410'), 1, $logistica);

    s107Escanear($confirmado->id, 'RN-4410', ['costo_unitario' => 5000])->assertStatus(409);

    $base = referencia('RN-4410');
    $id = s107Borrador($base, 'S107-002');
    actuarComo(Rol::Mostrador);
    s107Escanear($id, 'RN-4410', ['costo_unitario' => 5000])->assertForbidden();
});
