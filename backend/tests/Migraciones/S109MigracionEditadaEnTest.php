<?php

use App\Models\Categoria;
use App\Models\Proveedor;
use App\Models\Referencia;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/*
 * S-109 (RF-01, RF-04): la migración de `referencias.editada_en` rellena con updated_at las filas que lo
 * tienen NULL (también al reintentarla), y sube y baja sin perder la columna ni los índices.
 */

function migracionEditadaEn(): object
{
    return require database_path('migrations/2026_12_12_000100_referencias_editada_en_e_indice_ingresos_updated.php');
}

function migracionIndiceUniversalEditadaEn(): object
{
    return require database_path('migrations/2026_12_13_000100_indice_referencias_universal_editada_en.php');
}

it('S-109: la migración rellena editada_en con updated_at en las filas que lo tienen NULL (también al reintentarla)', function () {
    $id = Referencia::factory()->create()->id;
    $otra = Referencia::factory()->create()->id;
    DB::table('referencias')->where('id', $id)->update(['editada_en' => null, 'updated_at' => '2020-05-05 10:00:00']);
    DB::table('referencias')->where('id', $otra)->update(['editada_en' => '2031-01-01 00:00:00', 'updated_at' => '2020-05-05 10:00:00']);

    migracionEditadaEn()->up(); // la columna ya existe: solo debe completar el relleno

    expect((string) DB::table('referencias')->where('id', $id)->value('editada_en'))->toBe('2020-05-05 10:00:00')
        // lo ya editado no se pisa
        ->and((string) DB::table('referencias')->where('id', $otra)->value('editada_en'))->toBe('2031-01-01 00:00:00')
        ->and(DB::table('referencias')->whereNull('editada_en')->whereNotNull('updated_at')->count())->toBe(0);
});

it('S-109: la migración baja y vuelve a subir con filas con editada_en NULL', function () {
    $migracion = migracionEditadaEn();
    $indiceUniversal = migracionIndiceUniversalEditadaEn();
    $creada = null;

    try {
        // En el orden inverso al de migrar: primero el índice compuesto que usa la columna.
        $indiceUniversal->down();
        $migracion->down();

        expect(Schema::hasColumn('referencias', 'editada_en'))->toBeFalse()
            ->and(Schema::hasIndex('ingresos', 'ingresos_updated_at_id_index'))->toBeFalse();

        // Sin la columna: toda fila nace "con editada_en NULL" al volver a subir.
        $proveedor = Proveedor::factory()->create();
        $categoria = Categoria::factory()->create();
        $creada = (object) ['proveedor_id' => $proveedor->id, 'categoria_id' => $categoria->id];
        $creada->id = DB::table('referencias')->insertGetId([
            'codigo_referencia' => 'MIG-109', 'proveedor_id' => $proveedor->id, 'categoria_id' => $categoria->id,
            'descripcion' => 'ZZZ', 'precio_venta' => 1000, 'created_at' => '2021-02-03 04:05:06', 'updated_at' => '2021-02-03 04:05:06',
        ]);
    } finally {
        if (! Schema::hasColumn('referencias', 'editada_en')) {
            $migracion->up(); // el DDL confirma la transacción del test: abajo se limpia a mano
        }
        $indiceUniversal->up();
    }

    try {
        expect(Schema::hasColumn('referencias', 'editada_en'))->toBeTrue()
            ->and(Schema::hasIndex('referencias', 'referencias_editada_en_index'))->toBeTrue()
            ->and(Schema::hasIndex('referencias', 'referencias_universal_editada_en_index'))->toBeTrue()
            ->and(Schema::hasIndex('ingresos', 'ingresos_updated_at_id_index'))->toBeTrue()
            ->and((string) DB::table('referencias')->where('id', $creada->id)->value('editada_en'))->toBe('2021-02-03 04:05:06')
            ->and(DB::table('referencias')->whereNull('editada_en')->whereNotNull('updated_at')->count())->toBe(0);
    } finally {
        // Las filas de este test quedaron confirmadas por el DDL: se borran para no ensuciar a los demás.
        DB::table('referencias')->where('id', $creada->id)->delete();
        DB::table('proveedores')->where('id', $creada->proveedor_id)->delete();
        DB::table('categorias')->where('id', $creada->categoria_id)->delete();
    }
});
