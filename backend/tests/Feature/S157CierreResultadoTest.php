<?php

use App\Enums\Rol;
use App\Models\CierreCaja;
use App\Models\CuentaPago;
use App\Models\MovimientoCaja;
use App\Models\MovimientoCajaAnulacion;
use Illuminate\Support\Carbon;

/*
 * RF-24 / RF-25 / RF-26 / RF-29 / S-157 (provisional): captura de fin de día (papelito), saldo en caja, arqueo, ventas reales y comparativo
 * informativo, con días del Excel de noviembre. Hoy en las pruebas: jueves 10-dic-2026, 10:00 en Bogotá. Base 135.000.
 */

beforeEach(function () {
    sembrarDemo();
    Carbon::setTestNow('2026-12-10 15:00:00');
    config(['caja.base' => 135000, 'caja.meta_venta_diaria' => 2000000]);
    ingresar(referencia('RN-4410'), 10);
});

afterEach(fn () => Carbon::setTestNow());

function s157cActivar(): void
{
    actuarComo(Rol::Admin);
    test()->putJson('/api/configuracion/cuadre-por-registro', ['desde' => '2026-12-10'])->assertOk();
}

function s157cIngreso($valor, ?CuentaPago $cuenta = null)
{
    return test()->postJson('/api/caja/ingresos-mostrador', ['valor' => $valor, 'cuenta_pago_id' => ($cuenta ?? cuentaEfectivo())->id]);
}

function s157cPapelito($valor)
{
    return test()->postJson('/api/caja/total-diario', ['valor' => $valor]);
}

function s157cDia(): array
{
    return test()->getJson('/api/caja/dias/2026-12-10')->assertOk()->json('resumen');
}

it('RF-26 / S-157 (c): el papelito es UN solo movimiento activo por día; corregirlo anula el anterior sin pedir motivo y suma al saldo en caja', function () {
    s157cActivar();
    actuarComo(Rol::Mostrador);

    $primero = s157cPapelito(2000000)->assertCreated()->assertJsonPath('grupo', 'ventas_efectivo_dia')->assertJsonPath('cuenta.tipo', 'efectivo')->json('id');
    expect(MovimientoCaja::findOrFail($primero)->es_total_diario)->toBeTrue()
        ->and(s157cDia()['cuadre_dia']['saldo_en_caja'])->toBe('2000000.00');

    s157cPapelito(2000000)->assertCreated()->assertJsonPath('id', $primero); // mismo valor: no crea otro
    $segundo = s157cPapelito(2853600)->assertCreated()->json('id');
    expect($segundo)->not->toBe($primero);

    $anulacion = MovimientoCajaAnulacion::where('movimiento_id', $primero)->firstOrFail();
    expect($anulacion->motivo)->toBe('Corrección del total del papelito')
        ->and(MovimientoCajaAnulacion::where('movimiento_id', $segundo)->exists())->toBeFalse()
        ->and(MovimientoCaja::where('es_total_diario', true)->count())->toBe(2) // el anulado sigue ahí: nunca se borra
        ->and(s157cDia()['cuadre_dia'])->toMatchArray(['papelito' => '2853600.00', 'saldo_en_caja' => '2853600.00', 'efectivo_esperado' => '2988600.00']);

    s157cPapelito(0)->assertUnprocessable()->assertJsonValidationErrors('valor');
    // Con el día cerrado ya no se cambia.
    $this->postJson('/api/caja/cierres', ['fecha' => '2026-12-10', 'efectivo_contado' => 2988600])->assertCreated();
    s157cPapelito(1000)->assertUnprocessable()->assertJsonPath('campo', 'fecha');
});

it('RF-26 / S-157: el papelito no existe antes de la vigencia ni por la ruta general de movimientos', function () {
    actuarComo(Rol::Mostrador);
    s157cPapelito(1000)->assertUnprocessable();
    s157cActivar();
    actuarComo(Rol::Mostrador);
    movimientoCaja('Ventas en efectivo del día (papelito)', 1000)->assertUnprocessable()->assertJsonPath('campo', 'categoria_caja_id');
});

