<?php

use App\Enums\EstadoVenta;
use App\Enums\Rol;
use App\Models\Auditoria;
use App\Models\CategoriaCaja;
use App\Models\CuentaPago;
use App\Models\MovimientoCaja;
use App\Models\Propietario;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Route;

/*
 * RF-26 / RF-25 / RF-24 / RF-11 / S-157 (provisional): «Ingreso de mostrador» y «otros ingresos» con el cuadre por registro.
 * Hoy en las pruebas: jueves 10-dic-2026, 10:00 en Bogotá. Base 135.000.
 */

beforeEach(function () {
    sembrarDemo();
    Carbon::setTestNow('2026-12-10 15:00:00');
    config(['caja.base' => 135000, 'caja.meta_venta_diaria' => 2000000]);
});

afterEach(fn () => Carbon::setTestNow());

function s157Activar(string $desde = '2026-12-10'): void
{
    $anterior = auth()->user();
    actuarComo(Rol::Admin);
    test()->putJson('/api/configuracion/cuadre-por-registro', ['desde' => $desde])->assertOk();
    if ($anterior) {
        test()->actingAs($anterior);
    }
}

function s157Ingreso($valor, ?CuentaPago $cuenta = null, ?string $nota = null)
{
    return test()->postJson('/api/caja/ingresos-mostrador', array_filter([
        'valor' => $valor, 'cuenta_pago_id' => ($cuenta ?? cuentaBanco())->id, 'nota' => $nota,
    ], fn ($v) => $v !== null));
}

function s157Papelito($valor)
{
    return test()->postJson('/api/caja/total-diario', ['valor' => $valor])->assertCreated();
}

function s157Resumen(string $fecha = '2026-12-10'): array
{
    return test()->getJson("/api/caja/dias/{$fecha}")->assertOk()->json('resumen');
}

function s157Cuenta(array $resumen, CuentaPago $cuenta): array
{
    return collect($resumen['cuentas'])->firstWhere('cuenta_pago_id', $cuenta->id);
}

it('RF-26 / S-157: el grupo y las categorías nuevas se siembran, y «Devolución a cliente» ya no se siembra (S-160)', function () {
    $porGrupo = CategoriaCaja::all()->groupBy(fn ($c) => $c->grupo->value);
    expect($porGrupo['ingreso_mostrador']->pluck('nombre')->all())->toBe(['Ingreso de mostrador'])
        ->and($porGrupo['otro_ingreso']->pluck('nombre')->all())->toContain('Arreglo de arranque', 'Revisión de arranque', 'Cablería')
        ->and($porGrupo['vario']->pluck('nombre')->all())->toContain('DEVOLUCION')->not->toContain('Devolución a cliente');
    $this->seed(Database\Seeders\CajaSeeder::class); // idempotente
    expect(CategoriaCaja::where('nombre', 'Arreglo de arranque')->count())->toBe(1);
});

it('RF-26 / S-157: el ingreso de mostrador solo existe desde la vigencia y siempre con la fecha de hoy', function () {
    actuarComo(Rol::Mostrador);
    s157Ingreso(50000)->assertStatus(422)->assertJsonPath('campo', 'categoria_caja_id'); // sin vigencia

    s157Activar('2026-12-11');
    s157Ingreso(50000)->assertStatus(422); // vigencia futura: hoy todavía no

    Carbon::setTestNow('2026-12-11 15:00:00');
    s157Ingreso(50000)->assertCreated()->assertJsonPath('grupo', 'ingreso_mostrador')->assertJsonPath('fecha', '2026-12-11');
    // Por el endpoint general tampoco se registra con otra fecha.
    $this->postJson('/api/caja/movimientos', [
        'fecha' => '2026-12-10', 'categoria_caja_id' => categoriaCaja('Ingreso de mostrador')->id, 'concepto' => 'xx', 'valor' => 1000, 'cuenta_pago_id' => cuentaBanco()->id,
    ])->assertStatus(422)->assertJsonPath('campo', 'fecha');
});

