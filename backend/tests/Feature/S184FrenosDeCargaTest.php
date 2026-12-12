<?php

use App\Enums\Rol;
use App\Enums\TipoDocumentoVenta;
use App\Models\Actividad;
use App\Models\Cliente;
use App\Models\Ingreso;
use App\Models\Proveedor;
use App\Models\Referencia;
use App\Models\User;
use App\Models\Venta;
use App\Services\VentaService;
use Database\Seeders\DatabaseSeeder;
use Illuminate\Contracts\Console\Kernel;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;

/*
 * S-184 (S-167, S-168, S-169; B-05, B-06, B-08, B-16): frenos de `terceros:importar` y `cartera:importar`, doble conteo,
 * firma de un administrador y un solo evento por carga. Siempre contra la base de pruebas y con CSV y respaldos temporales.
 * Hoy en las pruebas: jueves 10-dic-2026.
 */
beforeEach(function () {
    Carbon::setTestNow('2026-12-10 15:00:00');
    $this->admin = User::factory()->rol(Rol::Admin)->create();
    $this->base = DB::getDatabaseName();
    $this->carpeta = sys_get_temp_dir().DIRECTORY_SEPARATOR.'respaldos-s184-'.uniqid();
    mkdir($this->carpeta);
    config(['reinicio.carpeta_respaldos' => $this->carpeta]);
    // Con la hora congelada (setTestNow) la antigüedad se mide contra esa hora: el respaldo se fecha con ella.
    $this->respaldo = function () {
        $ruta = $this->carpeta.DIRECTORY_SEPARATOR.'inventario-prueba.sql';
        file_put_contents($ruta, '-- dump');
        touch($ruta, now()->getTimestamp());
    };
    DB::table('actividad')->delete(); // crear al admin de arriba ya dejó su evento
});

afterEach(function () {
    Carbon::setTestNow();
    array_map('unlink', glob($this->carpeta.'/*') ?: []);
    rmdir($this->carpeta);
});

function s184Csv(array $filas): string
{
    $ruta = tempnam(sys_get_temp_dir(), 'cartera').'.csv';
    $lineas = ['tercero_codigo,tercero_nombre,numero_documento,fecha_documento,valor_original,saldo_pendiente'];
    foreach ($filas as [$codigo, $nombre, $numero, $fecha, $original, $saldo]) {
        $lineas[] = "{$codigo},\"{$nombre}\",{$numero},{$fecha},{$original},{$saldo}";
    }
    file_put_contents($ruta, implode("\n", $lineas)."\n");

    return $ruta;
}

function s184Terceros(): string
{
    $ruta = tempnam(sys_get_temp_dir(), 'terceros').'.csv';
    file_put_contents($ruta, "Código,Nombre o Razón social,Tipo de tercero,Celular,Teléfono,Correo principal,Departamento (estado),Ciudad (municipio),Dirección\n"
        ."1001,\"Ana Pérez\",Cliente,,,,,,\n900123456,\"Repuestos Uno\",Proveedor,,,,,,\n");

    return $ruta;
}

function s184Cartera(array $opciones = [], bool $ejecutar = true): array
{
    $argumentos = ['clientes' => s184Csv([['1001', 'Ana Pérez', 'FVE100', '2026-10-05', '300000', '200000']]),
        'proveedores' => s184Csv([['900123456', 'Repuestos Uno', 'FP-9', '2026-10-15', '1000000', '700000']])];
    $codigo = Artisan::call('cartera:importar', $argumentos + ($ejecutar ? ['--ejecutar' => true] : []) + $opciones);

    return [$codigo, Artisan::output()];
}

/* ───────────── cartera:importar: frenos ───────────── */

it('S-184: la simulación no exige nada, informa el estado de los frenos y no escribe', function () {
    [$codigo, $salida] = s184Cartera([], false);

    expect($codigo)->toBe(0)->and($salida)->toContain("Base: {$this->base}")->toContain('Respaldo reciente: NINGUNO')
        ->and(Venta::count())->toBe(0)->and(Actividad::count())->toBe(0);
});

