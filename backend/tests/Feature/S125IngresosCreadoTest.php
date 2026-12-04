<?php

use App\Enums\Rol;
use App\Models\Ingreso;
use App\Models\Proveedor;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/*
 * S-125 (RF-04, RF-05; S-91): el listado de Compras trae `created_at` (cuándo se creó el documento) junto a `fecha` (el
 * día del documento, que no cambia) y se puede ordenar por «Fecha de creación» (`orden=creados`) con un índice. Sin N+1.
 */

beforeEach(function () {
    sembrarDemo();
    actuarComo(Rol::Logistica);
});

function s125Ingreso(Proveedor $p, string $numero, string $fecha, string $creado): Ingreso
{
    $i = Ingreso::create(['proveedor_id' => $p->id, 'numero_documento' => $numero, 'tipo' => 'factura', 'fecha' => $fecha, 'usuario_id' => auth()->id()]);
    DB::table('ingresos')->where('id', $i->id)->update(['created_at' => $creado, 'updated_at' => $creado]);

    return $i;
}

it('S-125: cada fila del listado trae created_at (instante UTC) y conserva fecha (el día del documento)', function () {
    $p = Proveedor::factory()->create();
    $i = s125Ingreso($p, 'S125-A', '2026-11-10', '2026-12-01 20:46:05'); // 15:46 en Bogotá

    $fila = collect($this->getJson('/api/ingresos?q=S125-A')->assertOk()->json('data'))->firstWhere('id', $i->id);

    expect($fila['fecha'])->toStartWith('2026-11-10')
        ->and($fila['created_at'])->toStartWith('2026-12-01T20:46:05')
        ->and($fila['created_at'])->toEndWith('Z'); // UTC; el frontend lo convierte a America/Bogota
});

it('S-125: orden=creados ordena por fecha de creación descendente (y, a igualdad, por id); el orden por defecto sigue siendo la fecha del documento', function () {
    $p = Proveedor::factory()->create();
    // La fecha del documento y la de creación van en sentidos opuestos para distinguir los dos órdenes.
    $viejoCreadoReciente = s125Ingreso($p, 'S125-B1', '2026-01-05', '2026-12-01 12:00:00');
    $recienteCreadoViejo = s125Ingreso($p, 'S125-B2', '2026-11-30', '2026-11-01 12:00:00');

    $numeros = fn (array $q) => collect($this->getJson('/api/ingresos?'.http_build_query(['q' => 'S125-B', ...$q]))->assertOk()->json('data'))->pluck('numero_documento')->all();

    expect($numeros([]))->toBe(['S125-B2', 'S125-B1'])                       // por fecha del documento (como siempre)
        ->and($numeros(['orden' => 'fecha']))->toBe(['S125-B2', 'S125-B1'])
        ->and($numeros(['orden' => 'creados']))->toBe(['S125-B1', 'S125-B2']); // por creación

    $this->getJson('/api/ingresos?orden=otro')->assertUnprocessable()->assertJsonValidationErrors('orden');
    expect([$viejoCreadoReciente->id, $recienteCreadoViejo->id])->toHaveCount(2);
});

it('S-125: la consulta del listado no crece con el número de filas (sin N+1) con created_at y orden=creados', function () {
    $p = Proveedor::factory()->create();
    foreach (range(1, 12) as $n) {
        s125Ingreso($p, "S125-C{$n}", '2026-11-0'.(($n % 9) + 1), '2026-11-'.str_pad((string) $n, 2, '0', STR_PAD_LEFT).' 10:00:00');
    }

    DB::flushQueryLog();
    DB::enableQueryLog();
    $this->getJson('/api/ingresos?orden=creados&por_pagina=50')->assertOk();
    $con12 = count(DB::getQueryLog());

    foreach (range(13, 30) as $n) {
        s125Ingreso($p, "S125-C{$n}", '2026-11-1'.(($n % 9) + 1), '2026-11-'.str_pad((string) ($n % 28 + 1), 2, '0', STR_PAD_LEFT).' 10:00:00');
    }
    DB::flushQueryLog();
    $this->getJson('/api/ingresos?orden=creados&por_pagina=50')->assertOk();
    $con30 = count(DB::getQueryLog());
    DB::disableQueryLog();

    expect($con30)->toBe($con12);
});

it('S-125: existe el índice (created_at, id) para ordenar por creación', function () {
    expect(Schema::hasIndex('ingresos', 'ingresos_created_at_id_index'))->toBeTrue();
});

it('S-125: el listado sigue siendo solo de admin y logística (mostrador 403)', function () {
    actuarComo(Rol::Mostrador);
    $this->getJson('/api/ingresos?orden=creados')->assertForbidden();
});
