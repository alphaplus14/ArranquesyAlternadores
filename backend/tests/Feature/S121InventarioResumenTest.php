<?php

use App\Enums\Rol;
use App\Models\Categoria;
use App\Models\CodigoUniversal;
use App\Models\Proveedor;
use App\Models\Referencia;
use Illuminate\Support\Facades\DB;

/*
 * S-121 (RF-02, RF-12; reglas 2 y 13): `GET /inventario/resumen` = unidades en existencia, referencias y agotados de TODA la lista
 * filtrada (todas las páginas), con los mismos filtros que `GET /inventario`. Un universal no se suma aparte: son las
 * referencias que el listado muestra (sueltas + el desglose de cada universal), sin doble conteo.
 */

beforeEach(fn () => sembrarDemo());

function s111Resumen(array $params = [])
{
    return test()->getJson('/api/inventario/resumen?'.http_build_query($params));
}

/** Recorre TODAS las páginas del listado y devuelve las referencias que muestra (sueltas + desglose de cada universal). */
function s111Mostradas(array $params = []): array
{
    $referencias = [];
    $pagina = 1;
    do {
        $r = test()->getJson('/api/inventario?'.http_build_query(['por_pagina' => 3, 'page' => $pagina, ...$params]))->assertOk()->json();
        foreach ($r['data'] as $item) {
            foreach ($item['tipo'] === 'universal' ? $item['referencias'] : [$item] as $ref) {
                $referencias[$ref['id']] = $ref;
            }
        }
        $pagina++;
    } while ($pagina <= $r['last_page']);

    return array_values($referencias);
}

/** Lo que debería decir el resumen según lo que muestra el listado. */
function s111Esperado(array $params = []): array
{
    $m = collect(s111Mostradas($params));

    return ['referencias' => $m->count(), 'unidades' => (int) $m->sum('existencia'), 'agotados' => $m->where('existencia', '<=', 0)->count()];
}

it('S-121: el resumen coincide con la suma de las referencias de todas las páginas, con y sin filtros', function () {
    actuarComo(Rol::Logistica);
    $proveedor = Referencia::orderBy('id')->value('proveedor_id');
    $categoria = Referencia::orderBy('id')->value('categoria_id');
    DB::table('referencias')->where('codigo_referencia', 'ARR-12V-9D')->update(['existencia' => 0]); // un agotado suelto

    foreach ([[], ['q' => 'IM204'], ['q' => 'RN-4410'], ['q' => 'ARR'], ['proveedor_id' => $proveedor], ['categoria_id' => $categoria], ['q' => 'ZZZ-NO-EXISTE']] as $filtros) {
        expect(s111Resumen($filtros)->assertOk()->json())->toBe(s111Esperado($filtros), 'filtros: '.json_encode($filtros));
    }
    expect(s111Resumen()->json('unidades'))->toBeGreaterThan(0)->and(s111Resumen()->json('agotados'))->toBeGreaterThanOrEqual(1);
});

it('S-121: un universal con 3 referencias de 2 + 2 + 2 aporta 6 unidades (no 12) y 3 referencias', function () {
    actuarComo(Rol::Logistica);
    $universal = CodigoUniversal::where('codigo', 'IM204')->firstOrFail();
    $hijas = Referencia::where('codigo_universal_id', $universal->id)->get();
    expect($hijas)->toHaveCount(3);
    DB::table('referencias')->whereIn('id', $hijas->pluck('id'))->update(['existencia' => 2]);

    expect(s111Resumen(['q' => 'IM204'])->json())->toBe(['referencias' => 3, 'unidades' => 6, 'agotados' => 0]);
    // Buscando por una hija, el listado trae el universal y su desglose completo: también 6.
    expect(s111Resumen(['q' => 'RN-4410'])->json('unidades'))->toBe(6);
});

it('S-121: las referencias inactivas solo cuentan con «inactivas» (admin y logística); el mostrador no las ve nunca', function () {
    actuarComo(Rol::Logistica);
    $suelta = Referencia::whereNull('codigo_universal_id')->where('existencia', '>', 0)->orderBy('id')->firstOrFail();
    $activas = s111Resumen()->json();
    DB::table('referencias')->where('id', $suelta->id)->update(['activo' => false]);

    $sin = s111Resumen()->json();
    expect($sin['referencias'])->toBe($activas['referencias'] - 1)
        ->and($sin['unidades'])->toBe($activas['unidades'] - $suelta->existencia);

    $con = s111Resumen(['inactivas' => 1])->json();
    expect($con)->toBe($activas)->and($con)->toBe(s111Esperado(['inactivas' => 1]));

    actuarComo(Rol::Mostrador);
    expect(s111Resumen(['inactivas' => 1])->json())->toBe($sin);
});