it('RF-25 / S-157 (n): lunes 2 de noviembre del Excel: saldo en caja 2.853.600 − 52.600 = 2.801.000; ventas reales 3.053.600 con 200.000 por bancos', function () {
    s157cActivar();
    actuarComo(Rol::Mostrador);
    s157cPapelito(2853600)->assertCreated();
    s157cIngreso(150000, cuentaBanco())->assertCreated();
    s157cIngreso(50000, CuentaPago::where('nombre', 'Datáfono')->firstOrFail())->assertCreated();
    movimientoCaja('EMPRESA', 52600)->assertCreated();

    $antes = s157cDia();
    expect($antes['cuadre_dia'])->toMatchArray([
        'base' => '135000.00', 'papelito' => '2853600.00', 'gastos' => '52600.00', 'saldo_en_caja' => '2801000.00',
        'efectivo_esperado' => '2936000.00', 'efectivo_contado' => null, 'arqueo' => null,
    ])->and($antes['cuadre_dia']['ventas_reales'])->toMatchArray(['papelito' => '2853600.00', 'credito' => '0.00', 'total' => '3053600.00'])
        ->and($antes['cuadre_dia']['ventas_reales']['otras_cuentas']['total'])->toBe('200000.00')
        ->and($antes['efectivo_esperado'])->toBe('2936000.00')
        ->and($antes['total_ingreso_dia'])->toBe('200000.00'); // S-163: sin contado solo cuenta lo recibido por cuentas; el papelito no suma

    // Lo contado menos la base fija = el saldo: arqueo en 0.
    $cierre = $this->postJson('/api/caja/cierres', ['fecha' => '2026-12-10', 'efectivo_contado' => 2936000])->assertCreated()
        ->assertJsonPath('diferencia', '0.00')->assertJsonPath('cuadre_dia.arqueo', '0.00')->assertJsonPath('cuadre_dia.saldo_en_caja', '2801000.00')
        ->assertJsonPath('cuadre_dia.ventas_reales.total', '3053600.00')->json();
    expect($cierre)->not->toHaveKey('resultado_dia');
});

it('RF-25 / S-157 (n2): martes 24: papelito + Caja General 3.500.000 − gasto «Proveedor» 3.500.000 − otros gastos; el arqueo marca un faltante', function () {
    s157cActivar();
    actuarComo(Rol::Mostrador);
    s157cPapelito(1200000)->assertCreated();
    movimientoCaja('CAJA GRAL', 3500000)->assertCreated();   // el efectivo que entra desde la Caja General
    movimientoCaja('Proveedor', 3500000)->assertCreated();   // y sale al proveedor (único movimiento que afecta el cajón)
    movimientoCaja('EMPRESA', 80000)->assertCreated();

    expect(s157cDia()['cuadre_dia'])->toMatchArray(['ingresos_externos' => '3500000.00', 'gastos' => '3580000.00', 'saldo_en_caja' => '1120000.00', 'efectivo_esperado' => '1255000.00']);
    $this->postJson('/api/caja/cierres', ['fecha' => '2026-12-10', 'efectivo_contado' => 1250000])->assertCreated()
        ->assertJsonPath('diferencia', '-5000.00')->assertJsonPath('cuadre_dia.arqueo', '-5000.00');
});

it('RF-25 / S-157 (g): Caja General (+3.500.000) y gasto «Proveedor» (−3.500.000) dejan el saldo en caja sin variación', function () {
    s157cActivar();
    actuarComo(Rol::Mostrador);
    s157cPapelito(900000)->assertCreated();
    $antes = s157cDia()['cuadre_dia']['saldo_en_caja'];
    movimientoCaja('CAJA GRAL', 3500000)->assertCreated();
    movimientoCaja('Proveedor', 3500000)->assertCreated();
    expect(s157cDia()['cuadre_dia']['saldo_en_caja'])->toBe($antes);
});

