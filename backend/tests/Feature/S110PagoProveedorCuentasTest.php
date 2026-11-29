<?php

use App\Enums\Rol;
use App\Models\CuentaPago;
use App\Models\PagoProveedor;
use App\Support\RangoFechas;
use Illuminate\Support\Facades\DB;

/*
 * S-110 (provisional; RF-17, RF-24, RF-29; ajusta S-48 y S-79): a un proveedor solo se le paga desde
 * las cuentas habilitadas (`paga_proveedores`): Efectivo, Bancolombia y Caja Social. Lo anterior no
 * se toca: un pago viejo con otra cuenta se sigue leyendo y anulando.
 */

beforeEach(fn () => sembrarDemo());

function s110Cuenta(string $nombre): CuentaPago
{
    return CuentaPago::where('nombre', $nombre)->firstOrFail();
}

/** Factura a crédito de 500.000 del proveedor de RN-4410. */
function s110Factura(): array
{
    $ref = referencia('RN-4410');

    return [$ref->proveedor_id, compra($ref, 1, 500000, aCredito())->id];
}

it('S-110: se paga desde Efectivo, Bancolombia y Caja Social con su medio', function () {
    [$proveedor, $factura] = s110Factura();
    actuarComo(Rol::Contable);

    foreach (['Efectivo', 'Bancolombia', 'Caja Social'] as $nombre) {
        $cuenta = s110Cuenta($nombre);
        pagar($proveedor, 1000, ['ingreso_id' => $factura, 'cuenta_pago_id' => $cuenta->id])->assertCreated()
            ->assertJsonPath('medio', $cuenta->tipo->medio());
    }

    expect(PagoProveedor::count())->toBe(3);
});

it('S-110: Nequi, Datáfono o una cuenta inactiva responden 422 en cuenta_pago_id y no crean el pago', function () {
    [$proveedor, $factura] = s110Factura();
    $inactiva = tap(s110Cuenta('Caja Social'))->update(['activa' => false]);
    actuarComo(Rol::Contable);

    foreach ([s110Cuenta('Nequi'), s110Cuenta('Datáfono'), $inactiva] as $cuenta) {
        pagar($proveedor, 1000, ['ingreso_id' => $factura, 'cuenta_pago_id' => $cuenta->id])
            ->assertUnprocessable()->assertJsonValidationErrors(['cuenta_pago_id']);
    }

    expect(PagoProveedor::count())->toBe(0);
});

it('S-110: la segunda barrera del servicio rechaza una cuenta no habilitada', function () {
    [$proveedor, $factura] = s110Factura();
    $usuario = actuarComo(Rol::Contable);

    expect(fn () => app(\App\Services\PagoService::class)->registrar(
        \App\Models\Proveedor::findOrFail($proveedor),
        ['valor' => 1000, 'cuenta_pago_id' => s110Cuenta('Nequi')->id, 'ingreso_id' => $factura],
        $usuario,
    ))->toThrow(\App\Exceptions\ReglaInventarioException::class, 'Esa cuenta no se usa para pagar a proveedores');
});

it('S-110: logística y mostrador reciben 403 al pagar', function (Rol $rol) {
    [$proveedor, $factura] = s110Factura();
    actuarComo($rol);

    pagar($proveedor, 1000, ['ingreso_id' => $factura])->assertForbidden();
})->with([Rol::Logistica, Rol::Mostrador]);

it('S-110: un pago viejo hecho con Nequi se sigue anulando', function () {
    [$proveedor] = s110Factura();
    $pago = pagoHistorico($proveedor, 1000, null, s110Cuenta('Nequi'));
    actuarComo(Rol::Admin);

    $this->postJson("/api/pagos/{$pago->id}/anulaciones", ['motivo' => 'Pago viejo mal registrado'])->assertCreated();
});

it('S-110: GET ?para=pago_proveedor devuelve solo las tres activas en orden; otro valor da 422', function () {
    actuarComo(Rol::Contable);

    $this->getJson('/api/cuentas-pago?para=pago_proveedor')->assertOk()
        ->assertJsonPath('data.0.nombre', 'Efectivo')
        ->assertJsonPath('data.0.paga_proveedores', true)
        ->assertJsonCount(3, 'data')
        ->assertJsonPath('data.1.nombre', 'Bancolombia')
        ->assertJsonPath('data.2.nombre', 'Caja Social');
    $this->getJson('/api/cuentas-pago?para=otro')->assertUnprocessable();

    // Sin filtro siguen llegando todas las activas (abonos de clientes no cambian).
    expect(count($this->getJson('/api/cuentas-pago')->assertOk()->json('data')))->toBeGreaterThan(3);
});

