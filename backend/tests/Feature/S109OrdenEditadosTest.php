<?php

use App\Enums\Rol;
use App\Models\Auditoria;
use App\Models\Ingreso;
use App\Models\Proveedor;
use App\Models\Referencia;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;

/*
 * Orden «más recientemente editados» (S-109 provisional; RF-01, RF-04, S-82, S-91): `referencias.editada_en`
 * se mueve solo al editar los DATOS de la referencia (no con ventas ni ingresos); Compras ordena por
 * ingresos.updated_at y filtra por proveedor, estado y tipo.
 */

beforeEach(fn () => sembrarDemo());

function s107Inventario(array $params = [])
{
    return test()->getJson('/api/inventario?'.http_build_query(['por_pagina' => 100, ...$params]));
}

/** Códigos del listado en su orden: universal por código, referencia por código_referencia. */
function s107Codigos(array $datos): array
{
    return collect($datos)->map(fn ($i) => $i['tipo'] === 'universal' ? $i['codigo'] : $i['codigo_referencia'])->all();
}

function s107Fijar(string $codigo, string $fecha): void
{
    DB::table('referencias')->where('codigo_referencia', $codigo)->update(['editada_en' => $fecha]);
}

it('S-109 (RF-01): orden=editados pone primero la referencia editada más reciente y orden inválido da 422', function () {
    actuarComo(Rol::Logistica);
    DB::table('referencias')->update(['editada_en' => '2020-01-01 00:00:00']);
    DB::table('codigos_universales')->update(['updated_at' => '2020-01-01 00:00:00']);
    s107Fijar('ARR-12V-9D', '2030-01-01 00:00:00');

    $codigos = s107Codigos(s107Inventario(['orden' => 'editados'])->assertOk()->json('data'));
    expect($codigos[0])->toBe('ARR-12V-9D');

    s107Inventario(['orden' => 'raro'])->assertStatus(422);
    s107Inventario(['con_existencia' => 'raro'])->assertStatus(422);
});

it('S-109: editar una referencia la sube; una venta o un ingreso no cambian editada_en ni el orden', function () {
    actuarComo(Rol::Logistica);
    DB::table('referencias')->update(['editada_en' => '2020-01-01 00:00:00']);
    DB::table('codigos_universales')->update(['updated_at' => '2020-01-01 00:00:00']);
    $r = referencia('ARR-12V-9D');
    $antes = s107Codigos(s107Inventario(['orden' => 'editados'])->json('data'));

    venderComoMostrador('ARR-12V-9D');
    ingresar($r, 2);
    actuarComo(Rol::Logistica);

    expect($r->fresh()->editada_en->toDateTimeString())->toBe('2020-01-01 00:00:00')
        ->and(s107Codigos(s107Inventario(['orden' => 'editados'])->json('data')))->toBe($antes);

    $this->putJson("/api/referencias/{$r->id}", [...$r->only(['codigo_referencia', 'descripcion', 'proveedor_id', 'categoria_id']), 'precio_venta' => 99999])->assertOk();

    expect($r->fresh()->editada_en->year)->toBeGreaterThan(2020)
        ->and(s107Codigos(s107Inventario(['orden' => 'editados'])->json('data'))[0])->toBe('ARR-12V-9D');
    // No es un dato del negocio: no genera filas de auditoría.
    expect(Auditoria::where('tabla', 'referencias')->where('registro_id', $r->id)->where('campo', 'editada_en')->count())->toBe(0);
});

it('S-109: editar una referencia hija sube su universal', function () {
    actuarComo(Rol::Logistica);
    DB::table('referencias')->update(['editada_en' => '2020-01-01 00:00:00']);
    DB::table('codigos_universales')->update(['updated_at' => '2020-01-01 00:00:00']);
    $hija = referencia('RN-4410');
    $hija->update(['descripcion' => 'REGULADOR EDITADO']);

    $primero = s107Inventario(['orden' => 'editados'])->json('data.0');
    expect($primero['tipo'])->toBe('universal')->and($primero['codigo'])->toBe('IM204');
});

it('S-109: mover una referencia de universal sube a los dos, y una venta no mueve al universal', function () {
    actuarComo(Rol::Logistica);
    DB::table('codigos_universales')->update(['updated_at' => '2020-01-01 00:00:00']);
    $hija = referencia('RN-4410');
    $antes = $hija->codigo_universal_id;

    venderComoMostrador('RN-4410');
    expect(DB::table('codigos_universales')->where('id', $antes)->value('updated_at'))->toStartWith('2020-01-01');

    $otro = DB::table('codigos_universales')->where('id', '!=', $antes)->value('id');
    actuarComo(Rol::Logistica);
    $hija->fresh()->update(['codigo_universal_id' => $otro]);

    expect(DB::table('codigos_universales')->whereIn('id', [$antes, $otro])->pluck('updated_at')->every(fn ($f) => ! str_starts_with($f, '2020')))->toBeTrue();
});

