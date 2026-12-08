<?php

use App\Enums\Rol;
use App\Models\Auditoria;
use App\Models\CierreCaja;
use App\Models\Configuracion;
use App\Models\Venta;
use App\Models\VentaPago;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

/*
 * RF-24 / RF-25 / RF-26 / S-157 (provisional): vigencia del cuadre por registro. Desde la fecha, la venta de contado
 * deja de afectar el efectivo y las cuentas; antes, todo se calcula exactamente como siempre. Hoy en las pruebas:
 * jueves 10-dic-2026, 10:00 en Bogotá. Base 135.000.
 */

beforeEach(function () {
    sembrarDemo();
    Carbon::setTestNow('2026-12-10 15:00:00');
    // S-164: estas pruebas verifican la fórmula de S-162/S-163; la meta sin recaudos rige desde una fecha futura.
    DB::table('configuraciones')->where('clave', 'caja.meta_sin_recaudos_desde')->update(['valor' => '2099-01-01']);
    config(['caja.base' => 135000]);
    ingresar(referencia('RN-4410'), 10); // unidades de sobra para vender
});

afterEach(fn () => Carbon::setTestNow());

/** El admin fija la vigencia y vuelve a la sesión que había. */
function s157Vigencia(?string $desde)
{
    $anterior = auth()->user();
    actuarComo(Rol::Admin);
    $r = test()->putJson('/api/configuracion/cuadre-por-registro', ['desde' => $desde]);
    if ($anterior) {
        test()->actingAs($anterior);
    }

    return $r;
}

/** Precio de venta de RN-4410 (con IVA incluido), en pesos enteros. */
function s157Precio(): int
{
    return (int) referencia('RN-4410')->precio_venta;
}

/** Pesos enteros como los devuelve la API (2 decimales). */
function s157M(int $pesos): string
{
    return number_format($pesos, 2, '.', '');
}

/** Venta de contado con N unidades de RN-4410, sin cerrar. Deja al mostrador en sesión. */
function s157VentaAbierta(int $unidades = 1): array
{
    actuarComo(Rol::Mostrador);
    $id = abrirVenta();
    $items = [];
    for ($i = 0; $i < $unidades; $i++) {
        $items[] = test()->postJson("/api/ventas/{$id}/escanear", ['codigo_barras' => unidadDe('RN-4410')->codigo_barras, 'metodo_captura' => 'escaneado'])->assertCreated()->json('venta_item_id');
    }

    return [$id, $items];
}

function s157Dia(string $fecha = '2026-12-10'): array
{
    return test()->getJson("/api/caja/dias/{$fecha}")->assertOk()->json('resumen');
}

it('RF-24 / RF-25 / S-157 (a): antes de la vigencia todo igual: el contado exige pagos exactos y suma al efectivo esperado', function () {
    [$id] = s157VentaAbierta(2);
    $p = s157Precio();

    cerrarVenta($id, [])->assertStatus(422)->assertJsonPath('campo', 'pagos');
    expect(s157Dia())->toMatchArray(['cuadre_por_registro' => false, 'efectivo_neto_dia' => '0.00']);

    cerrarVenta($id)->assertOk(); // pago exacto en efectivo
    expect(VentaPago::where('venta_id', $id)->count())->toBe(1)
        ->and(s157Dia())->toMatchArray(['efectivo_neto_dia' => s157M(2 * $p), 'efectivo_esperado' => s157M(135000 + 2 * $p), 'total_ingreso_dia' => s157M(2 * $p)]);

    // Con la vigencia en el FUTURO tampoco cambia hoy.
    s157Vigencia('2026-12-11')->assertOk();
    [$otra] = s157VentaAbierta(1);
    cerrarVenta($otra, [])->assertStatus(422);
    expect(s157Dia()['cuadre_por_registro'])->toBeFalse();
});