it('S-110: el admin no puede habilitar una billetera ni dejar sin cuentas habilitadas', function () {
    actuarComo(Rol::Admin);

    $this->putJson('/api/cuentas-pago/'.s110Cuenta('Nequi')->id, ['paga_proveedores' => true])
        ->assertUnprocessable()->assertJsonPath('campo', 'paga_proveedores');
    $this->postJson('/api/cuentas-pago', ['nombre' => 'Nueva billetera', 'tipo' => 'billetera', 'paga_proveedores' => true])
        ->assertUnprocessable();

    // Quitar el flag de dos deja una; de la última, 422. Desactivar la última, también.
    $this->putJson('/api/cuentas-pago/'.s110Cuenta('Bancolombia')->id, ['paga_proveedores' => false])->assertOk();
    $this->putJson('/api/cuentas-pago/'.s110Cuenta('Caja Social')->id, ['activa' => false])->assertOk();
    $this->putJson('/api/cuentas-pago/'.cuentaEfectivo()->id, ['paga_proveedores' => false])
        ->assertUnprocessable()->assertJsonPath('campo', 'paga_proveedores');
    $this->putJson('/api/cuentas-pago/'.cuentaBanco()->id, ['paga_proveedores' => true])->assertOk();
});

it('S-110: el cambio del flag queda en la auditoría', function () {
    $admin = actuarComo(Rol::Admin);
    $cuenta = s110Cuenta('Caja Social');
    $this->putJson("/api/cuentas-pago/{$cuenta->id}", ['paga_proveedores' => false])->assertOk();

    $fila = DB::table('auditoria')->where('campo', 'paga_proveedores')->where('registro_id', $cuenta->id)->first();
    expect($fila)->not->toBeNull()->and($fila->usuario_id)->toBe($admin->id);
});

it('S-110: la migración marca efectivo, Bancolombia y Caja Social y deja el resto en falso', function () {
    DB::table('cuentas_pago')->update(['paga_proveedores' => false]);
    $migracion = require database_path('migrations/2026_12_14_000100_cuentas_pago_paga_proveedores.php');
    $migracion->marcarExistentes();

    $marcadas = CuentaPago::where('paga_proveedores', true)->orderBy('id')->pluck('nombre')->all();
    expect($marcadas)->toEqualCanonicalizing(['Efectivo', 'Bancolombia', 'Caja Social']);
});

it('S-110: un pago por Caja Social no cambia el efectivo esperado y uno en efectivo sí', function () {
    [$proveedor, $factura] = s110Factura();
    actuarComo(Rol::Admin);
    $hoy = RangoFechas::hoy();
    abrirCaja($hoy, 100000);
    $esperado = fn () => test()->getJson("/api/caja/dias/{$hoy}")->assertOk()->json('resumen.efectivo_esperado');

    $antes = $esperado();
    pagar($proveedor, 40000, ['ingreso_id' => $factura, 'cuenta_pago_id' => s110Cuenta('Caja Social')->id])->assertCreated();
    expect($esperado())->toBe($antes);

    pagar($proveedor, 25000, ['ingreso_id' => $factura, 'cuenta_pago_id' => cuentaEfectivo()->id])->assertCreated();
    expect($esperado())->toBe(bcsub($antes, '25000', 2));
});

it('S-110: al editar una cuenta se bloquean, en orden de id, ella y las que pagan a proveedores', function () {
    actuarComo(Rol::Admin);
    $sql = [];
    DB::listen(function ($q) use (&$sql) {
        if (stripos($q->sql, 'for update') !== false && str_contains($q->sql, 'cuentas_pago')) {
            $sql[] = $q->sql;
        }
    });

    $this->putJson('/api/cuentas-pago/'.s110Cuenta('Caja Social')->id, ['paga_proveedores' => false])->assertOk();

    expect($sql)->not->toBeEmpty();
    expect($sql[0])->toContain('paga_proveedores')->toContain('order by `id` asc');
});

it('S-110: pasar un banco habilitado a datáfono sin quitar el flag da 422 con un mensaje claro', function () {
    actuarComo(Rol::Admin);

    $this->putJson('/api/cuentas-pago/'.s110Cuenta('Caja Social')->id, ['tipo' => 'datafono'])
        ->assertUnprocessable()
        ->assertJsonPath('campo', 'paga_proveedores')
        ->assertJsonPath('message', 'Solo una cuenta de efectivo o de banco puede pagar a proveedores.');
});