it('RF-26 / RF-25 / S-157 (c): el ingreso de mostrador rechaza el efectivo (422); por banco, datáfono o billetera solo suma a su cuenta; ninguno suma a la meta', function () {
    s157Activar();
    actuarComo(Rol::Mostrador);
    $banco = cuentaBanco();
    $datafono = CuentaPago::where('nombre', 'Datáfono')->firstOrFail();

    // El efectivo no se registra aquí: se cuenta al cerrar el día (y no queda nada guardado).
    s157Ingreso(100000, cuentaEfectivo(), 'Regulador Mazda')->assertStatus(422)->assertJsonPath('campo', 'cuenta_pago_id')
        ->assertJsonPath('message', 'El efectivo no se registra aquí: se cuenta al cerrar el día.');
    $this->postJson('/api/caja/movimientos', [
        'categoria_caja_id' => categoriaCaja('Ingreso de mostrador')->id, 'concepto' => 'xx', 'valor' => 1000, 'cuenta_pago_id' => cuentaEfectivo()->id,
    ])->assertStatus(422)->assertJsonPath('campo', 'cuenta_pago_id');
    expect(MovimientoCaja::count())->toBe(0);

    s157Ingreso(100000, $banco, 'Regulador Mazda')->assertCreated()->assertJsonPath('concepto', 'Regulador Mazda')->assertJsonPath('valor', '100000.00');
    s157Ingreso(60000, $banco)->assertCreated()->assertJsonPath('concepto', 'Ingreso de mostrador');
    s157Ingreso(40000, $datafono)->assertCreated();

    $dia = s157Resumen();
    expect($dia)->toMatchArray([
        'ingresos_mostrador' => '200000.00',
        'efectivo_neto_dia' => '0.00',          // nada entra al efectivo
        'efectivo_esperado' => '135000.00',     // solo la base
        'total_ingreso_dia' => '200000.00',     // S-163: lo recibido por cuentas suma a la meta (sin contado, solo esa parte)
        'efectivo_pendiente' => true,
    ])
        ->and($dia['efectivo']['ingresos_mostrador'])->toBe('0.00')
        ->and($dia['faltante_meta'])->toBeNull(); // sin efectivo contado no hay faltante honesto
    expect(s157Cuenta($dia, $banco)['ingresos_mostrador'])->toBe('160000.00')
        ->and(s157Cuenta($dia, $banco)['neto'])->toBe('160000.00')
        ->and(s157Cuenta($dia, $datafono)['neto'])->toBe('40000.00')
        ->and(s157Cuenta($dia, cuentaEfectivo())['neto'])->toBe('0.00');
    // Aparece en los totales de «Ingresos» de la pestaña Movimientos.
    expect($dia['totales_movimientos']['ingresos'])->toBe(['cantidad' => 3, 'total' => '200000.00']);
    // Las ventas reales suman ventas en efectivo calculadas (papelito) + todos los ingresos por cuenta + crédito, sin ajuste.
    s157Papelito(500000);
    expect(s157Resumen()['cuadre_dia']['ventas_reales'])->toMatchArray(['papelito' => '500000.00', 'credito' => '0.00', 'total' => '700000.00']);

    // Un registro antiguo en efectivo (anterior a esta regla) se conserva tal cual: se ve y suma al efectivo como siempre.
    MovimientoCaja::create([
        'fecha' => '2026-12-10', 'categoria_caja_id' => categoriaCaja('Ingreso de mostrador')->id, 'grupo' => 'ingreso_mostrador', 'concepto' => 'Antiguo',
        'valor' => 25000, 'cuenta_pago_id' => cuentaEfectivo()->id, 'usuario_id' => auth()->id(),
    ]);
    expect(s157Resumen()['efectivo']['ingresos_mostrador'])->toBe('25000.00');
    $this->getJson('/api/caja/movimientos?fecha=2026-12-10')->assertOk()->assertJsonFragment(['concepto' => 'Antiguo']);

    // Cualquier cuenta activa: una llave (billetera) también; una inactiva, no.
    $llave = CuentaPago::where('nombre', 'Llave Dahianna')->firstOrFail();
    s157Ingreso(30000, $llave)->assertCreated();
    $llave->forceFill(['activa' => false])->save();
    s157Ingreso(1000, $llave)->assertStatus(422)->assertJsonPath('campo', 'cuenta_pago_id');
});