it('S-109: mostrador ignora orden=editados y no recibe editada_en', function () {
    actuarComo(Rol::Logistica);
    $porCodigo = s107Codigos(s107Inventario()->json('data'));
    s107Fijar('ARR-12V-9D', '2030-01-01 00:00:00');
    actuarComo(Rol::Mostrador);

    $r = s107Inventario(['orden' => 'editados'])->assertOk();
    expect(s107Codigos($r->json('data')))->toBe($porCodigo);
    $suelta = collect($r->json('data'))->firstWhere('tipo', 'referencia');
    expect($suelta)->not->toHaveKey('editada_en');
});

it('S-109: con_existencia filtra referencias sueltas y universales por su suma', function () {
    actuarComo(Rol::Logistica);
    $r = referencia('ARR-12V-9D');
    DB::table('referencias')->where('id', $r->id)->update(['existencia' => 0]);

    $con = s107Codigos(s107Inventario(['con_existencia' => 'con'])->json('data'));
    $sin = s107Codigos(s107Inventario(['con_existencia' => 'sin'])->json('data'));
    expect($con)->not->toContain('ARR-12V-9D')->toContain('IM204')
        ->and($sin)->toContain('ARR-12V-9D')->not->toContain('IM204');
});

it('S-109: la migración rellenó editada_en con updated_at', function () {
    expect(Referencia::whereNull('editada_en')->count())->toBe(0);
});

function s107Compra(Proveedor $p, string $numero, string $tipo, string $fecha, string $estado = 'confirmado'): Ingreso
{
    $i = Ingreso::create(['proveedor_id' => $p->id, 'numero_documento' => $numero, 'tipo' => $tipo, 'fecha' => $fecha, 'usuario_id' => auth()->id()]);
    DB::table('ingresos')->where('id', $i->id)->update(['estado' => $estado]);

    return $i;
}

function s107Numeros(array $params): array
{
    return collect(test()->getJson('/api/ingresos?'.http_build_query($params))->assertOk()->json('data'))->pluck('numero_documento')
        ->filter(fn ($n) => preg_match('/^[A-Z]-1$/', $n)) // sin los documentos del demo
        ->values()->all();
}

it('S-109 (S-91): Compras ordena por última edición y filtra por proveedor, estado y tipo', function () {
    actuarComo(Rol::Logistica);
    $a = Proveedor::factory()->create();
    $b = Proveedor::factory()->create();
    $viejo = s107Compra($a, 'A-1', 'factura', '2030-03-01');
    $nuevo = s107Compra($b, 'B-1', 'remision', '2030-01-01', 'borrador');
    DB::table('ingresos')->where('id', $viejo->id)->update(['updated_at' => '2030-05-01 00:00:00']);
    DB::table('ingresos')->where('id', $nuevo->id)->update(['updated_at' => '2030-06-01 00:00:00']);

    expect(s107Numeros(['orden' => 'fecha']))->toBe(['A-1', 'B-1'])
        ->and(s107Numeros(['orden' => 'editados']))->toBe(['B-1', 'A-1'])
        ->and(s107Numeros(['proveedor_id' => $a->id]))->toBe(['A-1'])
        ->and(s107Numeros(['estado' => 'borrador']))->toBe(['B-1'])
        ->and(s107Numeros(['tipo' => 'factura']))->toBe(['A-1'])
        ->and(s107Numeros(['tipo' => 'remision', 'proveedor_id' => $b->id]))->toBe(['B-1']);

    $this->getJson('/api/ingresos?orden=raro')->assertStatus(422);
    $this->getJson('/api/ingresos?tipo=raro')->assertStatus(422);

    $meses = $this->getJson('/api/ingresos/meses?tipo=remision&proveedor_id='.$b->id)->assertOk()->json('data');
    expect($meses)->toBe([['mes' => '2030-01', 'total' => 1]]);
});

it('S-109: editar un borrador mueve ingresos.updated_at y lo sube en el orden editados; mostrador 403', function () {
    actuarComo(Rol::Logistica);
    $p = Proveedor::factory()->create();
    $x = s107Compra($p, 'X-1', 'factura', '2030-02-01', 'borrador');
    s107Compra($p, 'Y-1', 'factura', '2030-03-01', 'borrador');
    DB::table('ingresos')->update(['updated_at' => '2020-01-01 00:00:00']);

    $this->putJson("/api/ingresos/{$x->id}", ['proveedor_id' => $p->id, 'numero_documento' => 'X-1', 'tipo' => 'factura', 'fecha' => '2030-02-01', 'forma_pago' => 'contado'])->assertOk();

    expect(s107Numeros(['orden' => 'editados'])[0])->toBe('X-1');

    actuarComo(Rol::Mostrador);
    $this->getJson('/api/ingresos?orden=editados')->assertForbidden();
});
 
