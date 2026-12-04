<?php

use App\Enums\Rol;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

/*
 * RF-24 a RF-27 / S-162 (provisional): el efectivo CONTADO incluye dinero que no es venta (recaudos en efectivo y movimientos de
 * empleados en efectivo). Ventas en efectivo (calculado) = contado − base − ingreso externo − recaudos en efectivo − abonos de
 * empleados en efectivo + gastos + préstamos a empleados en efectivo. Hoy en las pruebas: jueves 10-dic-2026. Base 135.000.
 */

beforeEach(function () {
    sembrarDemo();
    Carbon::setTestNow('2026-12-10 15:00:00');
    config(['caja.base' => 135000]);
    actuarComo(Rol::Admin);
    test()->putJson('/api/configuracion/cuadre-por-registro', ['desde' => '2026-12-10'])->assertOk();
    actuarComo(Rol::Mostrador);
});

function s162Recaudo(int $valor, $cuenta = null, string $numero = 'F-1')
{
    return test()->postJson('/api/caja/dias/2026-12-10/recaudos', [
        'tipo_documento' => 'factura', 'numero_documento' => $numero, 'valor' => $valor, 'cuenta_pago_id' => ($cuenta ?? cuentaEfectivo())->id,
    ]);
}

/** Empleado con un préstamo de $ 50.000 y, opcional, un abono de $ 30.000 (caja o nómina). */
function s162Empleado(string $abono = 'caja'): void
{
    $anterior = auth()->user();
    actuarComo(Rol::Admin);
    $id = test()->postJson('/api/empleados', ['nombre' => 'Jhon'])->assertCreated()->json('id');
    $anterior ? test()->actingAs($anterior) : null;
    test()->postJson("/api/empleados/{$id}/prestamos", ['valor' => 50000])->assertCreated();
    $datos = ['valor' => 30000, 'forma' => $abono] + ($abono === 'caja' ? ['cuenta_pago_id' => cuentaEfectivo()->id] : []);
    test()->postJson("/api/empleados/{$id}/abonos", $datos)->assertCreated();
}

function s162Dia(): array
{
    return test()->getJson('/api/caja/dias/2026-12-10')->assertOk()->json('resumen');
}

/** Gasto de $ 100.000 y ingreso externo de $ 200.000, siempre en efectivo. */
function s162GastoYExterno(): void
{
    $gasto = DB::table('categorias_caja')->where('grupo', 'vario')->where('activa', true)->value('nombre');
    movimientoCaja($gasto, 100000)->assertCreated();
    movimientoCaja('CAJA GRAL', 200000)->assertCreated(); // ingreso externo (Caja General), siempre en efectivo
}

function s162Cerrar(int $contado): void
{
    test()->postJson('/api/caja/cierres', ['fecha' => '2026-12-10', 'efectivo_contado' => $contado])->assertCreated();
}

it('RF-25 / S-162: ejemplo de referencia: contado 1.715.000 da 1.000.000 en ventas en efectivo calculadas', function () {
    s162Recaudo(500000)->assertCreated();
    s162Empleado();
    s162GastoYExterno();
    s162Cerrar(1715000);

    $c = s162Dia()['cuadre_dia'];
    expect($c['recaudos_efectivo'])->toBe('500000.00')
        ->and($c['abonos_empleados_efectivo'])->toBe('30000.00')
        ->and($c['prestamos_empleados_efectivo'])->toBe('50000.00')
        ->and($c['ingresos_externos'])->toBe('200000.00')
        ->and($c['gastos'])->toBe('100000.00')
        ->and($c['ventas_efectivo_calculadas'])->toBe('1000000.00')
        ->and($c['ventas_reales_calculadas'])->toBe('1000000.00'); // sin otras cuentas ni crédito
});

it('RF-25 / S-162: sin contado no hay cálculo; un recaudo por banco NO se resta y los de efectivo sí', function () {
    s162Recaudo(500000)->assertCreated();
    expect(s162Dia()['cuadre_dia']['ventas_efectivo_calculadas'])->toBeNull();

    s162Recaudo(300000, cuentaBanco(), 'F-2')->assertCreated(); // por banco: no pasa por el cajón
    s162GastoYExterno();
    s162Cerrar(135000 + 1000000 + 200000 + 500000 - 100000);

    $d = s162Dia();
    expect($d['cuadre_dia']['recaudos_efectivo'])->toBe('500000.00')
        ->and($d['cuadre_dia']['ventas_efectivo_calculadas'])->toBe('1000000.00')
        ->and($d['aparte']['recaudos_cartera'])->toBe(['efectivo' => '500000.00', 'otras_cuentas' => '300000.00', 'total' => '800000.00']);
});

it('RF-25 / S-162: un recaudo anulado no cuenta y el abono de empleado por nómina no se resta', function () {
    $id = s162Recaudo(500000)->assertCreated()->json('id');
    test()->postJson("/api/caja/recaudos/{$id}/anular", ['motivo' => 'Error de digitación'])->assertSuccessful();
    s162Empleado('nomina'); // el abono por nómina no mueve la caja; el préstamo de 50.000 sí
    s162GastoYExterno();
    s162Cerrar(135000 + 1000000 + 200000 - 100000 - 50000);

    $c = s162Dia()['cuadre_dia'];
    expect($c['recaudos_efectivo'])->toBe('0.00')
        ->and($c['abonos_empleados_efectivo'])->toBe('0.00')
        ->and($c['prestamos_empleados_efectivo'])->toBe('50000.00')
        ->and($c['ventas_efectivo_calculadas'])->toBe('1000000.00');
});

it('RF-25 / S-51 / S-162: los recaudos no suman a las ventas reales, al total del día ni a la meta', function () {
    $antes = s162Dia();
    s162Recaudo(500000)->assertCreated();
    s162Recaudo(300000, cuentaBanco(), 'F-2')->assertCreated();
    $despues = s162Dia();

    expect($despues['total_ingreso_dia'])->toBe($antes['total_ingreso_dia'])
        ->and($despues['faltante_meta'])->toBe($antes['faltante_meta'])
        ->and($despues['meta_venta_diaria'])->toBe($antes['meta_venta_diaria'])
        ->and($despues['cuadre_dia']['ventas_reales']['total'])->toBe($antes['cuadre_dia']['ventas_reales']['total']);

    s162Cerrar(135000 + 500000 + 700000); // 700.000 de ventas en efectivo
    $c = s162Dia()['cuadre_dia'];
    expect($c['ventas_efectivo_calculadas'])->toBe('700000.00')->and($c['ventas_reales_calculadas'])->toBe('700000.00');
});

it('RF-25 / S-162: antes de la vigencia no cambia nada (sin cuadre_dia)', function () {
    $r = test()->getJson('/api/caja/dias/2026-12-09')->assertOk()->json('resumen');
    expect($r['cuadre_por_registro'])->toBeFalse()->and($r)->not->toHaveKey('cuadre_dia');
});