it('RF-26 / RF-25 / S-157 (d): un «otro ingreso» (arreglo, revisión, cablería) SÍ suma a la meta y puede entrar por cualquier cuenta', function () {
    s157Activar();
    actuarComo(Rol::Mostrador);
    $banco = cuentaBanco();

    movimientoCaja('Arreglo de arranque', 80000, $banco)->assertCreated()->assertJsonPath('grupo', 'otro_ingreso');
    movimientoCaja('Cablería', 20000)->assertCreated();
    movimientoCaja('Revisión de arranque', 10000)->assertCreated();
    s157Ingreso(50000)->assertCreated();

    $dia = s157Resumen();
    expect($dia)->toMatchArray([
        'otros_ingresos' => '110000.00',
        'total_ingreso_dia' => '130000.00',   // S-163: solo lo recibido por cuentas (80.000 de arreglo por banco + 50.000 de mostrador); el efectivo falta el contado
        'efectivo_neto_dia' => '0.00',        // cablería y revisión (efectivo) van dentro del papelito; el ingreso de mostrador es por banco
        'faltante_meta' => null,
    ]);
});

it('RF-26 / RF-11 / S-157: el ingreso de mostrador deja su fila de auditoría (quién, cuánto) y valida el monto y la nota', function () {
    s157Activar();
    $mostrador = actuarComo(Rol::Mostrador);
    $id = s157Ingreso(75000, null, 'Bobina')->assertCreated()->json('id');

    $fila = Auditoria::where('tabla', 'movimientos_caja')->where('registro_id', $id)->firstOrFail();
    expect($fila->campo)->toBe('*')->and($fila->usuario_id)->toBe($mostrador->id)->and($fila->valor_nuevo)->toContain('75000');

    s157Ingreso(0)->assertStatus(422)->assertJsonValidationErrors('valor');
    s157Ingreso(-5)->assertStatus(422);
    s157Ingreso(1000, null, str_repeat('a', 121))->assertStatus(422)->assertJsonValidationErrors('nota');
    s157Ingreso(1000, null, str_repeat('a', 120))->assertCreated();
    expect(MovimientoCaja::where('grupo', 'ingreso_mostrador')->count())->toBe(2);

    // Inmutable: no se edita por el modelo.
    expect(fn () => MovimientoCaja::find($id)->update(['valor' => 1]))->toThrow(App\Exceptions\RegistroInmutableException::class);
});

it('RF-26 / S-53 / S-157 (g): anular un ingreso exige motivo y el día abierto; el anulado deja de sumar y no hay DELETE', function () {
    s157Activar();
    actuarComo(Rol::Mostrador);
    $id = s157Ingreso(90000)->assertCreated()->json('id');
    expect(s157Resumen()['ingresos_mostrador'])->toBe('90000.00');

    $this->postJson("/api/caja/movimientos/{$id}/anulaciones", [])->assertStatus(422)->assertJsonValidationErrors('motivo');
    $this->postJson("/api/caja/movimientos/{$id}/anulaciones", ['motivo' => 'ab'])->assertStatus(422);
    $this->postJson("/api/caja/movimientos/{$id}/anulaciones", ['motivo' => 'Digité mal el monto'])->assertCreated()
        ->assertJsonPath('anulacion.motivo', 'Digité mal el monto');
    expect(s157Resumen())->toMatchArray(['efectivo_esperado' => '135000.00', 'ingresos_mostrador' => '0.00']); // el anulado deja de sumar
    $this->postJson("/api/caja/movimientos/{$id}/anulaciones", ['motivo' => 'Otra vez'])->assertStatus(422); // una sola vez

    // Con el día cerrado no se anula ni se registra.
    $otro = s157Ingreso(30000)->assertCreated()->json('id');
    $this->postJson('/api/caja/cierres', ['fecha' => '2026-12-10', 'efectivo_contado' => 135000])->assertCreated();
    $this->postJson("/api/caja/movimientos/{$otro}/anulaciones", ['motivo' => 'Ya cerrado'])->assertStatus(422);
    s157Ingreso(10000)->assertStatus(422);
    expect(MovimientoCaja::count())->toBe(2); // las filas nunca se borran

    $borrables = collect(Route::getRoutes()->getRoutes())->filter(fn ($r) => in_array('DELETE', $r->methods(), true))->map(fn ($r) => $r->uri())
        ->filter(fn ($u) => str_contains($u, 'caja') || str_contains($u, 'ingresos-mostrador'));
    expect($borrables->all())->toBe([]);
});

