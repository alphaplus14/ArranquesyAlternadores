<?php

use App\Enums\Rol;
use App\Models\Categoria;
use App\Models\CodigoUniversal;
use App\Models\Proveedor;
use App\Models\Referencia;
use Illuminate\Support\Facades\DB;

/*
 * Revisión de S-109 / RF-22 / RF-08: por_pagina acotado, el filtro q de Agotados encuentra por el
 * universal (como Bajo mínimo), q con % _ \ se toma literal y el orden de Bajo mínimo es estable.
 */

beforeEach(fn () => sembrarDemo());

function s109MinimoGeneral(int $valor): void
{
    actuarComo(Rol::Admin);
    test()->putJson('/api/configuracion/stock-minimo', ['valor' => $valor])->assertOk();
    actuarComo(Rol::Logistica);
}

/** Referencia activa con existencia 0 (agotada), de un universal si se da. */
function s109Agotada(string $codigo, ?Proveedor $proveedor = null, ?CodigoUniversal $universal = null): Referencia
{
    return Referencia::factory()->create([
        'codigo_referencia' => $codigo,
        'descripcion' => 'ZZZ NADA',
        'proveedor_id' => ($proveedor ?? Proveedor::factory()->create())->id,
        'categoria_id' => Categoria::factory()->create(['admite_codigo_universal' => true])->id,
        'codigo_universal_id' => $universal?->id,
    ]);
}

function s109Universal(string $codigo, string $descripcion = 'ZZZ UNIVERSAL'): CodigoUniversal
{
    return CodigoUniversal::factory()->create(['codigo' => $codigo, 'descripcion' => $descripcion]);
}

it('RF-22 / RF-08 (S-109): por_pagina 0, negativo o texto no rompe ni trae todo: se acota a 1..200', function () {
    actuarComo(Rol::Logistica);
    s109MinimoGeneral(1000);
    foreach (['A', 'B', 'C'] as $i) {
        s109Agotada("PP-{$i}");
    }

    foreach (['0', '-1', 'abc', '-50'] as $valor) {
        $this->getJson('/api/reportes/bajo-minimo?por_pagina='.urlencode($valor))
            ->assertOk()->assertJsonPath('per_page', 1)->assertJsonCount(1, 'data');
        $this->getJson('/api/reportes/agotados?por_pagina='.urlencode($valor))
            ->assertOk()->assertJsonPath('meta.per_page', 1)->assertJsonCount(1, 'data');
    }

    $this->getJson('/api/reportes/bajo-minimo?por_pagina=9999')->assertOk()->assertJsonPath('per_page', 200);
    $this->getJson('/api/reportes/bajo-minimo')->assertOk()->assertJsonPath('per_page', 50);
});

it('RF-08 (S-109): el filtro q de Agotados encuentra por el código o la descripción del UNIVERSAL', function () {
    actuarComo(Rol::Logistica);
    $universal = s109Universal('IM-Q109', 'REGULADOR ESPECIALQ109 12V');
    $otro = s109Universal('IM-OTRO109');
    s109Agotada('AGO-HIJA', null, $universal);
    s109Agotada('AGO-OTRA', null, $otro);
    s109Agotada('AGO-SUELTA');

    $codigos = fn (string $q) => collect($this->getJson('/api/reportes/agotados?q='.urlencode($q))->assertOk()->json('data'))
        ->pluck('codigo_referencia')->all();

    expect($codigos('IM-Q109'))->toBe(['AGO-HIJA'])           // código del universal (prefijo)
        ->and($codigos('im-q10'))->toBe(['AGO-HIJA'])          // prefijo, sin distinguir mayúsculas
        ->and($codigos('especialq109'))->toBe(['AGO-HIJA'])    // descripción del universal
        ->and($codigos('AGO-SUELTA'))->toBe(['AGO-SUELTA'])    // la referencia por su propio código
        ->and($codigos('NOEXISTE109'))->toBe([])
        // El orden y los filtros siguen: con proveedor ajeno no sale.
        ->and(collect($this->getJson('/api/reportes/agotados?q=IM-Q109&proveedor_id='.Proveedor::factory()->create()->id)->json('data')))->toHaveCount(0);
});

it('RF-22 / RF-08 (S-109): q con % _ y barra invertida se toma literal en Agotados y en Bajo mínimo', function () {
    actuarComo(Rol::Logistica);
    s109MinimoGeneral(1000);
    $universales = []; // 'KX1' es el control: lo traería un _ o un % sin escapar
    foreach (['K_1', 'K%1', 'K\\1', 'KX1'] as $codigo) {
        $universales[$codigo] = s109Universal($codigo);
        s109Agotada('R-'.bin2hex($codigo), null, $universales[$codigo]);
    }

    foreach (['_', '%', '\\'] as $caracter) {
        $q = 'K'.$caracter;
        $esperado = 'K'.$caracter.'1';

        $bajo = collect($this->getJson('/api/reportes/bajo-minimo?q='.urlencode($q))->assertOk()->json('data'))
            ->where('tipo', 'universal')->pluck('codigo')->all();
        $agotados = collect($this->getJson('/api/reportes/agotados?q='.urlencode($q))->assertOk()->json('data'))
            ->pluck('codigo_referencia')->all();

        expect($bajo)->toBe([$esperado], "bajo mínimo, q={$q}")
            ->and($agotados)->toBe(['R-'.bin2hex($esperado)], "agotados, q={$q}");
    }
});

it('RF-22 (S-109): Bajo mínimo ordena estable entre páginas aun con el mismo código y faltante (desempate por id)', function () {
    actuarComo(Rol::Logistica);
    s109MinimoGeneral(1000);
    $a = s109Agotada('DUP-109');
    $b = s109Agotada('DUP-109'); // mismo código en otro proveedor, mismo faltante

    $primera = $this->getJson('/api/reportes/bajo-minimo?q=DUP-109&por_pagina=1&page=1')->assertOk()->json('data.0.id');
    $segunda = $this->getJson('/api/reportes/bajo-minimo?q=DUP-109&por_pagina=1&page=2')->assertOk()->json('data.0.id');

    expect([$primera, $segunda])->toBe([$a->id, $b->id]);
});

it('RF-22 (S-109): con q grande no se manda una lista de ids (subconsulta) y el total cuadra', function () {
    actuarComo(Rol::Logistica);
    s109MinimoGeneral(1000);
    $proveedor = Proveedor::factory()->create();
    $categoria = Categoria::factory()->create();
    $filas = [];
    for ($i = 1; $i <= 1200; $i++) {
        $filas[] = [
            'codigo_referencia' => sprintf('MAS-%05d', $i), 'proveedor_id' => $proveedor->id, 'categoria_id' => $categoria->id,
            'descripcion' => 'ZZZ NADA', 'precio_venta' => 1000, 'existencia' => 0, 'activo' => 1,
            'created_at' => now(), 'updated_at' => now(), 'editada_en' => now(),
        ];
    }
    foreach (array_chunk($filas, 300) as $lote) {
        DB::table('referencias')->insert($lote);
    }

    $this->getJson('/api/reportes/bajo-minimo?q=MAS-&por_pagina=50')->assertOk()
        ->assertJsonPath('total', 1200)->assertJsonCount(50, 'data');
    $this->getJson('/api/reportes/bajo-minimo?q=MAS-&por_pagina=50&page=24')->assertOk()->assertJsonCount(50, 'data');
});
