<?php

use App\Models\Auditoria;
use App\Models\Cliente;
use App\Models\Proveedor;
use App\Support\DigitoVerificacion;
use Illuminate\Support\Facades\Artisan;

/*
 * S-168: terceros:importar. Siempre contra la base de pruebas y con un CSV temporal (nunca el real).
 */
const ENCABEZADO = 'Código,Nombre o Razón social,Tipo de tercero,Celular,Teléfono,Correo principal,Departamento (estado),Ciudad (municipio),Dirección';

function csvTerceros(array $filas, string $delimitador = ',', string $bom = ''): string
{
    $ruta = tempnam(sys_get_temp_dir(), 'terceros').'.csv';
    $lineas = [str_replace(',', $delimitador, ENCABEZADO)];
    foreach ($filas as [$codigo, $nombre, $tipo, $celular, $telefono]) {
        $lineas[] = implode($delimitador, [$codigo, '"'.$nombre.'"', '"'.$tipo.'"', $celular, $telefono, 'secreto@correo.com', 'Valle', 'Cali', '"Calle 1 # 2-3"']);
    }
    file_put_contents($ruta, $bom.implode("\n", $lineas)."\n");

    return $ruta;
}

function correrImportacion(string $ruta, array $opciones = []): string
{
    if (! empty($opciones['--ejecutar'])) {
        $opciones += opcionesDeCargaDeliberada();
    }
    Artisan::call('terceros:importar', ['archivo' => $ruta, ...$opciones]);

    return Artisan::output();
}

test('S-168 la simulación no escribe nada', function () {
    $ruta = csvTerceros([
        ['1001', 'Ana Pérez', 'Cliente', '3001112233', ''],
        ['900123456', 'Repuestos Uno', 'Proveedor', '', ''],
    ]);

    $salida = correrImportacion($ruta);

    expect($salida)->toContain('SIMULACIÓN')
        ->and(Cliente::count())->toBe(0)
        ->and(Proveedor::count())->toBe(0);
});

test('S-168 clasificación: todo tipo que contenga Cliente es cliente, incluidos los combinados', function () {
    $ruta = csvTerceros([
        ['1', 'Cliente Puro', 'Cliente', '', ''],
        ['2', 'Prov y Cliente', 'Proveedor, Cliente', '', ''],
        ['3', 'Cliente Empleado', 'Cliente, Empleado', '', ''],
        ['4', 'Cliente Empleado Vendedor', 'Cliente, Empleado, Vendedor', '', ''],
        ['5', 'Cliente Otro', 'Cliente, Otro tercero', '', ''],
    ]);

    $salida = correrImportacion($ruta, ['--ejecutar' => true]);

    expect(Cliente::count())->toBe(5)
        ->and(Proveedor::count())->toBe(0)
        ->and($salida)->toContain('Clientes que combinan Empleado u Otro tercero (revisar) (3)')
        ->and($salida)->toContain('Cliente Empleado Vendedor');
});

test('S-168 solo el tipo exactamente «Proveedor» crea proveedor; «Proveedor, Cliente» entra solo como cliente', function () {
    $ruta = csvTerceros([
        ['900123456', 'Solo Proveedor', 'Proveedor', '', ''],
        ['800123456', 'Prov y Cliente', 'Proveedor, Cliente', '', ''],
        ['700123456', 'Prov y Otro', 'Proveedor, Otro tercero', '', ''],
    ]);

    correrImportacion($ruta, ['--ejecutar' => true]);

    expect(Proveedor::pluck('nombre')->all())->toBe(['Solo Proveedor'])
        ->and(Cliente::pluck('nombre')->all())->toBe(['Prov y Cliente']);
});

test('S-168 no se cargan empleados, «Otro tercero» puro ni filas sin tipo, y se reportan', function () {
    $ruta = csvTerceros([
        ['10', 'Empleado Uno', 'Empleado', '', ''],
        ['11', 'Vendedor Dos', 'Empleado, Vendedor', '', ''],
        ['12', 'Otro Tercero Tres', 'Otro tercero', '', ''],
        ['13', 'Sin Tipo Cuatro', '', '', ''],
    ]);

    $salida = correrImportacion($ruta, ['--ejecutar' => true]);

    expect(Cliente::count())->toBe(0)->and(Proveedor::count())->toBe(0)
        ->and($salida)->toContain('Omitidas por tipo (no se cargan) (4)')
        ->and($salida)->toContain('Empleado Uno')->toContain('(sin tipo)');
});