it('RF-26 / S-157 (e): un otro ingreso en efectivo suma a la meta y NO se suma otra vez al saldo en caja; por otra cuenta cuenta como venta real', function () {
    s157cActivar();
    actuarComo(Rol::Mostrador);
    s157cPapelito(500000)->assertCreated();
    movimientoCaja('Arreglo de arranque', 80000)->assertCreated();            // efectivo: ya va dentro del papelito
    movimientoCaja('Cablería', 30000, cuentaBanco())->assertCreated();        // banco: venta real por otra cuenta

    $dia = s157cDia();
    expect($dia['total_ingreso_dia'])->toBe('30000.00')                      // S-163: sin contado solo el de banco; el de efectivo irá en el contado
        ->and($dia['cuadre_dia']['saldo_en_caja'])->toBe('500000.00')        // el efectivo del arreglo no se suma otra vez
        ->and($dia['efectivo']['otros_ingresos'])->toBe('0.00')
        ->and($dia['efectivo']['otros_ingresos_en_papelito'])->toBe('80000.00')
        ->and($dia['cuadre_dia']['ventas_reales']['otras_cuentas'])->toMatchArray(['ingresos_mostrador' => '0.00', 'otros_ingresos' => '30000.00', 'recaudos' => '0.00', 'total' => '30000.00'])
        ->and($dia['cuadre_dia']['ventas_reales']['total'])->toBe('530000.00');
});

it('RF-26 / S-157 (d): un ingreso de mostrador por banco, datáfono o llave solo suma a ventas reales y a su cuenta, nunca a la meta ni al efectivo', function () {
    s157cActivar();
    actuarComo(Rol::Mostrador);
    $llave = CuentaPago::where('nombre', 'Llave Evelin')->firstOrFail();
    s157cIngreso(40000, cuentaBanco())->assertCreated();
    s157cIngreso(25000, $llave)->assertCreated();

    $dia = s157cDia();
    expect($dia['total_ingreso_dia'])->toBe('65000.00') // S-163: lo recibido por cuentas suma a la meta (sin contado, solo esa parte)
        ->and($dia['cuadre_dia']['saldo_en_caja'])->toBe('0.00')
        ->and($dia['cuadre_dia']['ventas_reales']['otras_cuentas']['ingresos_mostrador'])->toBe('65000.00')
        ->and($dia['cuadre_dia']['ventas_reales']['total'])->toBe('65000.00')
        ->and(collect($dia['cuentas'])->firstWhere('cuenta_pago_id', cuentaBanco()->id)['ingresos_mostrador'])->toBe('40000.00');
});

