<?php

use App\Enums\Rol;
use App\Models\Reverso;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Route;

/*
 * S-152 (RF-07, RF-11; regla 8; provisional): quitar un ítem de una venta ABIERTA es una corrección de captura.
 * No se borra nada: el reverso se guarda marcado, con motivo opcional, y ningún informe lo cuenta como devolución.
 */

beforeEach(function () {
    Carbon::setTestNow('2026-12-10 15:00:00');
    sembrarDemo();
});

afterEach(fn () => Carbon::setTestNow());

/** Abre una venta y escanea una unidad de la referencia. Devuelve [ventaId, itemId]. */
function s152Escanear(string $codigo): array
{
    $ventaId = abrirVenta();
    $itemId = test()->postJson("/api/ventas/{$ventaId}/escanear", ['codigo_barras' => unidadDe($codigo)->codigo_barras, 'metodo_captura' => 'escaneado'])->json('venta_item_id');

    return [$ventaId, $itemId];
}

it('RF-07 / S-152: quitar sin motivo de una venta abierta guarda el reverso marcado, devuelve la unidad y el inventario cuadra', function () {
    actuarComo(Rol::Mostrador);
    [$ventaId, $itemId] = s152Escanear('RN-4410');
    expect(referencia('RN-4410')->existencia)->toBe(1);

    $r = $this->postJson("/api/ventas/{$ventaId}/reversos", ['tipo' => 'anulacion', 'venta_item_id' => $itemId])->assertOk();

    $r->assertJsonPath('reversos.0.es_correccion_captura', true)->assertJsonPath('reversos.0.motivo', 'Corrección de captura');
    expect(referencia('RN-4410')->existencia)->toBe(2)
        ->and(Reverso::where('venta_id', $ventaId)->value('es_correccion_captura'))->toBeTrue();
    $this->assertDatabaseHas('movimientos_inventario', ['tipo' => 'reverso', 'origen_type' => 'reverso']);
    $this->artisan('inventario:recalcular')->assertSuccessful();
});

it('RF-07 / S-152: con motivo escrito en una venta abierta lo conserva, y sigue siendo corrección', function () {
    actuarComo(Rol::Mostrador);
    [$ventaId, $itemId] = s152Escanear('RN-4410');

    $this->postJson("/api/ventas/{$ventaId}/reversos", ['tipo' => 'anulacion', 'motivo' => 'Escaneé la pieza equivocada', 'venta_item_id' => $itemId])
        ->assertOk()->assertJsonPath('reversos.0.motivo', 'Escaneé la pieza equivocada')->assertJsonPath('reversos.0.es_correccion_captura', true);
});

it('RF-07 / S-152: la corrección no cuenta como devolución en informes, caja ni panel', function () {
    actuarComo(Rol::Mostrador);
    [$ventaId, $itemId] = s152Escanear('RN-4410');
    $this->postJson("/api/ventas/{$ventaId}/reversos", ['tipo' => 'anulacion', 'venta_item_id' => $itemId])->assertOk();

    actuarComo(Rol::Contable);
    $inf = $this->getJson('/api/contable/informes/devoluciones?desde=2026-12-01&hasta=2026-12-31')->assertOk();
    expect($inf->json('data'))->toBe([])->and($inf->json('resumen.valor'))->toBe('0.00')->and($inf->json('resumen.unidades'))->toBe(0);

    actuarComo(Rol::Admin);
    $control = $this->getJson('/api/panel/control?desde=2026-12-01&hasta=2026-12-31&refrescar=1')->assertOk();
    expect($control->json('reversos.anulacion'))->toBe(['reversos' => 0, 'items' => 0, 'valor' => '0.00'])
        ->and($control->json('reversos.devolucion.reversos'))->toBe(0);
    $caja = $this->getJson('/api/caja/dias/2026-12-10')->assertOk()->json('resumen');
    expect($caja['total_ingreso_dia'])->toBe('0.00'); // no vendió nada: la corrección no mueve efectivo
});

it('RF-07 / S-152: una devolución de venta cerrada sin motivo da 422 y con motivo sí cuenta como devolución', function () {
    actuarComo(Rol::Mostrador);
    [$ventaId] = s152Escanear('RN-4410');
    cerrarVenta($ventaId);

    $this->postJson("/api/ventas/{$ventaId}/reversos", ['tipo' => 'devolucion'])->assertUnprocessable()->assertJsonValidationErrors('motivo');
    expect(Reverso::count())->toBe(0);

    $this->postJson("/api/ventas/{$ventaId}/reversos", ['tipo' => 'devolucion', 'motivo' => 'Producto defectuoso'])
        ->assertOk()->assertJsonPath('reversos.0.es_correccion_captura', false);
    actuarComo(Rol::Admin);
    expect($this->getJson('/api/panel/control?desde=2026-12-01&hasta=2026-12-31&refrescar=1')->json('reversos.devolucion.reversos'))->toBe(1);
});

