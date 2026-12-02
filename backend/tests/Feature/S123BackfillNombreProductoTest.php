<?php

use App\Models\Categoria;
use Illuminate\Support\Facades\DB;

beforeEach(fn () => sembrarDemo());

function correrBackfillNombreProducto(): void
{
    (require database_path('migrations/2026_12_18_000100_categorias_nombre_producto_datos.php'))->up();
}

it('RF-01, S-123: el backfill asigna el singular donde el nombre del producto estaba vacío y lo audita', function () {
    Categoria::query()->update(['nombre_producto' => null]);
    Categoria::where('nombre', 'Poleas')->update(['nombre_producto' => '']);

    correrBackfillNombreProducto();

    expect(Categoria::where('nombre', 'Reguladores')->value('nombre_producto'))->toBe('REGULADOR')
        ->and(Categoria::where('nombre', 'Poleas')->value('nombre_producto'))->toBe('POLEA')
        ->and(Categoria::where('nombre', 'Válvulas de inyección')->value('nombre_producto'))->toBe('VÁLVULA DE INYECCIÓN')
        ->and(Categoria::where('nombre', 'Portadiodos')->value('nombre_producto'))->toBe('PORTADIODOS');
    $id = Categoria::where('nombre', 'Reguladores')->value('id');
    expect(DB::table('auditoria')->where('tabla', 'categorias')->where('registro_id', $id)->where('campo', 'nombre_producto')->where('valor_nuevo', 'REGULADOR')->exists())->toBeTrue();
});

it('RF-01, S-123: el backfill no pisa un nombre del producto ya escrito', function () {
    Categoria::where('nombre', 'Arranques')->update(['nombre_producto' => 'MOTOR DE ARRANQUE']);

    correrBackfillNombreProducto();

    expect(Categoria::where('nombre', 'Arranques')->value('nombre_producto'))->toBe('MOTOR DE ARRANQUE');
});

it('RF-01, S-123: el backfill es idempotente', function () {
    Categoria::query()->update(['nombre_producto' => null]);
    correrBackfillNombreProducto();
    $antes = DB::table('auditoria')->count();

    correrBackfillNombreProducto();

    expect(DB::table('auditoria')->count())->toBe($antes)
        ->and(Categoria::where('nombre', 'Sensores')->value('nombre_producto'))->toBe('SENSOR');
});