it('RF-24 / RF-25 / S-157 (f): recaudo de cartera y pago a proveedor en efectivo no mueven el efectivo esperado ni el arqueo, sí van «Aparte»; antes de la vigencia sí', function () {
    // Antes de la vigencia: entran al efectivo, como siempre.
    $cliente = App\Models\Cliente::factory()->create();
    $proveedorId = referencia('RN-4410')->proveedor_id;
    Carbon::setTestNow('2026-12-09 15:00:00');
    actuarComo(Rol::Mostrador);
    abonoHistorico($cliente, 70000, '2026-12-09');
    pagoHistorico($proveedorId, 20000, '2026-12-09');
    $antes = $this->getJson('/api/caja/dias/2026-12-09')->assertOk()->json('resumen');
    expect($antes['cuadre_por_registro'])->toBeFalse()->and($antes['efectivo']['recaudo'])->toBe('70000.00')
        ->and($antes['efectivo']['pagos_proveedores'])->toBe('20000.00')->and($antes['efectivo_neto_dia'])->toBe('50000.00')
        ->and($antes)->not->toHaveKey('aparte');

    // Desde la vigencia: se registran (su cartera y su saldo se actualizan), pero no tocan el cajón.
    Carbon::setTestNow('2026-12-10 15:00:00');
    s157cActivar();
    actuarComo(Rol::Mostrador);
    abonoHistorico($cliente, 70000);
    pagoHistorico($proveedorId, 20000);
    s157cPapelito(300000)->assertCreated();
    $dia = s157cDia();
    expect($dia['efectivo_neto_dia'])->toBe('300000.00')->and($dia['efectivo_esperado'])->toBe('435000.00')
        ->and($dia['efectivo']['recaudo'])->toBe('0.00')->and($dia['efectivo']['pagos_proveedores'])->toBe('0.00')
        ->and($dia['recaudo_cartera'])->toBe('70000.00')->and($dia['pagos_proveedores'])->toBe('20000.00')
        ->and($dia['aparte']['recaudos_cartera'])->toBe(['efectivo' => '70000.00', 'otras_cuentas' => '0.00', 'total' => '70000.00'])
        ->and($dia['aparte']['pagos_proveedores'])->toBe(['efectivo' => '20000.00', 'otras_cuentas' => '0.00', 'total' => '20000.00']);
    $this->postJson('/api/caja/cierres', ['fecha' => '2026-12-10', 'efectivo_contado' => 435000])->assertCreated()->assertJsonPath('diferencia', '0.00');
    // Su cartera y su saldo siguen actualizándose como hoy.
    expect(App\Models\AbonoCliente::where('cliente_id', $cliente->id)->count())->toBe(2)->and(App\Models\PagoProveedor::where('proveedor_id', $proveedorId)->count())->toBe(2);
});

it('RF-25 / S-157: el comparativo es solo informativo (escaneadas frente a ventas reales) y nunca bloquea', function () {
    s157cActivar();
    actuarComo(Rol::Mostrador);
    $p = (int) referencia('RN-4410')->precio_venta;
    abrirVenta();
    $id = (int) App\Models\Venta::latest('id')->value('id');
    foreach ([1, 2] as $_) {
        $this->postJson("/api/ventas/{$id}/escanear", ['codigo_barras' => unidadDe('RN-4410')->codigo_barras, 'metodo_captura' => 'escaneado'])->assertCreated();
    }
    cerrarVenta($id, [])->assertOk();
    ventaCredito(App\Models\Cliente::factory()->create(), [70000]);
    actuarComo(Rol::Mostrador);
    s157cPapelito(100000)->assertCreated();

    $dia = s157cDia();
    expect($dia['comparativo_ventas'])->toBe([
        'ventas_escaneadas' => number_format(2 * $p + 70000, 2, '.', ''),
        'ventas_reales' => '170000.00',   // papelito 100.000 + crédito 70.000
        'diferencia' => number_format(2 * $p + 70000 - 170000, 2, '.', ''),
    ]);
    $this->postJson('/api/caja/cierres', ['fecha' => '2026-12-10', 'efectivo_contado' => 235000])->assertCreated();
});

it('RF-25 / S-122 / S-157: con ventas abiertas con ítems solo avisa y cierra; antes de la vigencia las sigue bloqueando', function () {
    actuarComo(Rol::Mostrador);
    abrirVenta();
    $abierta = (int) App\Models\Venta::latest('id')->value('id');
    $this->postJson("/api/ventas/{$abierta}/escanear", ['codigo_barras' => unidadDe('RN-4410')->codigo_barras, 'metodo_captura' => 'escaneado'])->assertCreated();
    $this->postJson('/api/caja/cierres', ['fecha' => '2026-12-10', 'efectivo_contado' => 135000])->assertStatus(422)->assertJsonStructure(['ventas_abiertas']);
    expect(s157cDia())->not->toHaveKeys(['cuadre_dia', 'comparativo_ventas', 'ventas_abiertas_con_items']);

    s157cActivar();
    actuarComo(Rol::Mostrador);
    expect(s157cDia()['ventas_abiertas_con_items'])->toBe(1);
    $this->postJson('/api/caja/cierres', ['fecha' => '2026-12-10', 'efectivo_contado' => 135000])->assertCreated()
        ->assertJsonPath('ventas_abiertas_con_items', 0)->assertJsonPath('diferencia', '0.00');
});

