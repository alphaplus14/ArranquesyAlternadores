<?php

use App\Models\Cliente;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/*
 * S-167: datos:reiniciar. Los tests corren SOLO contra una base inventario_test* (se verifica antes de cada uno);
 * en paralelo cada proceso usa la suya (<base>_test_N).
 * La carpeta de respaldos es temporal: nunca se toca la real.
 */
beforeEach(function () {
    // Cualquier base de pruebas (inventario_test, inventario_test_<agente>, ..._test_N en paralelo): nunca la real.
    expect(DB::getDatabaseName())->toStartWith('inventario_test');
    $this->base = DB::getDatabaseName();
    $this->carpeta = sys_get_temp_dir().DIRECTORY_SEPARATOR.'respaldos-'.uniqid();
    mkdir($this->carpeta);
    config(['reinicio.carpeta_respaldos' => $this->carpeta]);
    $this->respaldo = fn (int $minutosAtras = 1, string $contenido = '-- dump') => tap(
        $this->carpeta.DIRECTORY_SEPARATOR.'inventario-prueba.sql',
        function ($ruta) use ($minutosAtras, $contenido) {
            file_put_contents($ruta, $contenido);
            touch($ruta, time() - $minutosAtras * 60);
        },
    );
    User::factory()->create();
    Cliente::factory()->create();
});

afterEach(function () {
    array_map('unlink', glob($this->carpeta.'/*'));
    rmdir($this->carpeta);
});

test('S-167 toda tabla del esquema está clasificada', function () {
    $clasificadas = array_merge(config('reinicio.conservar'), config('reinicio.infraestructura'), config('reinicio.vaciar'));

    expect(array_diff(Schema::getTableListing(schema: DB::getDatabaseName(), schemaQualified: false), $clasificadas))->toBe([])
        ->and(array_diff(config('reinicio.vaciar'), config('reinicio.conservar')))->toEqual(config('reinicio.vaciar'));
});

test('S-167 la simulación no escribe nada', function () {
    $this->artisan('datos:reiniciar')->assertSuccessful()->expectsOutputToContain('SIMULACIÓN');

    expect(Cliente::count())->toBe(1)->and(User::count())->toBe(1);
});

test('S-167 sin respaldo reciente se niega aunque se confirme', function () {
    ($this->respaldo)(45);

    $this->artisan('datos:reiniciar --ejecutar')->assertFailed();

    expect(Cliente::count())->toBe(1);
});

test('S-167 un respaldo vacío no cuenta', function () {
    ($this->respaldo)(1, '');

    $this->artisan('datos:reiniciar --ejecutar')->assertFailed();

    expect(Cliente::count())->toBe(1);
});

test('S-167 un nombre de base distinto cancela el borrado', function () {
    ($this->respaldo)();

    $this->artisan('datos:reiniciar --ejecutar')
        ->expectsQuestion("Escriba el nombre exacto de la base ({$this->base}) para continuar", 'inventario')
        ->assertFailed();

    expect(Cliente::count())->toBe(1);
});

test('S-167 vacía los datos del negocio y conserva la lista', function () {
    ($this->respaldo)();
    $conservadas = collect(config('reinicio.conservar'))->mapWithKeys(fn ($t) => [$t => DB::table($t)->count()]);

    $this->artisan('datos:reiniciar --ejecutar')
        ->expectsQuestion("Escriba el nombre exacto de la base ({$this->base}) para continuar", $this->base)
        ->assertSuccessful();

    expect(Cliente::count())->toBe(0)->and(User::count())->toBe(1);
    foreach ($conservadas as $tabla => $filas) {
        expect(DB::table($tabla)->count())->toBe($filas, $tabla);
    }
    foreach (config('reinicio.vaciar') as $tabla) {
        expect(DB::table($tabla)->count())->toBe(0, $tabla);
    }
});

test('S-167 las llaves foráneas se reactivan aunque el vaciado falle', function () {
    ($this->respaldo)();
    // Falla a mitad del vaciado, con las llaves ya desactivadas.
    DB::listen(function ($consulta) {
        if (str_contains($consulta->sql, 'TRUNCATE TABLE `unidades`')) {
            throw new RuntimeException('fallo simulado');
        }
    });

    $fallo = null;
    try {
        $this->artisan('datos:reiniciar --ejecutar')
            ->expectsQuestion("Escriba el nombre exacto de la base ({$this->base}) para continuar", $this->base)
            ->run();
    } catch (RuntimeException $e) {
        $fallo = $e;
    }

    expect($fallo?->getMessage())->toBe('fallo simulado')
        ->and((int) DB::selectOne('SELECT @@FOREIGN_KEY_CHECKS AS v')->v)->toBe(1);
});

test('S-167 se niega en producción', function () {
    ($this->respaldo)();
    app()->detectEnvironment(fn () => 'production');

    $this->artisan('datos:reiniciar --ejecutar')->assertFailed();

    expect(Cliente::count())->toBe(1);
});

test('S-167, S-180 vacía la actividad y el «visto hasta» de la campana vuelve a NULL', function () {
    ($this->respaldo)();
    $admin = User::factory()->rol(App\Enums\Rol::Admin)->create();
    DB::table('actividad')->insert(['usuario_id' => $admin->id, 'tipo' => 'venta', 'accion' => 'creo', 'resumen' => 'x', 'tabla' => 'ventas', 'created_at' => now()]);
    DB::table('users')->where('id', $admin->id)->update(['actividad_vista_id' => 999]);

    $this->artisan('datos:reiniciar --ejecutar')
        ->expectsQuestion("Escriba el nombre exacto de la base ({$this->base}) para continuar", $this->base)
        ->assertSuccessful();

    expect(DB::table('actividad')->count())->toBe(0)
        ->and(DB::table('users')->whereNotNull('actividad_vista_id')->count())->toBe(0);
    // Un evento nuevo cuenta como novedad para el admin.
    $nuevo = DB::table('actividad')->insertGetId(['usuario_id' => $admin->id, 'tipo' => 'venta', 'accion' => 'creo', 'resumen' => 'y', 'tabla' => 'ventas', 'created_at' => now()]);
    expect($nuevo)->toBe(1)->and(DB::table('users')->where('id', $admin->id)->value('actividad_vista_id'))->toBeNull();
});
