<?php

use App\Enums\Rol;
use App\Models\Cliente;
use App\Models\Unidad;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

/*
 * RF-24, RF-25, RF-26 / S-164 (provisional; ajusta S-51, S-162 y S-163): desde `caja.meta_sin_recaudos_desde` los recaudos
 * (SAS, Henry y abonos de clientes) NO suman a la meta. Los de efectivo SÍ están en el cajón, por eso se RESTAN del contado:
 *   ventas en efectivo = contado − base − recaudos en efectivo − Caja General − abonos de empleados en efectivo + gastos + préstamos
 *   ventas por cuentas = «Registrar ingreso» por cuentas distintas de efectivo (sin recaudos)
 *   ventas reales      = ventas en efectivo + ventas por cuentas + crédito  = total del día (meta)
 * Hoy en las pruebas: jueves 10-dic-2026. Base 135.000. Cuadre por registro desde ese mismo día.
 */

beforeEach(function () {
    sembrarDemo();
    Carbon::setTestNow('2026-12-10 15:00:00');
    config(['caja.base' => 135000]);
    ingresar(referencia('RN-4410'), 10); // unidades de sobra para vender
    actuarComo(Rol::Admin);
    test()->putJson('/api/configuracion/cuadre-por-registro', ['desde' => '2026-12-10'])->assertOk();
    DB::table('configuraciones')->where('clave', 'caja.meta_sin_recaudos_desde')->update(['valor' => '2026-12-10']);
    actuarComo(Rol::Mostrador);
});

afterEach(fn () => Carbon::setTestNow());

function s164Dia(string $fecha = '2026-12-10'): array
{
    return test()->getJson("/api/caja/dias/{$fecha}")->assertOk()->json('resumen');
}

/** Venta de contado cerrada sin pagos (cuadre por registro) de una unidad al precio dado. */
function s164Contado(int $precio): void
{
    referencia('RN-4410')->update(['precio_venta' => $precio]);
    actuarComo(Rol::Mostrador);
    $id = abrirVenta();
    test()->postJson("/api/ventas/{$id}/escanear", ['codigo_barras' => Unidad::where('estado', 'disponible')->orderBy('id')->value('codigo_barras'), 'metodo_captura' => 'escaneado'])->assertCreated();
    cerrarVenta($id, [])->assertOk();
}

function s164RecaudoSas(int $valor, $cuenta = null, string $numero = 'F-1')
{
    return test()->postJson('/api/caja/dias/2026-12-10/recaudos', [
        'tipo_documento' => 'factura', 'numero_documento' => $numero, 'valor' => $valor, 'cuenta_pago_id' => ($cuenta ?? cuentaEfectivo())->id,
    ]);
}

function s164Henry(int $valor)
{
    $cliente = Cliente::factory()->create();

    return test()->postJson("/api/clientes/{$cliente->id}/recibos", ['valor' => $valor, 'cuenta_pago_id' => cuentaEfectivo()->id, 'aplicaciones' => []]);
}

function s164Cerrar(int $contado): void
{
    test()->postJson('/api/caja/cierres', ['fecha' => '2026-12-10', 'efectivo_contado' => $contado])->assertCreated();
}

it('RF-24 / RF-25 / S-164: caso de la captura: contado 215.000, base 135.000, dos recaudos Henry (50.000 y 30.000) y crédito 100.000 → ventas en efectivo 0 y meta 100.000', function () {
    s164Contado(215000);
    ventaCredito(Cliente::factory()->create(), [100000]);
    s164Henry(50000)->assertCreated();
    s164Henry(30000)->assertCreated();
    s164Cerrar(215000);

    $d = s164Dia();
    $c = $d['cuadre_dia'];
    expect($d['meta_sin_recaudos'])->toBeTrue()
        ->and($c['ventas_efectivo_calculadas'])->toBe('0.00')
        ->and($c['recaudos_efectivo'])->toBe('80000.00')
        ->and($c['ventas_reales']['otras_cuentas']['total'])->toBe('0.00')
        ->and($c['ventas_reales_calculadas'])->toBe('100000.00')
        ->and($d['total_ingreso_dia'])->toBe('100000.00')
        ->and($d['efectivo_pendiente'])->toBeFalse()
        ->and($d['faltante_meta'])->toBe(bcsub($d['meta_venta_diaria'], '100000.00', 2))
        ->and($d['recaudos_dia'])->toBe('80000.00'); // informativo: no entra en la meta
});

