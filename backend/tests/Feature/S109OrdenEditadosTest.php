<?php

use App\Enums\Rol;
use App\Enums\TipoIngreso;
use App\Models\Auditoria;
use App\Models\CodigoUniversal;
use App\Models\Ingreso;
use App\Models\Proveedor;
use App\Models\Referencia;
use App\Services\IngresoService;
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
 

it('S-109: con_existencia cuenta las inactivas solo si se piden (inactivas=1) y excluye a las sueltas inactivas si no', function () {
    actuarComo(Rol::Logistica);
    $universal = CodigoUniversal::factory()->create(['codigo' => 'IM-INAC109']);
    $activa = Referencia::factory()->create(['codigo_universal_id' => $universal->id, 'codigo_referencia' => 'INAC-ACT']);
    $inactiva = Referencia::factory()->create(['codigo_universal_id' => $universal->id, 'codigo_referencia' => 'INAC-OFF', 'activo' => false]);
    DB::table('referencias')->where('id', $activa->id)->update(['existencia' => 0]);
    DB::table('referencias')->where('id', $inactiva->id)->update(['existencia' => 5]);
    $suelta = Referencia::factory()->create(['codigo_referencia' => 'INAC-SUELTA', 'activo' => false]);
    DB::table('referencias')->where('id', $suelta->id)->update(['existencia' => 5]);

    $codigos = fn (array $p) => s107Codigos(s107Inventario($p)->assertOk()->json('data'));

    // Sin inactivas: la del universal que tiene existencia es inactiva y no cuenta; la suelta inactiva no se ve.
    expect($codigos(['con_existencia' => 'con']))->not->toContain('IM-INAC109')->not->toContain('INAC-SUELTA')
        ->and($codigos(['con_existencia' => 'sin']))->toContain('IM-INAC109')
        // Con inactivas: cuentan y se ven.
        ->and($codigos(['con_existencia' => 'con', 'inactivas' => 1]))->toContain('IM-INAC109')->toContain('INAC-SUELTA')
        ->and($codigos(['con_existencia' => 'sin', 'inactivas' => 1]))->not->toContain('IM-INAC109')->not->toContain('INAC-SUELTA');

    // Mostrador no recibe las inactivas aunque las pida.
    actuarComo(Rol::Mostrador);
    expect($codigos(['con_existencia' => 'con', 'inactivas' => 1]))->not->toContain('IM-INAC109')->not->toContain('INAC-SUELTA');
});

it('S-109: orden=editados pagina sin repetir ni saltar filas (página 2 en adelante)', function () {
    actuarComo(Rol::Logistica);
    Referencia::factory()->count(7)->create(); // el demo trae pocas filas: hace falta más de una página
    // Cada referencia y cada universal con un instante distinto: orden total y conocido.
    foreach (DB::table('referencias')->orderBy('id')->pluck('id') as $i => $id) {
        DB::table('referencias')->where('id', $id)->update(['editada_en' => CarbonImmutable::parse('2030-01-01')->addMinutes($i)]);
    }
    foreach (DB::table('codigos_universales')->orderBy('id')->pluck('id') as $i => $id) {
        DB::table('codigos_universales')->where('id', $id)->update(['updated_at' => CarbonImmutable::parse('2031-01-01')->addMinutes($i)]);
    }

    $todo = s107Codigos(s107Inventario(['orden' => 'editados'])->assertOk()->json('data'));
    expect(count($todo))->toBeGreaterThan(8);

    $porPaginas = [];
    foreach ([1, 2, 3, 4] as $pagina) {
        $porPaginas = [...$porPaginas, ...s107Codigos(s107Inventario(['orden' => 'editados', 'por_pagina' => 2, 'page' => $pagina])->assertOk()->json('data'))];
    }

    expect($porPaginas)->toBe(array_slice($todo, 0, 8));
    // La página 2 no repite lo de la 1.
    $p1 = s107Codigos(s107Inventario(['orden' => 'editados', 'por_pagina' => 2, 'page' => 1])->json('data'));
    $p2 = s107Codigos(s107Inventario(['orden' => 'editados', 'por_pagina' => 2, 'page' => 2])->json('data'));
    expect(array_intersect($p1, $p2))->toBe([])->and($p2)->toBe(array_slice($todo, 2, 2));
});

/** Borrador de factura del proveedor de la referencia, con updated_at puesto en 2020 para ver si sube. */
function s109Factura(Referencia $referencia): Ingreso
{
    $factura = app(IngresoService::class)->crearBorrador([
        'tipo' => TipoIngreso::Factura, 'proveedor_id' => $referencia->proveedor_id,
        'numero_documento' => 'S109-F'.random_int(1000, 9999), 'fecha' => now()->toDateString(),
    ], auth()->user());
    s109Vieja($factura);

    return $factura;
}

function s109Vieja(Ingreso $ingreso): void
{
    DB::table('ingresos')->where('id', $ingreso->id)->update(['updated_at' => '2020-01-01 00:00:00']);
}

function s109Subio(Ingreso $ingreso): bool
{
    return CarbonImmutable::parse(DB::table('ingresos')->where('id', $ingreso->id)->value('updated_at'))->year >= 2026;
}

it('S-109 (S-91): IngresoService::enBorrador hace touch() al escanear, agregar o quitar línea y ligar o prellenar', function () {
    actuarComo(Rol::Logistica);
    $servicio = app(IngresoService::class);
    $referencia = referencia('ARR-12V-9D');
    $otra = Referencia::factory()->create(['proveedor_id' => $referencia->proveedor_id]);
    $remision = ingresar($referencia, 1); // remisión confirmada del mismo proveedor
    $factura = s109Factura($referencia);

    // Escanear una línea.
    $servicio->escanear($factura, $referencia->codigo_referencia);
    expect(s109Subio($factura))->toBeTrue('escanear');

    // Agregar una línea.
    s109Vieja($factura);
    $item = $servicio->agregarItem($factura, ['referencia_id' => $otra->id, 'cantidad' => 2, 'costo_unitario' => 1000]);
    expect(s109Subio($factura))->toBeTrue('agregar línea');

    // Quitar una línea.
    s109Vieja($factura);
    $servicio->quitarItem($factura, $item);
    expect(s109Subio($factura))->toBeTrue('quitar línea');

    // Ligar una remisión.
    s109Vieja($factura);
    $servicio->ligarRemisiones($factura, [$remision->id]);
    expect(s109Subio($factura))->toBeTrue('ligar remisión');

    // Prellenar desde las remisiones.
    s109Vieja($factura);
    $servicio->prellenar($factura);
    expect(s109Subio($factura))->toBeTrue('prellenar');

    // Control: una operación que falla no deja la fila tocada.
    s109Vieja($factura);
    expect(fn () => $servicio->escanear($factura, 'NO-EXISTE-109'))->toThrow(\App\Exceptions\ReglaInventarioException::class);
    expect(s109Subio($factura))->toBeFalse('un escaneo rechazado no cuenta como edición');
});
