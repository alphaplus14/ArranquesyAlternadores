<?php

use App\Enums\Rol;
use Illuminate\Support\Carbon;

/*
 * S-122 (RF-24 a RF-26): alerta de días sin cerrar. GET /api/caja/dias-pendientes lista los días ANTERIORES a
 * hoy (Bogotá) con movimientos de caja y sin cierre vigente. Es solo un aviso: no bloquea nada.
 * Hoy en las pruebas: lunes 30-nov-2026. El domingo es el 29 (y el 22).
 */

beforeEach(function () {
    sembrarDemo();
    referencia('RN-4410')->update(['precio_venta' => 50000]);
    ingresar(referencia('RN-4410'), 10);
    Carbon::setTestNow('2026-11-30 15:00:00'); // 10:00 en Bogotá
});

/** Movimiento de caja (gasto de 1.000) en una fecha, como mostrador. */
function s122Movimiento(string $fecha): void
{
    actuarComo(Rol::Mostrador);
    movimientoCaja('EMPRESA', 1000, extra: ['fecha' => $fecha])->assertCreated();
}

/** Abre (por si hace falta) y cierra un día con el efectivo contado dado, como mostrador. Devuelve el id del cierre. */
function s122Cerrar(string $fecha, int $contado = 135000): int
{
    actuarComo(Rol::Mostrador);

    return test()->postJson('/api/caja/cierres', ['fecha' => $fecha, 'efectivo_contado' => $contado, 'observacion' => 'prueba'])->assertCreated()->json('id');
}

/** Primer cierre del módulo (martes 24-nov, sin movimientos): sin él no hay desde dónde buscar. */
function s122PrimerCierre(): int
{
    actuarComo(Rol::Mostrador);
    abrirCaja('2026-11-24', 0);

    return s122Cerrar('2026-11-24');
}

function s122Pendientes(Rol $rol = Rol::Mostrador)
{
    actuarComo($rol);

    return test()->getJson('/api/caja/dias-pendientes');
}

it('S-122: un día con movimientos sin cerrar aparece, con su cantidad de movimientos', function () {
    s122PrimerCierre();
    s122Movimiento('2026-11-26');
    s122Movimiento('2026-11-26');
    s122Movimiento('2026-11-28');

    $r = s122Pendientes()->assertOk();

    expect($r->json('data'))->toBe([
        ['fecha' => '2026-11-26', 'movimientos' => 2, 'requiere_reabrir' => false],
        ['fecha' => '2026-11-28', 'movimientos' => 1, 'requiere_reabrir' => false],
    ]);
});

it('S-122: un día sin movimientos no cuenta, y un domingo sin movimientos tampoco', function () {
    s122PrimerCierre();
    s122Movimiento('2026-11-26'); // jueves con movimientos; el miércoles 25, el viernes 27 y el domingo 29 no tuvieron

    $fechas = collect(s122Pendientes()->assertOk()->json('data'))->pluck('fecha')->all();

    expect($fechas)->toBe(['2026-11-26']);
});

it('S-122: un domingo CON movimientos sí cuenta', function () {
    s122PrimerCierre();
    s122Movimiento('2026-11-29');

    $r = s122Pendientes()->assertOk();

    expect($r->json('data'))->toBe([['fecha' => '2026-11-29', 'movimientos' => 1, 'requiere_reabrir' => false]]);
});

it('S-122: hoy no cuenta aunque tenga movimientos', function () {
    s122PrimerCierre();
    s122Movimiento('2026-11-30');

    expect(s122Pendientes()->assertOk()->json('data'))->toBe([]);
});

it('S-122: al cerrar el pendiente la alerta desaparece (y el contador baja de uno en uno)', function () {
    s122PrimerCierre();
    s122Movimiento('2026-11-26');
    s122Movimiento('2026-11-28');
    expect(s122Pendientes()->json('data'))->toHaveCount(2);

    s122Cerrar('2026-11-26');
    expect(collect(s122Pendientes()->json('data'))->pluck('fecha')->all())->toBe(['2026-11-28']);

    s122Cerrar('2026-11-28');
    expect(s122Pendientes()->json('data'))->toBe([]);
});

