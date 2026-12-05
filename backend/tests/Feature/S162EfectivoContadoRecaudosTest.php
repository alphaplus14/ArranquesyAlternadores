<?php

use App\Enums\Rol;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

/*
 * RF-24 a RF-27 / S-162 (provisional): el recaudo en efectivo entra al cajón y ES parte de las ventas en efectivo del día. Ventas en
 * efectivo (calculado) = contado − base − ingreso externo − abonos de empleados en efectivo + gastos + préstamos a empleados en
 * efectivo (los recaudos en efectivo ya NO se restan). Ventas reales = eso + ingresos por cuenta + recaudos por cuentas distintas
 * de efectivo + crédito. S-163: el total del día (meta) = ventas en efectivo + ingresos por cuenta + recaudos por cuentas distintas de
 * efectivo (= ventas reales − crédito); las ventas escaneadas no cuentan. Hoy en las pruebas: jueves 10-dic-2026. Base 135.000.
 */

beforeEach(function () {
    sembrarDemo();
    Carbon::setTestNow('2026-12-10 15:00:00');
    // S-164: estas pruebas verifican la fórmula de S-162/S-163; la meta sin recaudos rige desde una fecha futura.
    DB::table('configuraciones')->where('clave', 'caja.meta_sin_recaudos_desde')->update(['valor' => '2099-01-01']);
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

/** Venta de contado descargada y cerrada sin pagos (como en el cuadre por registro): no cuenta para la meta. */
function s163VentaContado(int $unidades = 1): void
{
    actuarComo(Rol::Mostrador);
    $id = abrirVenta();
    $codigos = App\Models\Unidad::where('estado', 'disponible')->orderBy('id')->limit($unidades)->pluck('codigo_barras');
    foreach ($codigos as $c) {
        test()->postJson("/api/ventas/{$id}/escanear", ['codigo_barras' => $c, 'metodo_captura' => 'escaneado'])->assertCreated();
    }
    cerrarVenta($id, [])->assertOk();
}

function s162Henry(int $valor)
{
    // Recaudo Henry = abono real de un cliente en efectivo (recibo sin aplicaciones: queda como saldo a favor; entra a la caja igual).
    $cliente = App\Models\Cliente::factory()->create();

    return test()->postJson("/api/clientes/{$cliente->id}/recibos", ['valor' => $valor, 'cuenta_pago_id' => cuentaEfectivo()->id, 'aplicaciones' => []]);
}

it('RF-25 / S-162: ejemplo de referencia: los recaudos en efectivo quedan DENTRO de las ventas en efectivo (1.800.000) y las ventas reales dan 2.350.000', function () {
    s163VentaContado(2);                                               // contado escaneado: no cuenta
    ventaCredito(App\Models\Cliente::factory()->create(), [200000]); // crédito 200.000: no cuenta
    s162Recaudo(500000)->assertCreated();                              // Recaudo SAS en efectivo
    s162Henry(300000)->assertCreated();                                // Recaudo Henry en efectivo
    s162Recaudo(250000, cuentaBanco(), 'F-2')->assertCreated();        // Recaudo SAS por banco
    test()->postJson('/api/caja/ingresos-mostrador', ['valor' => 100000, 'cuenta_pago_id' => cuentaBanco()->id])->assertCreated(); // ingreso por cuenta
    s162GastoYExterno();                                               // gasto 100.000 y Caja General 200.000
    $antes = s162Dia();
    expect($antes['efectivo_pendiente'])->toBeTrue()->and($antes['total_ingreso_dia'])->toBe('350000.00')->and($antes['faltante_meta'])->toBeNull()
        ->and($antes['recaudos_dia'])->toBe('1050000.00');
    s162Cerrar(2035000);

    $d = s162Dia();
    $c = $d['cuadre_dia'];
    expect($c['ventas_efectivo_calculadas'])->toBe('1800000.00')
        ->and($c['ventas_reales_calculadas'])->toBe('2350000.00')
        ->and($c['ventas_reales']['otras_cuentas'])->toMatchArray(['ingresos_mostrador' => '100000.00', 'recaudos' => '250000.00', 'total' => '350000.00'])
        ->and($c['recaudos_efectivo'])->toBe('800000.00')
        ->and($d['aparte']['recaudos_cartera'])->toBe(['efectivo' => '800000.00', 'otras_cuentas' => '250000.00', 'total' => '1050000.00'])
        ->and($d['efectivo_pendiente'])->toBeFalse()
        ->and($d['total_ingreso_dia'])->toBe('2150000.00') // 1.800.000 en efectivo + 100.000 por cuenta + 250.000 de recaudo por banco
        ->and(bccomp($d['meta_venta_diaria'], '2150000.00', 2) > 0)->toBeTrue()
        ->and($d['faltante_meta'])->toBe(bcsub($d['meta_venta_diaria'], '2150000.00', 2))
        ->and($d['recaudos_dia'])->toBe('1050000.00')
        ->and($c['ventas_reales_calculadas'])->toBe(bcadd($d['total_ingreso_dia'], $d['ventas_credito'], 2)); // reales − crédito = total
});

it('RF-25 / S-162: el abono de un empleado por nómina no se resta; el de caja (efectivo) sí; el préstamo suma', function () {
    s162Empleado('nomina'); // préstamo 50.000 (sale de efectivo) y abono por nómina 30.000 (no mueve la caja)
    s162GastoYExterno();
    s162Cerrar(135000 + 1000000 + 200000 - 100000 - 50000);
    $c = s162Dia()['cuadre_dia'];
    expect($c['abonos_empleados_efectivo'])->toBe('0.00')->and($c['ventas_efectivo_calculadas'])->toBe('1000000.00');
});

it('RF-25 / S-162: un abono de empleado en efectivo sí se resta', function () {
    s162Empleado('caja'); // préstamo 50.000 y abono en efectivo 30.000
    s162GastoYExterno();
    s162Cerrar(135000 + 1000000 + 200000 - 100000 - 50000 + 30000);
    $c = s162Dia()['cuadre_dia'];
    expect($c['abonos_empleados_efectivo'])->toBe('30000.00')->and($c['ventas_efectivo_calculadas'])->toBe('1000000.00');
});

it('RF-25 / S-162: un recaudo anulado no cuenta (ni en efectivo ni en las ventas reales)', function () {
    $id = s162Recaudo(500000)->assertCreated()->json('id');
    test()->postJson("/api/caja/recaudos/{$id}/anular", ['motivo' => 'Error de digitación'])->assertSuccessful();
    s162Recaudo(250000, cuentaBanco(), 'F-2')->assertCreated();
    $id2 = s162Recaudo(100000, cuentaBanco(), 'F-3')->assertCreated()->json('id');
    test()->postJson("/api/caja/recaudos/{$id2}/anular", ['motivo' => 'Error de digitación'])->assertSuccessful();
    s162Cerrar(135000 + 1000000);

    $c = s162Dia()['cuadre_dia'];
    expect($c['recaudos_efectivo'])->toBe('0.00')
        ->and($c['ventas_efectivo_calculadas'])->toBe('1000000.00')
        ->and($c['ventas_reales_calculadas'])->toBe('1250000.00'); // 1.000.000 + 250.000 por banco
});

it('RF-25 / S-163: escanear una venta de contado, registrar un crédito o Caja General NO cambian el total del día', function () {
    test()->postJson('/api/caja/ingresos-mostrador', ['valor' => 100000, 'cuenta_pago_id' => cuentaBanco()->id])->assertCreated();
    expect(s162Dia()['total_ingreso_dia'])->toBe('100000.00');

    s163VentaContado(2);
    ventaCredito(App\Models\Cliente::factory()->create(), [300000]);
    movimientoCaja('CAJA GRAL', 200000)->assertCreated();
    expect(s162Dia())->toMatchArray(['total_ingreso_dia' => '100000.00', 'efectivo_pendiente' => true]);

    // Con el contado (base + 200.000 de Caja General + 500.000 de efectivo del día): el externo sale de la fórmula.
    s162Cerrar(135000 + 200000 + 500000);
    expect(s162Dia())->toMatchArray(['total_ingreso_dia' => '600000.00', 'efectivo_pendiente' => false]);
});

it('RF-25 / S-163: un recaudo anulado no cuenta en el total; el modo anterior no cambia', function () {
    $id = s162Recaudo(250000, cuentaBanco())->assertCreated()->json('id');
    expect(s162Dia())->toMatchArray(['total_ingreso_dia' => '250000.00', 'efectivo_pendiente' => true]);
    test()->postJson("/api/caja/recaudos/{$id}/anular", ['motivo' => 'Error de digitación'])->assertSuccessful();
    expect(s162Dia())->toMatchArray(['total_ingreso_dia' => '0.00', 'efectivo_pendiente' => true]);

    $anterior = test()->getJson('/api/caja/dias/2026-12-09')->assertOk()->json('resumen');
    expect($anterior['cuadre_por_registro'])->toBeFalse()->and($anterior)->not->toHaveKey('efectivo_pendiente');
});

it('RF-25 / S-162: sin contado no hay cálculo y el modo anterior no cambia (sin cuadre_dia)', function () {
    s162Recaudo(500000)->assertCreated();
    expect(s162Dia()['cuadre_dia']['ventas_efectivo_calculadas'])->toBeNull();

    $r = test()->getJson('/api/caja/dias/2026-12-09')->assertOk()->json('resumen');
    expect($r['cuadre_por_registro'])->toBeFalse()->and($r)->not->toHaveKey('cuadre_dia');
});
