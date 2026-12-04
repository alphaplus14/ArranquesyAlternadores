<?php

use App\Enums\Rol;
use App\Models\CierreCaja;
use App\Models\CuentaPago;
use Illuminate\Support\Carbon;

/*
 * RF-25 / RF-26 / RF-24 / S-157 (provisional): arqueo, «Resultado del día» (réplica del Excel), comparativo informativo y cierre
 * por el admin. Hoy en las pruebas: jueves 10-dic-2026, 10:00 en Bogotá. Base 135.000.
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

function s157cDia(): array
{
    return test()->getJson('/api/caja/dias/2026-12-10')->assertOk()->json('resumen');
}

/** El caso numérico del Excel: base 135.000; mostrador 400.000 en efectivo, 150.000 en banco y 50.000 en datáfono; arreglo 60.000 por banco; gasto 30.000. */
function s157cCasoExcel(): void
{
    actuarComo(Rol::Mostrador);
    s157cIngreso(400000)->assertCreated();
    s157cIngreso(150000, cuentaBanco())->assertCreated();
    s157cIngreso(50000, CuentaPago::where('nombre', 'Datáfono')->firstOrFail())->assertCreated();
    movimientoCaja('Arreglo de arranque', 60000, cuentaBanco())->assertCreated();
    movimientoCaja('EMPRESA', 30000)->assertCreated();
}

it('RF-25 / S-157 (e): el arqueo y el resultado del día coinciden con el cálculo del Excel en un caso numérico completo', function () {
    s157cActivar();
    s157cCasoExcel();

    $antes = s157cDia();
    // Efectivo esperado = base 135.000 + 400.000 de mostrador − 30.000 de gasto = 505.000 (lo no efectivo no entra al cajón).
    expect($antes)->toMatchArray(['efectivo_neto_dia' => '370000.00', 'efectivo_esperado' => '505000.00', 'total_ingreso_dia' => '60000.00'])
        ->and($antes['resultado_dia'])->toMatchArray(['efectivo_contado' => null, 'efectivo_menos_base' => null, 'resultado' => null, 'base' => '135000.00', 'gastos' => '30000.00'])
        ->and($antes['resultado_dia']['recibido_otras_cuentas'])->toBe(['ingresos_mostrador' => '200000.00', 'otros_ingresos' => '60000.00', 'total' => '260000.00']);

    // El cajón tiene lo esperado: arqueo en 0 y resultado = (505.000 − 135.000) + 260.000 − 30.000 = 600.000.
    $cierre = $this->postJson('/api/caja/cierres', ['fecha' => '2026-12-10', 'efectivo_contado' => 505000])->assertCreated()
        ->assertJsonPath('efectivo_esperado', '505000.00')
        ->assertJsonPath('diferencia', '0.00')
        ->assertJsonPath('resultado_dia.efectivo_contado', '505000.00')
        ->assertJsonPath('resultado_dia.efectivo_menos_base', '370000.00')
        ->assertJsonPath('resultado_dia.recibido_otras_cuentas.total', '260000.00')
        ->assertJsonPath('resultado_dia.gastos', '30000.00')
        ->assertJsonPath('resultado_dia.resultado', '600000.00')
        ->json();
    expect($cierre['comparativo_ventas'])->toBe(['ventas_sistema' => '0.00', 'ingresos_mostrador' => '600000.00', 'diferencia' => '-600000.00']);

    // El día cerrado conserva ese resultado al consultarlo.
    expect(s157cDia()['resultado_dia']['resultado'])->toBe('600000.00');
});

it('RF-25 / S-157 (e2): faltante o sobrante en el cajón salen en el arqueo y mueven el resultado del día', function () {
    s157cActivar();
    s157cCasoExcel();
    $this->postJson('/api/caja/cierres', ['fecha' => '2026-12-10', 'efectivo_contado' => 500000])->assertCreated()
        ->assertJsonPath('diferencia', '-5000.00')                  // faltan 5.000 frente al esperado de 505.000
        ->assertJsonPath('resultado_dia.resultado', '595000.00');   // (500.000 − 135.000) + 260.000 − 30.000
});

it('RF-25 / S-157: el comparativo es solo informativo (ventas del sistema frente a ingresos registrados) y nunca bloquea', function () {
    s157cActivar();
    // Ventas del día: contado de 2 unidades y un crédito de 70.000.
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
    s157cIngreso(100000)->assertCreated();

    $dia = s157cDia();
    expect($dia['comparativo_ventas'])->toBe([
        'ventas_sistema' => number_format(2 * $p + 70000, 2, '.', ''),
        'ingresos_mostrador' => '100000.00',
        'diferencia' => number_format(2 * $p + 70000 - 100000, 2, '.', ''),
    ]);
    // Aunque no coincidan, el cierre se registra.
    $this->postJson('/api/caja/cierres', ['fecha' => '2026-12-10', 'efectivo_contado' => 235000])->assertCreated();
});

