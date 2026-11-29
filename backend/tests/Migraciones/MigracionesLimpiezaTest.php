<?php

use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/*
 * Orden de las migraciones sin romper bases ya migradas: los nombres de archivo son los que ya constan
 * en la tabla `migrations` de otros equipos (renombrarlos las volvería a ejecutar). Los pares con el mismo
 * prefijo de fecha tocan tablas distintas (el orden alfabético es determinista y no importa) y las que
 * agregan columnas son idempotentes; el duplicado de abonos se salva con hasTable.
 */

function crearTablaSql(string $tabla): string
{
    return (string) preg_replace('/ AUTO_INCREMENT=\d+/', '', (string) collect((array) DB::selectOne("SHOW CREATE TABLE `$tabla`"))->last());
}

it('los nombres históricos de las migraciones duplicadas siguen en el repositorio y registrados', function () {
    $nombres = [
        '2026_11_23_001000_abonos_clientes',
        '2026_11_24_000100_create_abonos_clientes_tables',
        '2026_12_12_000100_prefijo_descripcion_categorias',
        '2026_12_12_000100_referencias_editada_en_e_indice_ingresos_updated',
        '2026_12_14_000100_cuentas_pago_paga_proveedores',
        '2026_12_14_000100_proveedores_dv',
    ];
    foreach ($nombres as $nombre) {
        expect(file_exists(database_path("migrations/$nombre.php")))->toBeTrue($nombre)
            ->and(DB::table('migrations')->where('migration', $nombre)->exists())->toBeTrue($nombre);
    }
});

it('una base ya migrada no re-ejecuta nada al correr migrate', function () {
    $antes = DB::table('migrations')->count();
    Artisan::call('migrate', ['--force' => true]);

    expect(Artisan::output())->toContain('Nothing to migrate')
        ->and(DB::table('migrations')->count())->toBe($antes);
});

it('si faltan las filas de las migraciones duplicadas, migrate las re-ejecuta sin error ni cambios de esquema', function () {
    $nombres = [
        '2026_11_23_001000_abonos_clientes',
        '2026_11_24_000100_create_abonos_clientes_tables',
        '2026_12_12_000100_prefijo_descripcion_categorias',
        '2026_12_14_000100_cuentas_pago_paga_proveedores',
        '2026_12_14_000100_proveedores_dv',
        '2026_12_12_000100_referencias_editada_en_e_indice_ingresos_updated',
    ];
    $tablas = ['abonos_clientes', 'abono_anulaciones', 'categorias', 'cuentas_pago', 'proveedores', 'referencias', 'ingresos'];
    $esquemaAntes = collect($tablas)->mapWithKeys(fn ($t) => [$t => crearTablaSql($t)])->all();
    $filas = DB::table('migrations')->whereIn('migration', $nombres)->get();

    DB::table('migrations')->whereIn('migration', $nombres)->delete();
    Artisan::call('migrate', ['--force' => true]);

    expect(DB::table('migrations')->whereIn('migration', $nombres)->count())->toBe(count($nombres))
        ->and(collect($tablas)->mapWithKeys(fn ($t) => [$t => crearTablaSql($t)])->all())->toBe($esquemaAntes)
        ->and(Schema::hasColumns('categorias', ['prefijo_descripcion']))->toBeTrue()
        ->and(Schema::hasColumn('cuentas_pago', 'paga_proveedores'))->toBeTrue()
        ->and(Schema::hasColumn('proveedores', 'dv'))->toBeTrue()
        ->and($filas)->toHaveCount(count($nombres));
});