it('S-122: un cierre reabierto por el admin y no vuelto a cerrar cuenta como pendiente; al cerrarlo de nuevo, no', function () {
    s122PrimerCierre();
    s122Movimiento('2026-11-26');
    $cierre = s122Cerrar('2026-11-26');
    expect(s122Pendientes()->json('data'))->toBe([]);

    actuarComo(Rol::Admin);
    $this->postJson("/api/caja/cierres/{$cierre}/reaperturas", ['motivo' => 'Recontar'])->assertCreated();
    expect(s122Pendientes(Rol::Admin)->json('data'))->toBe([['fecha' => '2026-11-26', 'movimientos' => 1, 'requiere_reabrir' => false]]);

    s122Cerrar('2026-11-26');
    expect(s122Pendientes()->json('data'))->toBe([]);
});

it('S-122: un domingo cerrado sin movimientos y luego reabierto no cuenta como pendiente', function () {
    // El domingo abre por arrastre del cierre del viernes: sin apertura registrada a mano ni movimientos.
    actuarComo(Rol::Mostrador);
    abrirCaja('2026-11-20', 0);
    s122Cerrar('2026-11-20');
    $domingo = s122Cerrar('2026-11-22');
    actuarComo(Rol::Admin);
    $this->postJson("/api/caja/cierres/{$domingo}/reaperturas", ['motivo' => 'Recontar'])->assertCreated();

    expect(s122Pendientes(Rol::Admin)->json('data'))->toBe([]);
});

it('S-122: un día anterior a un cierre posterior sigue pendiente y avisa que el admin debe reabrir antes', function () {
    s122PrimerCierre();
    s122Movimiento('2026-11-27');
    s122Movimiento('2026-11-28');
    s122Cerrar('2026-11-28'); // se cerró el 28 sin cerrar el 27

    expect(s122Pendientes()->json('data'))->toBe([['fecha' => '2026-11-27', 'movimientos' => 1, 'requiere_reabrir' => true]]);
});

it('S-122: sin ningún cierre todavía no hay días pendientes', function () {
    s122Movimiento('2026-11-26');

    expect(s122Pendientes()->assertOk()->json('data'))->toBe([]);
});

it('S-122: mostrador y admin lo consultan; logística y contable, 403', function () {
    s122PrimerCierre();

    s122Pendientes(Rol::Mostrador)->assertOk();
    s122Pendientes(Rol::Admin)->assertOk();
    s122Pendientes(Rol::Logistica)->assertForbidden();
    s122Pendientes(Rol::Contable)->assertForbidden();
});

it('S-122: con días pendientes no se bloquea ningún movimiento, venta ni cierre de hoy', function () {
    s122PrimerCierre();
    s122Movimiento('2026-11-26');
    s122Movimiento('2026-11-28');
    expect(s122Pendientes()->json('data'))->toHaveCount(2);

    actuarComo(Rol::Mostrador);
    // Un movimiento de caja de hoy.
    movimientoCaja('EMPRESA', 2000)->assertCreated();
    // Una venta de contado de hoy, escaneada y cerrada.
    $venta = abrirVenta();
    $this->postJson("/api/ventas/{$venta}/escanear", ['codigo_barras' => unidadDe('RN-4410')->codigo_barras, 'metodo_captura' => 'escaneado'])->assertCreated();
    cerrarVenta($venta)->assertOk();
    // Y el cierre de hoy.
    $this->postJson('/api/caja/cierres', ['fecha' => '2026-11-30', 'efectivo_contado' => 200000, 'observacion' => 'prueba'])->assertCreated();
});

it('S-122: una apertura registrada a mano cuenta como movimiento del día', function () {
    s122PrimerCierre();
    actuarComo(Rol::Mostrador);
    abrirCaja('2026-11-27', 5000);

    expect(s122Pendientes()->json('data'))->toBe([['fecha' => '2026-11-27', 'movimientos' => 1, 'requiere_reabrir' => false]]);
});