test('S-168 exclusiones sugeridas por nombre (con tildes y sin distinguir mayúsculas) y por --excluir', function () {
    $ruta = csvTerceros([
        ['900100001', 'AFP Protección S.A.', 'Proveedor', '', ''],
        ['900100002', 'porvenir pensiones', 'Proveedor', '', ''],
        ['900100003', 'Empresa de Energía del Valle', 'Proveedor', '', ''],
        ['900100004', 'BANCO Occidente', 'Proveedor', '', ''],
        ['900100005', 'Epsilon Repuestos', 'Proveedor', '', ''],   // "eps" dentro de otra palabra: NO se excluye
        ['900100006', 'Frenos del Norte', 'Proveedor', '', ''],
        ['900100007', 'Lubricantes Sur', 'Proveedor', '', ''],
        ['900100008', 'Mundial de Suspensiones S.A.S', 'Proveedor', '', ''],   // «suspensiones» no es «pensiones»
    ]);

    $salida = correrImportacion($ruta, ['--ejecutar' => true, '--excluir' => '900100007']);

    expect(Proveedor::orderBy('nit')->pluck('nombre')->all())->toBe(['Epsilon Repuestos', 'Frenos del Norte', 'Mundial de Suspensiones S.A.S'])
        ->and($salida)->toContain('Proveedores EXCLUIDOS (sugeridos por nombre) (4)')
        ->and($salida)->toContain('Excluidas con --excluir (1)');
});

test('S-168 idempotencia: la segunda corrida no duplica ni sobrescribe', function () {
    $ruta = csvTerceros([
        ['1001', 'Ana Pérez', 'Cliente', '3001112233', ''],
        ['900123456', 'Repuestos Uno', 'Proveedor', '', ''],
    ]);
    correrImportacion($ruta, ['--ejecutar' => true]);
    Cliente::where('documento', '1001')->update(['nombre' => 'Editado a mano']);

    $salida = correrImportacion($ruta, ['--ejecutar' => true]);

    expect(Cliente::count())->toBe(1)->and(Proveedor::count())->toBe(1)
        ->and(Cliente::first()->nombre)->toBe('Editado a mano')
        ->and($salida)->toContain('clientes que ya existen')
        ->and($salida)->toMatch('/cargadas como clientes\s*\|\s*0/');
});

test('S-168 el DV del proveedor lo calcula el sistema y se audita la creación', function () {
    $ruta = csvTerceros([['900123456', 'Repuestos Uno', 'Proveedor', '', '']]);

    correrImportacion($ruta, ['--ejecutar' => true]);

    $proveedor = Proveedor::firstOrFail();
    expect($proveedor->nit)->toBe('900123456')
        ->and($proveedor->dv)->toBe(DigitoVerificacion::calcular('900123456'))
        ->and($proveedor->plazo_dias)->toBeNull()
        ->and(Auditoria::where('tabla', 'proveedores')->where('registro_id', $proveedor->id)->exists())->toBeTrue();
});

test('S-168 un DV que no coincide, una base corta o un NIT con letras dan error con motivo y no se cargan', function () {
    $malo = DigitoVerificacion::calcular('900123456') === 9 ? 8 : 9;
    $ruta = csvTerceros([
        ['900123456-'.$malo, 'DV Malo', 'Proveedor', '', ''],
        ['1234', 'Base Corta', 'Proveedor', '', ''],
        ['AB12345', 'Con Letras', 'Proveedor', '', ''],
    ]);

    $salida = correrImportacion($ruta, ['--ejecutar' => true]);

    expect(Proveedor::count())->toBe(0)
        ->and($salida)->toContain('Con error (3)')
        ->and($salida)->toContain('no coincide')->toContain('entre 5 y 15 dígitos')->toContain('no válidos');
});