it('RF-07 / S-152: no hay rutas DELETE de ventas ni de reversos', function () {
    $borrables = collect(Route::getRoutes()->getRoutes())->filter(fn ($r) => in_array('DELETE', $r->methods(), true))->map(fn ($r) => $r->uri());
    expect($borrables->filter(fn ($u) => str_contains($u, 'ventas') || str_contains($u, 'reversos'))->all())->toBe([]);
});

it('RF-21 / S-152: el movimiento de inventario existe y se etiqueta «Corrección de captura» para logística y admin; el mostrador no lo ve', function () {
    actuarComo(Rol::Mostrador);
    [$ventaId, $itemId] = s152Escanear('RN-4410');
    $this->postJson("/api/ventas/{$ventaId}/reversos", ['tipo' => 'anulacion', 'venta_item_id' => $itemId])->assertOk();
    $this->getJson('/api/movimientos-inventario')->assertForbidden();

    foreach ([Rol::Logistica, Rol::Admin] as $rol) {
        actuarComo($rol);
        $etiquetas = collect($this->getJson('/api/movimientos-inventario?tipo=reverso')->assertOk()->json('data'))->pluck('origen.etiqueta');
        expect($etiquetas->all())->toContain("Corrección de captura de Venta #{$ventaId}");
    }
});

/* ───── S-153 (RF-06, RF-07, RF-11): «Quitar todas» de una fila agrupada: todas o ninguna ───── */

/** Escanea dos unidades de la misma referencia en una venta nueva. Devuelve [ventaId, [itemId, itemId]]. */
function s153DosUnidades(): array
{
    $ventaId = abrirVenta();
    $items = [];
    foreach (\App\Models\Unidad::where('referencia_id', referencia('RN-4410')->id)->where('estado', 'disponible')->orderBy('id')->limit(2)->get() as $u) {
        $items[] = test()->postJson("/api/ventas/{$ventaId}/escanear", ['codigo_barras' => $u->codigo_barras, 'metodo_captura' => 'escaneado'])->json('venta_item_id');
    }

    return [$ventaId, $items];
}

it('RF-06 / RF-07 / RF-11 / S-153: quitar varias unidades crea un reverso por unidad, devuelve todas y el inventario cuadra', function () {
    actuarComo(Rol::Mostrador);
    [$ventaId, $items] = s153DosUnidades();
    expect($items)->toHaveCount(2)->and(referencia('RN-4410')->existencia)->toBe(0);

    $r = $this->postJson("/api/ventas/{$ventaId}/quitar-items", ['venta_item_ids' => $items])->assertOk();

    expect(Reverso::where('venta_id', $ventaId)->count())->toBe(2)
        ->and(Reverso::where('venta_id', $ventaId)->where('es_correccion_captura', true)->count())->toBe(2)
        ->and(referencia('RN-4410')->existencia)->toBe(2)
        ->and(collect($r->json('items'))->pluck('reverso_id')->filter()->count())->toBe(2)
        ->and(\Illuminate\Support\Facades\DB::table('movimientos_inventario')->where('tipo', 'reverso')->count())->toBe(2);
    $this->artisan('inventario:recalcular')->assertSuccessful();
});

it('RF-06 / RF-07 / RF-11 / S-153: si una unidad no es de la venta o ya se quitó, no se quita ninguna', function () {
    actuarComo(Rol::Mostrador);
    [$ventaId, $items] = s153DosUnidades();
    $this->postJson("/api/ventas/{$ventaId}/quitar-items", ['venta_item_ids' => [$items[0]]])->assertOk();
    $antes = [Reverso::count(), referencia('RN-4410')->existencia];

    $this->postJson("/api/ventas/{$ventaId}/quitar-items", ['venta_item_ids' => [$items[1], $items[0]]])->assertUnprocessable(); // la primera ya se quitó
    $this->postJson("/api/ventas/{$ventaId}/quitar-items", ['venta_item_ids' => [$items[1], 999999]])->assertUnprocessable();

    expect([Reverso::count(), referencia('RN-4410')->existencia])->toBe($antes);
    $this->artisan('inventario:recalcular')->assertSuccessful();
});

it('RF-06 / RF-07 / S-153: solo en una venta abierta, solo el mostrador y sin ruta DELETE', function () {
    actuarComo(Rol::Mostrador);
    [$ventaId, $items] = s153DosUnidades();
    cerrarVenta($ventaId);
    $this->postJson("/api/ventas/{$ventaId}/quitar-items", ['venta_item_ids' => $items])->assertUnprocessable();
    $this->postJson("/api/ventas/{$ventaId}/quitar-items", ['venta_item_ids' => []])->assertUnprocessable();
    expect(Reverso::count())->toBe(0);

    actuarComo(Rol::Logistica);
    $this->postJson("/api/ventas/{$ventaId}/quitar-items", ['venta_item_ids' => $items])->assertForbidden();
    $borrables = collect(Route::getRoutes()->getRoutes())->filter(fn ($r) => in_array('DELETE', $r->methods(), true))->map(fn ($r) => $r->uri());
    expect($borrables->filter(fn ($u) => str_contains($u, 'quitar-items') || str_contains($u, 'ventas'))->all())->toBe([]);
});
