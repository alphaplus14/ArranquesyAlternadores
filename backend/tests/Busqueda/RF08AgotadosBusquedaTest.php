<?php

use App\Enums\Rol;
use App\Models\Categoria;
use App\Models\CodigoUniversal;
use App\Models\Proveedor;
use App\Models\Referencia;

/*
 * RF-08 / RF-22: el filtro `q` (producto) de Agotados y de Bajo mínimo por DESCRIPCIÓN usa el FULLTEXT
 * de InnoDB, que no ve filas sin confirmar: corre con DatabaseTruncation (tests/Pest.php, carpeta Busqueda).
 */

it('RF-08: Agotados con q encuentra por descripción y por código, y se combina con proveedor', function () {
    $alfa = Proveedor::factory()->create();
    $zeta = Proveedor::factory()->create();
    $cat = Categoria::factory()->create();
    foreach ([['ZQ-2', $zeta, 'BENDIX ARRANQUE TOYOTA'], ['ZQ-1', $zeta, 'BENDIX ARRANQUE MAZDA'], ['AL-9', $alfa, 'BENDIX ARRANQUE TOYOTA'], ['OT-1', $alfa, 'RELE UNIVERSAL']] as [$codigo, $prov, $desc]) {
        Referencia::factory()->create(['codigo_referencia' => $codigo, 'proveedor_id' => $prov->id, 'categoria_id' => $cat->id, 'descripcion' => $desc]);
    }
    actuarComo(Rol::Logistica);
    $codigos = fn (array $p) => collect($this->getJson('/api/reportes/agotados?'.http_build_query($p))->assertOk()->json('data'))->pluck('codigo_referencia')->all();

    expect($codigos(['q' => 'bendix toyota']))->toEqualCanonicalizing(['AL-9', 'ZQ-2'])
        ->and($codigos(['q' => 'bendix', 'proveedor_id' => $zeta->id]))->toBe(['ZQ-1', 'ZQ-2']) // orden estable: código
        ->and($codigos(['q' => 'OT-']))->toBe(['OT-1'])
        ->and($codigos(['q' => 'inexistente']))->toBe([]);
});

it('RF-22: Bajo mínimo con q encuentra una referencia suelta por descripción y un universal por una hija', function () {
    sembrarDemo();
    actuarComo(Rol::Admin);
    $this->putJson('/api/configuracion/stock-minimo', ['valor' => 1000])->assertOk();
    actuarComo(Rol::Logistica);
    $suelta = Referencia::factory()->create(['codigo_referencia' => 'SUE-1', 'descripcion' => 'POLEA TENSORA ZZFTX', 'codigo_universal_id' => null]);
    ingresar($suelta, 1);
    $universal = CodigoUniversal::where('codigo', 'IM204')->firstOrFail();
    $hija = Referencia::where('codigo_universal_id', $universal->id)->firstOrFail();
    $hija->update(['descripcion' => 'REGULADOR ZZHIJAX']);

    $codigos = fn (string $q) => collect($this->getJson('/api/reportes/bajo-minimo?q='.urlencode($q))->assertOk()->json('data'))->pluck('codigo')->all();

    expect($codigos('zzftx'))->toBe(['SUE-1'])
        ->and($codigos('zzhijax'))->toBe(['IM204']);
});