it('RF-26 / S-157: mostrador y admin registran (el admin, solo desde la vigencia); logística y contable reciben 403', function () {
    foreach ([Rol::Logistica, Rol::Contable] as $rol) {
        actuarComo($rol);
        s157Ingreso(1000)->assertForbidden();
    }
    // Antes de la vigencia el admin no captura (y el ingreso de mostrador no existe todavía).
    actuarComo(Rol::Admin);
    s157Ingreso(1000)->assertForbidden();
    s157Activar();
    actuarComo(Rol::Admin);
    s157Ingreso(1000)->assertCreated();
    $this->getJson('/api/caja/dias/2026-12-10')->assertOk();
});

it('RF-26 / S-88 / S-157 (i): el mostrador no ve dueños ni saldos de billeteras; admin y contable sí, con el ingreso incluido', function () {
    s157Activar();
    $dueno = Propietario::create(['nombre' => 'Dahianna']);
    $llave = CuentaPago::where('nombre', 'Llave Dahianna')->firstOrFail();
    $llave->forceFill(['propietario_id' => $dueno->id])->save();

    actuarComo(Rol::Mostrador);
    s157Ingreso(70000, $llave)->assertCreated();
    $vistaMostrador = $this->getJson('/api/caja/dias/2026-12-10')->assertOk()->json('resumen');
    expect($vistaMostrador)->not->toHaveKey('billeteras');
    foreach ($vistaMostrador['cuentas'] as $c) {
        expect($c)->not->toHaveKeys(['propietario_id', 'propietario', 'saldo_anterior', 'saldo']);
    }
    expect(s157Cuenta($vistaMostrador, $llave)['ingresos_mostrador'])->toBe('70000.00');

    // El admin sí (el contable no entra a la caja del día por esta ruta: 403; su rol recibe saldos por CajaService::resumenDia).
    actuarComo(Rol::Admin);
    $vista = $this->getJson('/api/caja/dias/2026-12-10')->assertOk()->json('resumen');
    $grupo = collect($vista['billeteras'])->firstWhere('propietario', 'Dahianna');
    expect($grupo['saldo'])->toBe('70000.00')->and($grupo['neto'])->toBe('70000.00');
    $contable = app(App\Services\CajaService::class)->resumenDia('2026-12-10', Rol::Contable);
    expect(collect($contable['billeteras'])->firstWhere('propietario', 'Dahianna')['saldo'])->toBe('70000.00');
});

it('RF-25 / S-157: el cuadre mensual trae la columna de ingresos de mostrador por día y en los totales', function () {
    s157Activar();
    actuarComo(Rol::Mostrador);
    s157Ingreso(40000, CuentaPago::where('nombre', 'Datáfono')->firstOrFail())->assertCreated();
    s157Ingreso(10000, cuentaBanco())->assertCreated();
    actuarComo(Rol::Admin);
    $mes = $this->getJson('/api/caja/meses/2026-12')->assertOk()->json();
    $dia = collect($mes['dias'])->firstWhere('fecha', '2026-12-10');
    expect($dia['ingresos_mostrador'])->toBe('50000.00')->and($dia['total_ingreso_dia'])->toBe('50000.00')->and($dia['efectivo_neto_dia'])->toBe('0.00')
        ->and($mes['totales']['ingresos_mostrador'])->toBe('50000.00');
});

