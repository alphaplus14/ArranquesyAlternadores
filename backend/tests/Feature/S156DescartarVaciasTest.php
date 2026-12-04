<?php

use App\Enums\EstadoVenta;
use App\Enums\Rol;
use App\Models\Auditoria;
use App\Models\Cliente;
use App\Models\User;
use App\Models\Venta;

/*
 * RF-06 / RF-07 / RF-11 / S-156 (ajusta S-46; provisional): el mostrador descarta a mano SUS ventas abiertas sin ítems
 * vigentes. Mismo servicio y estado `descartada` que el comando; nada se borra.
 */

beforeEach(fn () => sembrarDemo());

/** Venta abierta vacía creada hace $dias días (con el servicio, como en S-46). */
function vaciaS156(User $usuario, int $dias = 1, \App\Enums\FormaPago $forma = \App\Enums\FormaPago::Contado, ?int $clienteId = null): Venta
{
    $venta = app(\App\Services\VentaService::class)->abrir($usuario, $forma, $clienteId);
    if ($dias > 0) {
        \Illuminate\Support\Facades\DB::table('ventas')->where('id', $venta->id)->update(['created_at' => now()->subDays($dias)]);
    }

    return $venta->refresh();
}

/** Venta abierta con un ítem de la referencia; con $anular, el ítem se quita (queda vacía). */
function conItemsS156(User $usuario, string $codigo = 'RN-4410', int $dias = 1, bool $anular = false): Venta
{
    $venta = vaciaS156($usuario, $dias);
    app(\App\Services\VentaService::class)->escanear($venta, unidadDe($codigo)->codigo_barras, \App\Enums\MetodoCaptura::Escaneado, $usuario);
    if ($anular) {
        app(\App\Services\ReversoService::class)->reversar($venta, \App\Enums\TipoReverso::Anulacion, 'Prueba S-156', null, $usuario);
    }

    return $venta->refresh();
}

it('RF-06 / RF-11 / S-156: descarta solo las vacías propias (también las de hoy), con su auditoría; la que tiene ítems no se toca', function () {
    $yo = actuarComo(Rol::Mostrador);
    $otro = User::factory()->rol(Rol::Mostrador)->create();
    $vacia1 = vaciaS156($yo, 0);
    $vacia2 = vaciaS156($yo, 1);
    $conItems = conItemsS156($yo, 'RN-4410', 0);
    $ajena = vaciaS156($otro, 1);

    $this->postJson('/api/ventas/descartar-vacias')->assertOk()->assertExactJson(['descartadas' => 2]);

    expect($vacia1->refresh()->estado)->toBe(EstadoVenta::Descartada)
        ->and($vacia2->refresh()->estado)->toBe(EstadoVenta::Descartada)
        ->and($vacia1->descartada_por)->toBe($yo->id)
        ->and($vacia1->descartada_at)->not->toBeNull()
        ->and($conItems->refresh()->estado)->toBe(EstadoVenta::Abierta)
        ->and($ajena->refresh()->estado)->toBe(EstadoVenta::Abierta)
        ->and(Venta::count())->toBe(4); // nada se borra
    // RF-11: quién, cuándo y cuántas (una fila por venta, todas con su usuario).
    $filas = Auditoria::where('tabla', 'ventas')->where('campo', 'estado')->where('valor_nuevo', 'descartada')->get();
    expect($filas)->toHaveCount(2)->and($filas->pluck('usuario_id')->unique()->all())->toBe([$yo->id])
        ->and($filas->pluck('registro_id')->sort()->values()->all())->toBe(collect([$vacia1->id, $vacia2->id])->sort()->values()->all());
});

it('RF-06 / RF-07 / S-156: una venta cuyos ítems se quitaron todos cuenta como vacía; una cerrada no se toca', function () {
    $yo = actuarComo(Rol::Mostrador);
    $anulada = conItemsS156($yo, 'RN-4410', 0, true);
    $conItems = conItemsS156($yo, 'RN-4410', 0);
    $cerrada = conItemsS156($yo, 'RN-4410', 0);
    cerrarVenta($cerrada->id);

    $this->postJson('/api/ventas/descartar-vacias')->assertOk()->assertExactJson(['descartadas' => 1]);

    expect($anulada->refresh()->estado)->toBe(EstadoVenta::Descartada)
        ->and($conItems->refresh()->estado)->toBe(EstadoVenta::Abierta)
        ->and($cerrada->refresh()->estado)->toBe(EstadoVenta::Cerrada);
});

it('RF-06 / RF-11 / S-156: sin vacías responde 0 y no escribe nada; lo descartado sigue fuera de saldos e informes', function () {
    $yo = actuarComo(Rol::Mostrador);
    $cliente = Cliente::factory()->create();
    $conItems = conItemsS156($yo, 'RN-4410', 0);
    $this->postJson('/api/ventas/descartar-vacias')->assertOk()->assertExactJson(['descartadas' => 0]);
    expect(Auditoria::where('valor_nuevo', 'descartada')->count())->toBe(0);

    $vacia = vaciaS156($yo, 0, \App\Enums\FormaPago::Credito, $cliente->id);
    $this->postJson('/api/ventas/descartar-vacias')->assertOk()->assertExactJson(['descartadas' => 1]);
    expect($vacia->refresh()->estado)->toBe(EstadoVenta::Descartada);
    $this->artisan('inventario:recalcular')->assertSuccessful();

    actuarComo(Rol::Admin);
    $this->getJson('/api/panel/resumen?refrescar=1')->assertOk(); // el panel no cuenta descartadas
    expect(Venta::where('estado', EstadoVenta::Descartada)->count())->toBe(1);
    $this->assertDatabaseMissing('ventas', ['id' => $conItems->id, 'estado' => 'descartada']);
});

it('RF-06 / S-156: el comando y el descarte automático al abrir otra venta siguen funcionando', function () {
    $yo = actuarComo(Rol::Mostrador);
    vaciaS156($yo, 2);
    $this->artisan('ventas:descartar-vacias')->assertSuccessful();
    expect(Venta::where('estado', EstadoVenta::Descartada)->count())->toBe(1);
    expect(Auditoria::where('valor_nuevo', 'descartada')->value('usuario_id'))->toBeNull(); // automático: usuario NULL

    $vieja = vaciaS156($yo, 2);
    app(\App\Services\VentaService::class)->descartarVacias($yo); // lo que dispara abrir otra: sin actor
    expect($vieja->refresh()->estado)->toBe(EstadoVenta::Descartada)->and($vieja->descartada_por)->toBeNull();
});

it('RF-06 / S-156 / S-43: admin y logística reciben 403 y no hay ruta DELETE', function () {
    $yo = actuarComo(Rol::Mostrador);
    $vacia = vaciaS156($yo, 1);
    foreach ([Rol::Admin, Rol::Logistica, Rol::Contable] as $rol) {
        actuarComo($rol);
        $this->postJson('/api/ventas/descartar-vacias')->assertForbidden();
    }
    expect($vacia->refresh()->estado)->toBe(EstadoVenta::Abierta);
    $borrables = collect(\Illuminate\Support\Facades\Route::getRoutes()->getRoutes())->filter(fn ($r) => in_array('DELETE', $r->methods(), true))->map(fn ($r) => $r->uri());
    expect($borrables->filter(fn ($u) => str_contains($u, 'ventas'))->all())->toBe([]);
});