it('RF-24 / S-164: un recaudo SAS en efectivo también se resta del contado y no suma a la meta', function () {
    s164RecaudoSas(70000)->assertCreated();
    s164Henry(30000)->assertCreated();
    s164Cerrar(135000 + 500000 + 100000); // 500.000 de ventas en efectivo + 100.000 de recaudos

    $d = s164Dia();
    expect($d['cuadre_dia']['ventas_efectivo_calculadas'])->toBe('500000.00')
        ->and($d['total_ingreso_dia'])->toBe('500000.00')
        ->and($d['recaudos_dia'])->toBe('100000.00');
});

it('RF-26 / S-164: un recaudo por una cuenta distinta de efectivo no cambia las ventas en efectivo ni la meta', function () {
    s164RecaudoSas(250000, cuentaBanco(), 'F-2')->assertCreated();
    s164Cerrar(135000 + 400000);

    $d = s164Dia();
    $c = $d['cuadre_dia'];
    expect($c['ventas_efectivo_calculadas'])->toBe('400000.00')
        ->and($c['ventas_reales']['otras_cuentas'])->toMatchArray(['recaudos' => '0.00', 'total' => '0.00'])
        ->and($d['total_ingreso_dia'])->toBe('400000.00')
        ->and($d['aparte']['recaudos_cartera']['otras_cuentas'])->toBe('250000.00') // sigue visible como informativo
        ->and($d['recaudos_dia'])->toBe('250000.00');
});

it('RF-24 / S-164: lo registrado en «Registrar ingreso» por una cuenta distinta de efectivo sí suma a la meta', function () {
    test()->postJson('/api/caja/ingresos-mostrador', ['valor' => 100000, 'cuenta_pago_id' => cuentaBanco()->id])->assertCreated();
    s164Cerrar(135000 + 400000);

    $d = s164Dia();
    expect($d['cuadre_dia']['ventas_reales']['otras_cuentas']['total'])->toBe('100000.00')
        ->and($d['total_ingreso_dia'])->toBe('500000.00');
});

it('RF-24 / S-164: un recaudo anulado no se resta', function () {
    $id = s164RecaudoSas(500000)->assertCreated()->json('id');
    test()->postJson("/api/caja/recaudos/{$id}/anular", ['motivo' => 'Error de digitación'])->assertSuccessful();
    s164Henry(50000)->assertCreated();
    s164Cerrar(135000 + 300000 + 50000);

    $d = s164Dia();
    expect($d['cuadre_dia']['recaudos_efectivo'])->toBe('50000.00')
        ->and($d['cuadre_dia']['ventas_efectivo_calculadas'])->toBe('300000.00')
        ->and($d['total_ingreso_dia'])->toBe('300000.00');
});

it('RF-25 / S-164: Caja General, abonos y préstamos de empleados y gastos siguen ajustando las ventas en efectivo', function () {
    actuarComo(Rol::Admin);
    $empleado = test()->postJson('/api/empleados', ['nombre' => 'Jhon'])->assertCreated()->json('id');
    actuarComo(Rol::Mostrador);
    test()->postJson("/api/empleados/{$empleado}/prestamos", ['valor' => 50000])->assertCreated();
    test()->postJson("/api/empleados/{$empleado}/abonos", ['valor' => 30000, 'forma' => 'caja', 'cuenta_pago_id' => cuentaEfectivo()->id])->assertCreated();
    $gasto = DB::table('categorias_caja')->where('grupo', 'vario')->where('activa', true)->value('nombre');
    movimientoCaja($gasto, 100000)->assertCreated();
    movimientoCaja('CAJA GRAL', 200000)->assertCreated();
    s164Henry(20000)->assertCreated();
    // ventas en efectivo = contado − 135.000 − 20.000 − 200.000 − 30.000 + 100.000 + 50.000 = 1.000.000
    s164Cerrar(135000 + 20000 + 200000 + 30000 - 100000 - 50000 + 1000000);

    $d = s164Dia();
    expect($d['cuadre_dia']['ventas_efectivo_calculadas'])->toBe('1000000.00')
        ->and($d['total_ingreso_dia'])->toBe('1000000.00');
});