it('S-184: sin confirmar la base (sin interacción) no escribe', function () {
    ($this->respaldo)();

    [$codigo, $salida] = s184Cartera(['--no-interaction' => true]);

    expect($codigo)->toBe(1)->and($salida)->toContain('--confirmar-base='.$this->base)
        ->and(Venta::count())->toBe(0)->and(Ingreso::count())->toBe(0)->and(Cliente::count())->toBe(0);
});

it('S-184: un nombre de base distinto no escribe', function () {
    ($this->respaldo)();

    [$codigo, $salida] = s184Cartera(['--confirmar-base' => 'inventario']);

    expect($codigo)->toBe(1)->and($salida)->toContain('no coincide')->and(Venta::count())->toBe(0);
});

it('S-184: sin respaldo reciente no escribe, aunque se confirme la base', function () {
    [$codigo, $salida] = s184Cartera(['--confirmar-base' => $this->base]);

    expect($codigo)->toBe(1)->and($salida)->toContain('no hay un respaldo')->and(Venta::count())->toBe(0);

    // Un respaldo viejo o vacío tampoco cuenta (mismo mecanismo de datos:reiniciar).
    $ruta = $this->carpeta.DIRECTORY_SEPARATOR.'inventario-viejo.sql';
    file_put_contents($ruta, '-- dump');
    touch($ruta, now()->subMinutes(45)->getTimestamp());
    expect(s184Cartera(['--confirmar-base' => $this->base])[0])->toBe(1)->and(Venta::count())->toBe(0);
});

it('S-184: con respaldo y la base confirmada con --confirmar-base escribe y deja dicho el respaldo', function () {
    ($this->respaldo)();

    [$codigo, $salida] = s184Cartera(['--confirmar-base' => $this->base]);

    expect($codigo)->toBe(0)->and($salida)->toContain('EJECUCIÓN')->toContain('Respaldo:')
        ->and(Venta::where('saldo_cargado', true)->count())->toBe(1)->and(Ingreso::where('saldo_inicial', true)->count())->toBe(1);
});

it('S-184: de forma interactiva pide el nombre de la base y solo con el correcto escribe', function () {
    ($this->respaldo)();
    $clientes = s184Csv([['1001', 'Ana Pérez', 'FVE100', '2026-10-05', '300000', '200000']]);
    $proveedores = s184Csv([]);

    $this->artisan('cartera:importar', ['clientes' => $clientes, 'proveedores' => $proveedores, '--ejecutar' => true])
        ->expectsQuestion("Escriba el nombre exacto de la base ({$this->base}) para continuar", 'otra')
        ->assertFailed();
    expect(Venta::count())->toBe(0);

    $this->artisan('cartera:importar', ['clientes' => $clientes, 'proveedores' => $proveedores, '--ejecutar' => true])
        ->expectsQuestion("Escriba el nombre exacto de la base ({$this->base}) para continuar", $this->base)
        ->assertSuccessful();
    expect(Venta::where('saldo_cargado', true)->count())->toBe(1);
});

it('S-184: en producción escribir exige además --forzar y lo deja dicho', function () {
    ($this->respaldo)();
    app()->detectEnvironment(fn () => 'production');

    [$codigo, $salida] = s184Cartera(['--confirmar-base' => $this->base]);
    expect($codigo)->toBe(1)->and($salida)->toContain('PRODUCCIÓN')->toContain('--forzar')->and(Venta::count())->toBe(0);

    [$codigo, $salida] = s184Cartera(['--confirmar-base' => $this->base, '--forzar' => true]);
    expect($codigo)->toBe(0)->and($salida)->toContain('ATENCIÓN: se escribe en la base de PRODUCCIÓN')->and(Venta::count())->toBe(1);

    // La simulación en producción avisa pero nunca pide --forzar.
    [$codigo, $salida] = s184Cartera([], false);
    expect($codigo)->toBe(0)->and($salida)->toContain('ES LA BASE DE PRODUCCIÓN');
});

/* ───────────── cartera:importar: doble conteo (B-05) ───────────── */