it('S-121: con el filtro de proveedor el universal aporta solo las referencias de ese proveedor (como su desglose)', function () {
    actuarComo(Rol::Logistica);
    $universal = CodigoUniversal::where('codigo', 'IM204')->firstOrFail();
    $hijas = Referencia::where('codigo_universal_id', $universal->id)->orderBy('id')->get();
    DB::table('referencias')->whereIn('id', $hijas->pluck('id'))->update(['existencia' => 2]);
    $proveedor = $hijas->first()->proveedor_id;
    $deEseProveedor = $hijas->where('proveedor_id', $proveedor)->count();

    $r = s111Resumen(['proveedor_id' => $proveedor, 'q' => 'IM204'])->json();

    expect($r['referencias'])->toBe($deEseProveedor)->and($r['unidades'])->toBe(2 * $deEseProveedor)
        ->and($r)->toBe(s111Esperado(['proveedor_id' => $proveedor, 'q' => 'IM204']));
});

it('S-121: filtro por categoría y por búsqueda', function () {
    actuarComo(Rol::Logistica);
    $otra = Categoria::factory()->create(['admite_codigo_universal' => false]);
    $proveedor = Proveedor::orderBy('id')->firstOrFail();
    Referencia::factory()->create(['codigo_referencia' => 'CAT-S111-A', 'categoria_id' => $otra->id, 'proveedor_id' => $proveedor->id, 'existencia' => 4]);
    Referencia::factory()->create(['codigo_referencia' => 'CAT-S111-B', 'categoria_id' => $otra->id, 'proveedor_id' => $proveedor->id, 'existencia' => 0]);

    expect(s111Resumen(['categoria_id' => $otra->id])->json())->toBe(['referencias' => 2, 'unidades' => 4, 'agotados' => 1])
        ->and(s111Resumen(['q' => 'CAT-S111-A'])->json())->toBe(['referencias' => 1, 'unidades' => 4, 'agotados' => 0]);
});

it('S-121: con todo agotado (o sin resultados) devuelve 0, no null', function () {
    actuarComo(Rol::Logistica);
    DB::table('referencias')->update(['existencia' => 0]);
    $total = Referencia::where('activo', true)->count();

    $r = s111Resumen()->assertOk()->json();
    expect($r['unidades'])->toBe(0)->and($r['agotados'])->toBe($total)->and($r['referencias'])->toBe($total);

    expect(s111Resumen(['q' => 'ZZZ-NO-EXISTE'])->json())->toBe(['referencias' => 0, 'unidades' => 0, 'agotados' => 0]);
});

it('S-121: permisos — admin, logística y mostrador lo ven; el contable, no; filtros inválidos, 422', function () {
    foreach ([Rol::Admin, Rol::Logistica, Rol::Mostrador] as $rol) {
        actuarComo($rol);
        s111Resumen()->assertOk()->assertJsonStructure(['referencias', 'unidades', 'agotados']);
    }

    actuarComo(Rol::Contable);
    s111Resumen()->assertForbidden();

    actuarComo(Rol::Logistica);
    s111Resumen(['proveedor_id' => 'abc'])->assertUnprocessable();
    s111Resumen(['con_existencia' => 'x'])->assertUnprocessable();
});

it('S-121: no cambia nada y no trae costos ni valores en pesos', function () {
    actuarComo(Rol::Mostrador);
    $antes = Referencia::sum('existencia');

    $r = s111Resumen()->assertOk()->json();

    expect(array_keys($r))->toBe(['referencias', 'unidades', 'agotados'])->and(Referencia::sum('existencia'))->toEqual($antes);
});

it('S-121: vender una unidad baja el resumen en 1 (y una unidad que queda en 0 suma un agotado)', function () {
    actuarComo(Rol::Mostrador);
    $codigo = 'ARR-12V-9D';
    DB::table('referencias')->where('codigo_referencia', $codigo)->update(['existencia' => 1]);
    // El demo trae unidades disponibles; se deja una sola para que la venta la agote.
    $antes = s111Resumen()->json();

    venderComoMostrador($codigo);

    $despues = s111Resumen()->json();
    expect($despues['unidades'])->toBe($antes['unidades'] - 1)
        ->and($despues['agotados'])->toBe($antes['agotados'] + (Referencia::where('codigo_referencia', $codigo)->value('existencia') === 0 ? 1 : 0))
        ->and($despues['referencias'])->toBe($antes['referencias']);
});