it('RF-25 / S-54 / S-157 (j): el admin captura, anula, cierra (queda su usuario) y reabre; el mostrador no reabre; logística y contable 403', function () {
    s157cActivar();
    $admin = actuarComo(Rol::Admin);
    s157cPapelito(100000)->assertCreated();
    $gasto = movimientoCaja('EMPRESA', 5000)->assertCreated()->json('id');
    $this->postJson("/api/caja/movimientos/{$gasto}/anulaciones", ['motivo' => 'Valor equivocado'])->assertCreated();
    s157cIngreso(20000, cuentaBanco())->assertCreated();

    $id = $this->postJson('/api/caja/cierres', ['fecha' => '2026-12-10', 'efectivo_contado' => 235000])->assertCreated()
        ->assertJsonPath('usuario.id', $admin->id)->assertJsonPath('diferencia', '0.00')->json('id');
    expect(CierreCaja::findOrFail($id)->usuario_id)->toBe($admin->id);
    $this->postJson('/api/caja/cierres', ['fecha' => '2026-12-10', 'efectivo_contado' => 235000])->assertStatus(422); // ya cerrado

    actuarComo(Rol::Mostrador);
    $this->postJson("/api/caja/cierres/{$id}/reaperturas", ['motivo' => 'Quiero cambiarlo'])->assertForbidden();
    actuarComo(Rol::Admin);
    $this->postJson("/api/caja/cierres/{$id}/reaperturas", ['motivo' => 'Faltó un ingreso'])->assertCreated();
    $nuevo = actuarComo(Rol::Mostrador);
    s157cPapelito(120000)->assertCreated();
    $this->postJson('/api/caja/cierres', ['fecha' => '2026-12-10', 'efectivo_contado' => 255000])->assertCreated()->assertJsonPath('usuario.id', $nuevo->id);

    foreach ([Rol::Logistica, Rol::Contable] as $rol) {
        actuarComo($rol);
        s157cPapelito(1)->assertForbidden();
        $this->postJson('/api/caja/movimientos', ['categoria_caja_id' => 1, 'concepto' => 'xx', 'valor' => 1, 'cuenta_pago_id' => 1])->assertForbidden();
        $this->postJson('/api/caja/cierres', ['fecha' => '2026-12-09', 'efectivo_contado' => 0])->assertForbidden();
        $this->postJson("/api/caja/cierres/{$id}/reaperturas", ['motivo' => 'No puede'])->assertForbidden();
    }
});

it('RF-25 / S-157 (m): un día anterior a la vigencia no trae cuadre ni comparativo y su cierre no cambia', function () {
    Carbon::setTestNow('2026-12-09 15:00:00');
    actuarComo(Rol::Mostrador);
    $cierre = $this->postJson('/api/caja/cierres', ['fecha' => '2026-12-09', 'efectivo_contado' => 140000])->assertCreated()
        ->assertJsonMissingPath('cuadre_dia')->assertJsonPath('diferencia', '5000.00')->json();

    Carbon::setTestNow('2026-12-10 15:00:00');
    s157cActivar();
    $vieja = $this->getJson('/api/caja/dias/2026-12-09')->assertOk()->json('resumen');
    expect($vieja)->not->toHaveKeys(['cuadre_dia', 'comparativo_ventas'])->and($vieja['cuadre_por_registro'])->toBeFalse();
    $guardado = CierreCaja::findOrFail($cierre['id']);
    expect($guardado->efectivo_esperado)->toBe('135000.00')->and($guardado->diferencia)->toBe('5000.00');
});
