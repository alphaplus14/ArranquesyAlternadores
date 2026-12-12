<?php

use App\Enums\Rol;
use App\Models\Cliente;
use App\Models\Ingreso;
use App\Models\Referencia;
use Illuminate\Support\Facades\DB;

/** S-124 (RF-17, RF-18): documento de solo consulta para la modal de cartera, cuentas por pagar y vencimientos. */
beforeEach(function () {
    sembrarDemo();
    $this->cliente = Cliente::factory()->create(['plazo_dias' => 30]);
});

function compraACredito(): Ingreso
{
    $ingreso = ingresar(Referencia::query()->orderBy('id')->firstOrFail(), 2);
    DB::table('ingresos')->where('id', $ingreso->id)->update(['forma_pago' => 'credito', 'total' => 100000, 'vence_el' => '2030-01-01']);

    return $ingreso->refresh();
}

function filasEscritas(): array
{
    return collect(['ventas', 'venta_items', 'reversos', 'abonos_clientes', 'ingresos', 'pagos_proveedores', 'auditoria', 'movimientos_inventario'])
        ->mapWithKeys(fn ($t) => [$t => [DB::table($t)->count(), DB::table($t)->max('id')]])->all();
}

it('S-124: la venta trae total, pendiente tras los abonos e ítems; el contable no recibe ítems', function () {
    [$venta] = ventaCredito($this->cliente, [100000]);
    actuarComo(Rol::Mostrador);
    abonar($this->cliente, 30000, ['venta_id' => $venta])->assertCreated();
    $antes = filasEscritas();

    $this->getJson("/api/documentos/ventas/{$venta}")->assertOk()
        ->assertJsonPath('estado', 'vigente')
        ->assertJsonPath('total', '100000.00')
        ->assertJsonPath('pagado', '30000.00')
        ->assertJsonPath('pendiente', '70000.00')
        ->assertJsonPath('items.0.cantidad', 1)
        ->assertJsonPath('items.0.precio', '100000.00');

    actuarComo(Rol::Contable);
    $this->getJson("/api/documentos/ventas/{$venta}")->assertOk()->assertJsonPath('items', null)->assertJsonPath('pendiente', '70000.00');

    expect(filasEscritas())->toBe($antes);
});

it('S-124: la compra trae pendiente; el admin ve ítems y el contable no', function () {
    $ingreso = compraACredito();
    $antes = filasEscritas();

    actuarComo(Rol::Admin);
    $this->getJson("/api/documentos/ingresos/{$ingreso->id}")->assertOk()
        ->assertJsonPath('estado', 'vigente')
        ->assertJsonPath('total', '100000.00')
        ->assertJsonPath('pendiente', '100000.00')
        ->assertJsonPath('items.0.cantidad', 2);

    actuarComo(Rol::Contable);
    $this->getJson("/api/documentos/ingresos/{$ingreso->id}")->assertOk()->assertJsonPath('items', null);

    expect(filasEscritas())->toBe($antes);
});

it('S-124: permisos por rol y sin rutas de escritura', function (Rol $rol, int $venta, int $compra) {
    [$id] = ventaCredito($this->cliente, [50000]);
    $ingreso = compraACredito();
    actuarComo($rol);

    $this->getJson("/api/documentos/ventas/{$id}")->assertStatus($venta);
    $this->getJson("/api/documentos/ingresos/{$ingreso->id}")->assertStatus($compra);
    $this->postJson("/api/documentos/ventas/{$id}")->assertStatus(405);
})->with([
    'admin' => [Rol::Admin, 200, 200],
    'mostrador' => [Rol::Mostrador, 200, 403],
    'contable' => [Rol::Contable, 200, 200],
    'logística' => [Rol::Logistica, 403, 403],
]);

it('S-124: una venta abierta o de contado no se consulta por aquí', function () {
    [$abierta] = ventaCredito($this->cliente, [50000], cerrar: false);
    actuarComo(Rol::Contable);

    $this->getJson("/api/documentos/ventas/{$abierta}")->assertNotFound();
});