it('RF-25 / S-122 / S-157: con ventas abiertas con ítems solo avisa y cierra; antes de la vigencia las sigue bloqueando', function () {
    // Antes de la vigencia: bloquea, como siempre.
    actuarComo(Rol::Mostrador);
    abrirVenta();
    $abierta = (int) App\Models\Venta::latest('id')->value('id');
    $this->postJson("/api/ventas/{$abierta}/escanear", ['codigo_barras' => unidadDe('RN-4410')->codigo_barras, 'metodo_captura' => 'escaneado'])->assertCreated();
    $this->postJson('/api/caja/cierres', ['fecha' => '2026-12-10', 'efectivo_contado' => 135000])->assertStatus(422)->assertJsonStructure(['ventas_abiertas']);
    expect(s157cDia())->not->toHaveKeys(['resultado_dia', 'comparativo_ventas', 'ventas_abiertas_con_items']);

    // Desde la vigencia: avisa (1 venta abierta con ítems) y deja cerrar.
    s157cActivar();
    actuarComo(Rol::Mostrador);
    expect(s157cDia()['ventas_abiertas_con_items'])->toBe(1);
    $this->getJson('/api/caja/dias/2026-12-10')->assertOk()->assertJsonCount(1, 'ventas_abiertas');
    $this->postJson('/api/caja/cierres', ['fecha' => '2026-12-10', 'efectivo_contado' => 135000])->assertCreated()
        ->assertJsonPath('ventas_abiertas_con_items', 0)->assertJsonPath('diferencia', '0.00');
});

it('RF-25 / S-54 / S-157 (h): el admin también cierra (queda su usuario) y reabre; el mostrador no reabre; logística 403', function () {
    s157cActivar();
    $admin = actuarComo(Rol::Admin);
    $id = $this->postJson('/api/caja/cierres', ['fecha' => '2026-12-10', 'efectivo_contado' => 135000])->assertCreated()
        ->assertJsonPath('usuario.id', $admin->id)->assertJsonPath('diferencia', '0.00')->json('id');
    expect(CierreCaja::findOrFail($id)->usuario_id)->toBe($admin->id);
    $this->postJson('/api/caja/cierres', ['fecha' => '2026-12-10', 'efectivo_contado' => 135000])->assertStatus(422); // ya cerrado

    actuarComo(Rol::Mostrador);
    $this->postJson("/api/caja/cierres/{$id}/reaperturas", ['motivo' => 'Quiero cambiarlo'])->assertForbidden();
    actuarComo(Rol::Admin);
    $this->postJson("/api/caja/cierres/{$id}/reaperturas", ['motivo' => 'Faltó un ingreso'])->assertCreated();
    $nuevo = actuarComo(Rol::Mostrador);
    $this->postJson('/api/caja/cierres', ['fecha' => '2026-12-10', 'efectivo_contado' => 135000])->assertCreated()->assertJsonPath('usuario.id', $nuevo->id);

    foreach ([Rol::Logistica, Rol::Contable] as $rol) {
        actuarComo($rol);
        $this->postJson('/api/caja/cierres', ['fecha' => '2026-12-09', 'efectivo_contado' => 0])->assertForbidden();
        $this->postJson("/api/caja/cierres/{$id}/reaperturas", ['motivo' => 'No puede'])->assertForbidden();
    }
});

it('RF-25 / S-157: un día anterior a la vigencia no trae resultado ni comparativo y su cierre no cambia', function () {
    Carbon::setTestNow('2026-12-09 15:00:00');
    actuarComo(Rol::Mostrador);
    $cierre = $this->postJson('/api/caja/cierres', ['fecha' => '2026-12-09', 'efectivo_contado' => 140000])->assertCreated()
        ->assertJsonMissingPath('resultado_dia')->assertJsonPath('diferencia', '5000.00')->json();

    Carbon::setTestNow('2026-12-10 15:00:00');
    s157cActivar();
    $vieja = $this->getJson('/api/caja/dias/2026-12-09')->assertOk()->json('resumen');
    expect($vieja)->not->toHaveKeys(['resultado_dia', 'comparativo_ventas'])->and($vieja['cuadre_por_registro'])->toBeFalse();
    $guardado = CierreCaja::findOrFail($cierre['id']);
    expect($guardado->efectivo_esperado)->toBe('135000.00')->and($guardado->diferencia)->toBe('5000.00');
});