it('RF-24 / RF-25 / S-157 (b): desde la vigencia el contado cierra sin pagos, sin efecto en efectivo y con efecto en total_ingreso_dia', function () {
    s157Vigencia('2026-12-10')->assertOk()->assertJsonPath('desde', '2026-12-10')->assertJsonPath('activo_hoy', true);
    [$id] = s157VentaAbierta(2);
    $p = s157Precio();

    cerrarVenta($id, [])->assertOk()->assertJsonPath('estado', 'cerrada');
    expect(VentaPago::where('venta_id', $id)->count())->toBe(0);

    $dia = s157Dia();
    expect($dia)->toMatchArray([
        'cuadre_por_registro' => true,
        'cuadre_por_registro_desde' => '2026-12-10',
        'ventas_contado' => s157M(2 * $p),
        'total_ingreso_dia' => '0.00',          // S-163: la meta cuenta el dinero recibido; la venta escaneada no suma
        'efectivo_pendiente' => true,           // sin contado solo se conoce la parte por cuentas
        'efectivo_neto_dia' => '0.00',        // pero la caja no
        'efectivo_esperado' => '135000.00',
    ]);
    foreach ($dia['cuentas'] as $c) {
        expect($c['neto'])->toBe('0.00');     // ni ninguna cuenta
    }

    // Si un cliente viejo manda pagos, se ignoran: no se crean.
    [$otra] = s157VentaAbierta(1);
    cerrarVenta($otra, [['cuenta_pago_id' => cuentaBanco()->id, 'valor' => '50000']])->assertOk();
    expect(VentaPago::count())->toBe(0)->and(s157Dia()['total_ingreso_dia'])->toBe('0.00'); // S-163: las ventas escaneadas no suman a la meta

    // El crédito sigue igual: sin pagos y a la cartera.
    $cliente = App\Models\Cliente::factory()->create();
    [$credito] = ventaCredito($cliente, [70000]);
    expect(Venta::find($credito)->estado->value)->toBe('cerrada')
        ->and(s157Dia())->toMatchArray(['ventas_credito' => '70000.00', 'total_ingreso_dia' => '0.00', 'efectivo_neto_dia' => '0.00']);
});

it('RF-26 / RF-07 / S-157 (f): la devolución de contado no mueve la caja; un egreso «DEVOLUCION» sí (S-160)', function () {
    s157Vigencia('2026-12-10')->assertOk();
    [$id, $items] = s157VentaAbierta(2);
    $p = s157Precio();
    cerrarVenta($id, [])->assertOk();
    expect(s157Dia()['efectivo_esperado'])->toBe('135000.00');

    $this->postJson("/api/ventas/{$id}/reversos", ['tipo' => 'devolucion', 'motivo' => 'No era el modelo', 'venta_item_id' => $items[0]])->assertOk();

    $dia = s157Dia();
    expect($dia)->toMatchArray(['efectivo_neto_dia' => '0.00', 'efectivo_esperado' => '135000.00', 'devoluciones' => s157M($p)])
        ->and($dia['total_ingreso_dia'])->toBe('0.00'); // S-163: la meta ya no se basa en las ventas descargadas (ni sus devoluciones)

    // Si se devolvió dinero, se registra a mano como egreso en efectivo.
    $categoria = categoriaCaja('DEVOLUCION');
    expect($categoria->grupo->value)->toBe('vario');
    movimientoCaja('DEVOLUCION', $p)->assertCreated();
    expect(s157Dia())->toMatchArray(['efectivo_neto_dia' => s157M(-$p), 'efectivo_esperado' => s157M(135000 - $p)]);
});