test('S-168 un proveedor ya existente por NIT (con o sin DV) o por nombre no se duplica', function () {
    Proveedor::create(['nombre' => 'Ya Estaba', 'nit' => '900123456']);
    $ruta = csvTerceros([
        ['900123456-'.DigitoVerificacion::calcular('900123456'), 'Otro Nombre', 'Proveedor', '', ''],
        ['811222333', 'ya estaba', 'Proveedor', '', ''],
    ]);

    $salida = correrImportacion($ruta, ['--ejecutar' => true]);

    expect(Proveedor::count())->toBe(1)
        ->and($salida)->toContain('proveedores que ya existen')
        ->and($salida)->toContain('Con error (1)');
});

test('S-168 los nombres se recortan y colapsan espacios; el teléfono sale del celular o del teléfono', function () {
    $ruta = csvTerceros([
        ['1', '  Ana   María  Pérez ', 'Cliente', '3001112233', '5551234'],
        ['2', 'Luis Gómez', 'Cliente', '', '5551234'],
        ['3', 'Sin Teléfono', 'Cliente', '', ''],
    ]);

    correrImportacion($ruta, ['--ejecutar' => true]);

    expect(Cliente::where('documento', '1')->first())->nombre->toBe('Ana María Pérez')->telefono->toBe('3001112233')->plazo_dias->toBe(30)
        ->and(Cliente::where('documento', '2')->first()->telefono)->toBe('5551234')
        ->and(Cliente::where('documento', '3')->first()->telefono)->toBeNull();
});

test('S-168 se guardan correo, departamento, ciudad y dirección de clientes y proveedores', function () {
    $ruta = csvTerceros([
        ['1', 'Ana Pérez', 'Cliente', '', ''],
        ['900123456', 'Repuestos Uno', 'Proveedor', '', '5551234'],
    ]);

    correrImportacion($ruta, ['--ejecutar' => true]);

    expect(Cliente::first())->correo->toBe('secreto@correo.com')->departamento->toBe('Valle')->ciudad->toBe('Cali')->direccion->toBe('Calle 1 # 2-3')
        ->and(Proveedor::first())->correo->toBe('secreto@correo.com')->ciudad->toBe('Cali')->direccion->toBe('Calle 1 # 2-3')->telefono->toBe('5551234');
});

test('S-168 el reporte no incluye teléfonos, correos ni direcciones', function () {
    $ruta = csvTerceros([
        ['1', 'Ana Pérez', 'Cliente', '3001112233', '5551234'],
        ['2', 'Cliente Empleado', 'Cliente, Empleado', '3009998877', ''],
        ['3', 'Empleado Solo', 'Empleado', '3005554433', ''],
    ]);

    $simulacion = correrImportacion($ruta);
    $ejecucion = correrImportacion($ruta, ['--ejecutar' => true]);

    foreach ([$simulacion, $ejecucion] as $salida) {
        expect($salida)->not->toContain('3001112233')->not->toContain('5551234')->not->toContain('3009998877')
            ->not->toContain('secreto@correo.com')->not->toContain('Calle 1')->not->toContain('Cali');
    }
});

test('S-168 acepta punto y coma como separador y el BOM de Excel', function () {
    $ruta = csvTerceros([['1', 'Ana Pérez', 'Cliente', '', '']], ';', "\xEF\xBB\xBF");

    correrImportacion($ruta, ['--ejecutar' => true]);

    expect(Cliente::where('documento', '1')->exists())->toBeTrue();
});

test('S-168 un archivo que no está en UTF-8 o sin columnas obligatorias se rechaza sin escribir', function () {
    $ruta = tempnam(sys_get_temp_dir(), 'terceros').'.csv';
    file_put_contents($ruta, ENCABEZADO."\n1,Mu\xF1oz,Cliente,,,,,,\n");
    expect(correrImportacion($ruta, ['--ejecutar' => true]))->toContain('UTF-8');

    file_put_contents($ruta, "Foo,Bar\n1,2\n");
    expect(correrImportacion($ruta, ['--ejecutar' => true]))->toContain('Falta la columna obligatoria')
        ->and(Cliente::count())->toBe(0);
});