it('RF-26 / S-157: las cuentas más usadas salen del servidor (últimos 30 días, sin efectivo ni anulados); sin datos, el orden fijo', function () {
    s157Activar();
    actuarComo(Rol::Mostrador);
    $fijo = fn () => collect($this->getJson('/api/caja/cuentas-mas-usadas')->assertOk()->json('data'))
        ->map(fn ($id) => CuentaPago::findOrFail($id)->nombre)->all();

    // Sin datos: Bancolombia, Caja Social, Datáfono, Llave Evelin y luego las demás; nunca el efectivo.
    expect(array_slice($fijo(), 0, 4))->toBe(['Bancolombia', 'Caja Social', 'Datáfono', 'Llave Evelin'])->and($fijo())->not->toContain('Efectivo');

    // Con uso: Nequi (3), Datáfono (1) primero; un ingreso anulado no cuenta.
    $nequi = CuentaPago::where('nombre', 'Nequi')->firstOrFail();
    $datafono = CuentaPago::where('nombre', 'Datáfono')->firstOrFail();
    foreach ([1, 2, 3] as $_) {
        s157Ingreso(10000, $nequi)->assertCreated();
    }
    s157Ingreso(10000, $datafono)->assertCreated();
    $dash = s157Ingreso(10000, CuentaPago::where('nombre', 'Daviplata')->firstOrFail())->assertCreated()->json('id');
    $this->postJson("/api/caja/movimientos/{$dash}/anulaciones", ['motivo' => 'Registrado por error'])->assertCreated();
    expect(array_slice($fijo(), 0, 4))->toBe(['Nequi', 'Datáfono', 'Bancolombia', 'Caja Social']);

    // Un ingreso de hace más de 30 días ya no pesa.
    Carbon::setTestNow('2027-02-01 15:00:00');
    expect(array_slice($fijo(), 0, 4))->toBe(['Bancolombia', 'Caja Social', 'Datáfono', 'Llave Evelin']);

    actuarComo(Rol::Logistica);
    $this->getJson('/api/caja/cuentas-mas-usadas')->assertForbidden();
});

it('RF-25 / RF-26 / S-52 / S-157: el ingreso externo solo en efectivo (422 con otra cuenta); un «otro ingreso» en efectivo no se duplica en las ventas reales y uno por cuenta sí suma', function () {
    s157Activar();
    actuarComo(Rol::Mostrador);
    $banco = cuentaBanco();

    // Ingreso externo (Caja General): solo efectivo.
    movimientoCaja('CAJA GRAL', 2000000, $banco)->assertStatus(422)->assertJsonPath('campo', 'cuenta_pago_id');
    movimientoCaja('CAJA GRAL', 2000000)->assertCreated()->assertJsonPath('grupo', 'ingreso_externo');

    // Otro ingreso: en efectivo (ya va dentro del efectivo contado) y por banco (suma a «ventas por bancos y otras cuentas»).
    movimientoCaja('Cablería', 20000)->assertCreated()->assertJsonPath('grupo', 'otro_ingreso');
    movimientoCaja('Arreglo de arranque', 30000, $banco)->assertCreated();

    $dia = s157Resumen();
    expect($dia['otros_ingresos'])->toBe('50000.00')
        ->and($dia['total_ingreso_dia'])->toBe('30000.00')                                      // S-163: sin contado, solo el de banco; el de efectivo va dentro del contado
        ->and($dia['cuadre_dia']['ventas_reales']['otras_cuentas']['otros_ingresos'])->toBe('30000.00') // solo el de banco
        ->and($dia['cuadre_dia']['ventas_reales']['otras_cuentas']['total'])->toBe('30000.00')
        ->and($dia['cuadre_dia']['ingresos_externos'])->toBe('2000000.00');
    // El de efectivo no está en «otras cuentas»: ya está dentro del efectivo contado, así que las ventas reales no lo cuentan dos veces.
    expect(bcsub($dia['cuadre_dia']['ventas_reales']['otras_cuentas']['total'], '30000.00', 2))->toBe('0.00');
});