it('S-184 (B-05): ventas y compras ya registradas de esos terceros se listan y frenan la carga salvo --permitir-existentes', function () {
    ($this->respaldo)();
    $cliente = Cliente::factory()->create(['documento' => '1001', 'nombre' => 'Ana Pérez']);
    app(VentaService::class)->registrarCredito($cliente->id, TipoDocumentoVenta::Remision, 80000, 'R-7', $this->admin);
    $proveedor = Proveedor::create(['nombre' => 'Repuestos Uno', 'nit' => '900123456']);
    compra(Referencia::factory()->create(['proveedor_id' => $proveedor->id]), 2, 50000, aCredito());

    // La simulación ya avisa.
    [$codigo, $salida] = s184Cartera([], false);
    expect($codigo)->toBe(0)->and($salida)->toContain('POSIBLES DUPLICADAS (2)')->toContain('Ana Pérez')->toContain('Repuestos Uno')
        ->toContain('80.000')->toContain('100.000');

    // Escribir se niega y no deja nada.
    [$codigo, $salida] = s184Cartera(['--confirmar-base' => $this->base]);
    expect($codigo)->toBe(1)->and($salida)->toContain('contada dos veces')->and($salida)->toContain('--permitir-existentes')
        ->and(Venta::where('saldo_cargado', true)->count())->toBe(0)->and(Ingreso::where('saldo_inicial', true)->count())->toBe(0);

    // Con --permitir-existentes carga.
    [$codigo, $salida] = s184Cartera(['--confirmar-base' => $this->base, '--permitir-existentes' => true]);
    expect($codigo)->toBe(0)->and(Venta::where('saldo_cargado', true)->count())->toBe(1)->and(Ingreso::where('saldo_inicial', true)->count())->toBe(1);
});

it('S-184 (B-05): lo que viene de una carga anterior no cuenta como duplicado (la segunda corrida sigue siendo idempotente)', function () {
    ($this->respaldo)();
    s184Cartera(['--confirmar-base' => $this->base]);

    [$codigo, $salida] = s184Cartera(['--confirmar-base' => $this->base]);

    expect($codigo)->toBe(0)->and($salida)->not->toContain('POSIBLES DUPLICADAS')->and(Venta::count())->toBe(1)->and(Ingreso::count())->toBe(1);
});

/* ───────────── B-16: quién firma ───────────── */

it('S-184 (B-16): --usuario-id solo acepta un administrador activo', function () {
    ($this->respaldo)();
    $mostrador = User::factory()->rol(Rol::Mostrador)->create();
    $contable = User::factory()->rol(Rol::Contable)->create();
    $inactivo = User::factory()->rol(Rol::Admin)->create(['activo' => false]);

    foreach ([$mostrador->id, $contable->id, $inactivo->id, 99999] as $id) {
        [$codigo, $salida] = s184Cartera(['--confirmar-base' => $this->base, '--usuario-id' => $id]);
        expect($codigo)->toBe(1)->and($salida)->toContain('administrador activo');
    }
    expect(Venta::count())->toBe(0);

    $otro = User::factory()->rol(Rol::Admin)->create();
    expect(s184Cartera(['--confirmar-base' => $this->base, '--usuario-id' => $otro->id])[0])->toBe(0)
        ->and(Actividad::where('accion', 'cargo')->firstOrFail()->usuario_id)->toBe($otro->id);
});

/* ───────────── terceros:importar: frenos ───────────── */

it('S-184: terceros:importar tiene los mismos frenos (respaldo, nombre de la base y producción)', function () {
    $opciones = ['archivo' => s184Terceros(), '--ejecutar' => true];

    expect(Artisan::call('terceros:importar', $opciones + ['--confirmar-base' => $this->base]))->toBe(1)   // sin respaldo
        ->and(Cliente::count())->toBe(0);

    ($this->respaldo)();
    expect(Artisan::call('terceros:importar', $opciones + ['--no-interaction' => true]))->toBe(1)           // sin confirmar
        ->and(Artisan::call('terceros:importar', $opciones + ['--confirmar-base' => 'inventario']))->toBe(1) // base equivocada
        ->and(Cliente::count())->toBe(0)->and(Proveedor::count())->toBe(0);

    app()->detectEnvironment(fn () => 'production');
    expect(Artisan::call('terceros:importar', $opciones + ['--confirmar-base' => $this->base]))->toBe(1)    // producción sin --forzar
        ->and(Cliente::count())->toBe(0);

    expect(Artisan::call('terceros:importar', $opciones + ['--confirmar-base' => $this->base, '--forzar' => true]))->toBe(0)
        ->and(Artisan::output())->toContain('PRODUCCIÓN')
        ->and(Cliente::count())->toBe(1)->and(Proveedor::count())->toBe(1);
});