it('RF-25 / S-164: sin efectivo contado queda efectivo_pendiente y el faltante es null', function () {
    ventaCredito(Cliente::factory()->create(), [100000]);
    test()->postJson('/api/caja/ingresos-mostrador', ['valor' => 50000, 'cuenta_pago_id' => cuentaBanco()->id])->assertCreated();

    $d = s164Dia();
    expect($d['efectivo_pendiente'])->toBeTrue()
        ->and($d['faltante_meta'])->toBeNull()
        ->and($d['total_ingreso_dia'])->toBe('150000.00') // lo ya conocido: por cuentas + crédito
        ->and($d['meta_sin_recaudos'])->toBeTrue();
    expect($d['cuadre_dia']['ventas_efectivo_calculadas'])->toBeNull();
});

it('RF-25 / S-164: un efectivo negativo no se corta a 0: se muestra tal cual para ver la inconsistencia', function () {
    s164Henry(80000)->assertCreated();
    s164Cerrar(135000); // el contado no alcanza ni para cubrir los recaudos

    $d = s164Dia();
    expect($d['cuadre_dia']['ventas_efectivo_calculadas'])->toBe('-80000.00')
        ->and($d['total_ingreso_dia'])->toBe('-80000.00')
        ->and($d['faltante_meta'])->toBe(bcsub($d['meta_venta_diaria'], '-80000.00', 2));
});

it('RF-24 / S-164: un día anterior a la vigencia conserva la fórmula de S-162/S-163 (los recaudos en efectivo NO se restan)', function () {
    DB::table('configuraciones')->where('clave', 'caja.meta_sin_recaudos_desde')->update(['valor' => '2026-12-11']);
    s164Henry(80000)->assertCreated();
    s164Cerrar(135000 + 300000 + 80000);

    $d = s164Dia();
    expect($d['meta_sin_recaudos'])->toBeFalse()
        ->and($d['cuadre_dia']['ventas_efectivo_calculadas'])->toBe('380000.00') // los 80.000 quedan dentro
        ->and($d['total_ingreso_dia'])->toBe('380000.00');
});

it('RF-24 / S-164: antes del cuadre por registro (modo anterior) no cambia nada aunque la vigencia de la meta ya rija', function () {
    actuarComo(Rol::Admin);
    DB::table('configuraciones')->where('clave', 'caja.cuadre_por_registro_desde')->update(['valor' => '2026-12-20']);
    actuarComo(Rol::Mostrador);

    $d = s164Dia();
    expect($d['cuadre_por_registro'])->toBeFalse()
        ->and($d['meta_sin_recaudos'])->toBeFalse()
        ->and($d)->not->toHaveKey('cuadre_dia');
});

it('RF-24 / S-164: sin fila de configuración rige el valor por defecto 2026-12-05', function () {
    DB::table('configuraciones')->where('clave', 'caja.meta_sin_recaudos_desde')->delete();

    expect(app(App\Services\CajaService::class)->metaSinRecaudosDesde())->toBe('2026-12-05');
});

it('RF-24 / S-164: el mes del admin y el día leen el mismo total (una sola fórmula en CajaService)', function () {
    s164Contado(215000);
    ventaCredito(Cliente::factory()->create(), [100000]);
    s164Henry(80000)->assertCreated();
    test()->postJson('/api/caja/ingresos-mostrador', ['valor' => 40000, 'cuenta_pago_id' => cuentaBanco()->id])->assertCreated();
    s164Cerrar(135000 + 80000 + 300000);

    $dia = s164Dia();
    actuarComo(Rol::Admin);
    $fila = collect(test()->getJson('/api/caja/meses/2026-12')->assertOk()->json('dias'))->firstWhere('fecha', '2026-12-10');
    expect($fila['total_ingreso_dia'])->toBe($dia['total_ingreso_dia'])
        ->and($fila['faltante_meta'])->toBe($dia['faltante_meta'])
        ->and($fila['efectivo_pendiente'])->toBe($dia['efectivo_pendiente']);
});