it('RF-25 / S-157 (j): la vigencia solo la cambia el admin, queda auditada y no admite fechas pasadas', function () {
    foreach ([Rol::Mostrador, Rol::Logistica, Rol::Contable] as $rol) {
        actuarComo($rol);
        $this->putJson('/api/configuracion/cuadre-por-registro', ['desde' => '2026-12-11'])->assertForbidden();
    }
    actuarComo(Rol::Admin);
    $this->putJson('/api/configuracion/cuadre-por-registro', ['desde' => '2026-12-09'])->assertStatus(422); // pasada
    $this->putJson('/api/configuracion/cuadre-por-registro', ['desde' => 'ayer'])->assertStatus(422);
    $this->putJson('/api/configuracion/cuadre-por-registro', [])->assertStatus(422);
    expect(Configuracion::where('clave', 'caja.cuadre_por_registro_desde')->value('valor'))->toBeNull();

    $this->putJson('/api/configuracion/cuadre-por-registro', ['desde' => '2026-12-14'])->assertOk()->assertJsonPath('desde', '2026-12-14')->assertJsonPath('activo_hoy', false);
    $this->putJson('/api/configuracion/cuadre-por-registro', ['desde' => '2026-12-11'])->assertOk(); // una futura se puede mover
    $this->putJson('/api/configuracion/cuadre-por-registro', ['desde' => null])->assertOk()->assertJsonPath('desde', null); // o quitar

    $config = Configuracion::where('clave', 'caja.cuadre_por_registro_desde')->firstOrFail();
    $cambios = Auditoria::where('tabla', 'configuraciones')->where('registro_id', $config->id)->where('campo', 'valor')->orderBy('id')->get();
    expect($cambios->map(fn ($a) => [$a->valor_anterior, $a->valor_nuevo])->all())->toBe([[null, '2026-12-14'], ['2026-12-14', '2026-12-11'], ['2026-12-11', null]])
        ->and($cambios->pluck('usuario_id')->unique()->all())->toBe([auth()->id()]);

    // Mostrador y admin la leen; logística no.
    actuarComo(Rol::Mostrador);
    $this->getJson('/api/configuracion/cuadre-por-registro')->assertOk()->assertJsonPath('desde', null);
    actuarComo(Rol::Logistica);
    $this->getJson('/api/configuracion/cuadre-por-registro')->assertForbidden();
});

it('RF-25 / S-157 (j2): una vigencia que ya rige no se cambia ni se desactiva (movería días ya cuadrados)', function () {
    s157Vigencia('2026-12-10')->assertOk();
    s157Vigencia('2026-12-20')->assertStatus(422)->assertJsonPath('campo', 'desde');
    s157Vigencia(null)->assertStatus(422);
    expect(app(App\Services\CajaService::class)->cuadrePorRegistroDesde())->toBe('2026-12-10');
});

it('RF-25 / S-157 (k): los días anteriores a la vigencia y sus cierres no cambian de valor', function () {
    // Ayer (9-dic): venta de contado con pagos y cierre del día.
    Carbon::setTestNow('2026-12-09 15:00:00');
    [$id] = s157VentaAbierta(2);
    $p = s157Precio();
    cerrarVenta($id)->assertOk();
    $antes = s157Dia('2026-12-09');
    expect($antes['efectivo_neto_dia'])->toBe(s157M(2 * $p));
    $cierre = $this->postJson('/api/caja/cierres', ['fecha' => '2026-12-09', 'efectivo_contado' => 135000 + 2 * $p])->assertCreated()->json();

    $sinVigencia = fn (array $dia) => Illuminate\Support\Arr::except($dia, ['cuadre_por_registro_desde']); // lo único que cambia al activarla
    $antes = $sinVigencia(s157Dia('2026-12-09')); // ya cerrado

    // Hoy se activa el cuadre por registro y se vende de contado sin pagos.
    Carbon::setTestNow('2026-12-10 15:00:00');
    s157Vigencia('2026-12-10')->assertOk();
    [$hoy] = s157VentaAbierta(1);
    cerrarVenta($hoy, [])->assertOk();

    expect($sinVigencia(s157Dia('2026-12-09')))->toEqual($antes) // idéntico al de antes de activar la vigencia
        ->and(s157Dia('2026-12-09')['efectivo_neto_dia'])->toBe(s157M(2 * $p))
        ->and(s157Dia('2026-12-09')['cuadre_por_registro'])->toBeFalse()
        ->and(s157Dia('2026-12-10')['cuadre_por_registro'])->toBeTrue();
    $guardado = CierreCaja::findOrFail($cierre['id']);
    expect($guardado->efectivo_esperado)->toBe(s157M(135000 + 2 * $p))->and($guardado->diferencia)->toBe('0.00');
    // El mes también calcula cada día con su modo: el 9 conserva su efectivo; el 10 queda en 0.
    actuarComo(Rol::Admin);
    $mes = collect($this->getJson('/api/caja/meses/2026-12')->assertOk()->json('dias'))->keyBy('fecha');
    expect($mes['2026-12-09']['efectivo_neto_dia'])->toBe(s157M(2 * $p))->and($mes['2026-12-10']['efectivo_neto_dia'])->toBe('0.00')
        ->and($mes['2026-12-10']['total_ingreso_dia'])->toBe('0.00'); // S-163: sin cierre, solo lo recibido por cuentas
});