it('S-184 (B-16): terceros:importar también exige un administrador activo para firmar', function () {
    ($this->respaldo)();
    $mostrador = User::factory()->rol(Rol::Mostrador)->create();

    $codigo = Artisan::call('terceros:importar', ['archivo' => s184Terceros(), '--ejecutar' => true, '--confirmar-base' => $this->base, '--usuario-id' => $mostrador->id]);

    expect($codigo)->toBe(1)->and(Artisan::output())->toContain('administrador activo')->and(Cliente::count())->toBe(0);
});

it('S-184: la simulación de terceros no escribe ni pide respaldo', function () {
    $codigo = Artisan::call('terceros:importar', ['archivo' => s184Terceros()]);

    expect($codigo)->toBe(0)->and(Artisan::output())->toContain('SIMULACIÓN')->and(Cliente::count())->toBe(0);
});

/* ───────────── B-08: un solo evento por carga ───────────── */

it('S-180, S-184 (B-08): la carga de cartera deja UN evento, a nombre de quien la firma, con los saldos de proveedores dentro', function () {
    ($this->respaldo)();

    s184Cartera(['--confirmar-base' => $this->base]);

    $eventos = Actividad::all();
    expect($eventos)->toHaveCount(1)
        ->and($eventos[0]->accion)->toBe('cargo')->and($eventos[0]->usuario_id)->toBe($this->admin->id)
        ->and($eventos[0]->resumen)->toBe('cargó 1 saldo de clientes por $ 200.000 y 1 saldo de proveedores por $ 700.000 desde Contapyme');
});

it('S-180, S-184 (B-08): la carga de terceros deja UN evento y ninguno por cada cliente o proveedor creado', function () {
    ($this->respaldo)();

    Artisan::call('terceros:importar', ['archivo' => s184Terceros(), '--ejecutar' => true, '--confirmar-base' => $this->base]);

    $eventos = Actividad::all();
    expect(Cliente::count())->toBe(1)->and(Proveedor::count())->toBe(1)
        ->and($eventos)->toHaveCount(1)
        ->and($eventos[0]->resumen)->toBe('cargó 2 terceros desde Contapyme (1 cliente y 1 proveedor)')
        ->and($eventos[0]->usuario_id)->toBe($this->admin->id);
});

it('S-180, S-184 (B-08): la simulación no deja eventos y un cliente creado a mano sí deja el suyo', function () {
    s184Cartera([], false);
    expect(Actividad::count())->toBe(0);

    actuarComo(Rol::Admin);
    DB::table('actividad')->delete(); // el administrador recién creado dejó el suyo
    $this->postJson('/api/clientes', ['nombre' => 'Cliente a mano', 'documento' => '777'])->assertCreated();
    expect(Actividad::count())->toBe(1);
});

it('S-180 (B-08): lo que siembra db:seed no deja eventos y, al terminar, el registro vuelve a funcionar', function () {
    // En la consola real los eventos de comando ya están conectados; en las pruebas hay que pedirlo.
    app(Kernel::class)->rerouteSymfonyCommandEvents();
    Artisan::call('db:seed', ['--class' => DatabaseSeeder::class]);

    expect(Actividad::count())->toBe(0)->and(User::where('usuario', 'mostrador')->exists())->toBeTrue();

    actuarComo(Rol::Admin);
    DB::table('actividad')->delete();
    $this->postJson('/api/clientes', ['nombre' => 'Cliente a mano', 'documento' => '777'])->assertCreated();
    expect(Actividad::count())->toBe(1);
});
