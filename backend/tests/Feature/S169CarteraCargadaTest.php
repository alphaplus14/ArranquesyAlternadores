<?php

use App\Enums\Rol;
use App\Enums\TipoDocumentoVenta;
use App\Models\AbonoCliente;
use App\Models\Cliente;
use App\Models\Ingreso;
use App\Models\Proveedor;
use App\Models\User;
use App\Models\Venta;
use App\Services\CarteraService;
use App\Services\VentaService;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;

/*
 * S-169: carga de prueba de la cartera de Contapyme (corte 30-nov-2026). Siempre contra la base de pruebas y con CSV
 * temporales. Hoy en las pruebas: jueves 10-dic-2026.
 */
beforeEach(function () {
    Carbon::setTestNow('2026-12-10 15:00:00');
    $this->admin = User::factory()->rol(Rol::Admin)->create();
});

afterEach(fn () => Carbon::setTestNow());

function s169Csv(array $filas): string
{
    $ruta = tempnam(sys_get_temp_dir(), 'cartera').'.csv';
    $lineas = ['tercero_codigo,tercero_nombre,numero_documento,fecha_documento,valor_original,saldo_pendiente'];
    foreach ($filas as [$codigo, $nombre, $numero, $fecha, $original, $saldo]) {
        $lineas[] = "{$codigo},\"{$nombre}\",{$numero},{$fecha},{$original},{$saldo}";
    }
    file_put_contents($ruta, implode("\n", $lineas)."\n");

    return $ruta;
}

function s169Cargar(array $clientes, array $proveedores, bool $ejecutar = true, array $extra = []): string
{
    Artisan::call('cartera:importar', ['clientes' => s169Csv($clientes), 'proveedores' => s169Csv($proveedores)] + ($ejecutar ? ['--ejecutar' => true] + opcionesDeCargaDeliberada() : []) + $extra);

    return Artisan::output();
}

const S169_CLI = [['1001', 'Ana Pérez', 'FVE100', '2026-10-05', '300000.0', '200000.0']];
const S169_PRO = [['900123456', 'Repuestos Uno', 'FP-9', '2026-10-15', '1000000.00', '700000.50']];

it('S-169: la simulación no escribe nada', function () {
    $salida = s169Cargar(S169_CLI, S169_PRO, false);

    expect($salida)->toContain('SIMULACIÓN')->toContain('se crearían')
        ->and(Venta::count())->toBe(0)->and(Ingreso::count())->toBe(0)
        ->and(Cliente::count())->toBe(0)->and(Proveedor::count())->toBe(0);
});

it('S-169: cliente: valor = saldo pendiente, fecha original, vencimiento fecha + plazo, marca y sin abonos ni caja', function () {
    Cliente::factory()->create(['documento' => '1001', 'plazo_dias' => 45]);

    s169Cargar(S169_CLI, []);

    $v = Venta::firstOrFail();
    expect($v->valor_total)->toBe('200000.00')                       // el saldo, no los $ 300.000 originales
        ->and($v->saldo_cargado)->toBeTrue()
        ->and($v->forma_pago->value)->toBe('credito')->and($v->tipo_documento->value)->toBe('factura')
        ->and($v->factura_contapyme)->toBe('FVE100')
        ->and($v->cerrada_at->toDateString())->toBe('2026-10-05')
        ->and($v->vence_el->toDateString())->toBe('2026-11-19')       // 5-oct + 45 días del cliente
        ->and($v->items()->count())->toBe(0)
        ->and(AbonoCliente::count())->toBe(0)->and(DB::table('movimientos_caja')->count())->toBe(0)->and(DB::table('venta_pagos')->count())->toBe(0)
        ->and(DB::table('auditoria')->where('tabla', 'ventas')->where('registro_id', $v->id)->exists())->toBeTrue();
});

it('S-169: crea el cliente y el proveedor que faltan, con plazo por defecto y DV (S-111)', function () {
    s169Cargar(S169_CLI, S169_PRO);

    expect(Cliente::where('documento', '1001')->first())->nombre->toBe('Ana Pérez')->plazo_dias->toBe(30)
        ->and(Proveedor::where('nit', '900123456')->first())->dv->not->toBeNull()->plazo_dias->toBeNull();
});

it('S-169: idempotencia: la segunda corrida no duplica ni sobrescribe', function () {
    s169Cargar(S169_CLI, S169_PRO);
    $salida = s169Cargar(S169_CLI, S169_PRO);

    expect(Venta::count())->toBe(1)->and(Ingreso::count())->toBe(1)->and(Cliente::count())->toBe(1)->and(Proveedor::count())->toBe(1)
        ->and($salida)->toMatch('/ya existen\s*\|\s*1/');
});

it('S-169: saldo inicial de proveedor: solo valor, sin líneas, unidades, movimientos ni costos; vence fecha + plazo; saldo al peso', function () {
    Proveedor::create(['nombre' => 'Repuestos Uno', 'nit' => '900123456', 'plazo_dias' => 60]);

    s169Cargar([], S169_PRO);

    $i = Ingreso::firstOrFail();
    expect($i->saldo_inicial)->toBeTrue()->and($i->estado->value)->toBe('confirmado')->and($i->forma_pago->value)->toBe('credito')
        ->and($i->tipo->value)->toBe('factura')->and($i->total)->toBe('700001.00')   // 700.000,50 → al peso
        ->and($i->vence_el->toDateString())->toBe('2026-12-14')                       // 15-oct + 60 días
        ->and($i->items()->count())->toBe(0)
        ->and(DB::table('unidades')->count())->toBe(0)->and(DB::table('movimientos_inventario')->count())->toBe(0)
        ->and(DB::table('auditoria')->where('tabla', 'ingresos')->where('registro_id', $i->id)->exists())->toBeTrue();
});

it('S-169: un proveedor con tipo «Otro tercero» o «Cliente» y saldo entra como proveedor, sin exclusión por nombre', function () {
    $terceros = tempnam(sys_get_temp_dir(), 'ter').'.csv';
    file_put_contents($terceros, "Código,Nombre o Razón social,Tipo de tercero,Celular,Teléfono,Correo principal,Departamento (estado),Ciudad (municipio),Dirección\n"
        ."900200001,\"BANCO Con Saldo\",Otro tercero,,,,,,\n900200002,\"Prov y Cliente SA\",\"Proveedor, Cliente\",,,,,,\n900200003,\"BANCO Sin Saldo\",Proveedor,,,,,,\n");
    $cartera = s169Csv([['900200001', 'BANCO Con Saldo', 'F1', '2026-11-01', '100', '100'], ['900200002', 'Prov y Cliente SA', 'F2', '2026-11-02', '100', '100']]);

    Artisan::call('terceros:importar', ['archivo' => $terceros, '--ejecutar' => true, '--cartera-proveedores' => $cartera] + opcionesDeCargaDeliberada());

    expect(Proveedor::orderBy('nit')->pluck('nit')->all())->toBe(['900200001', '900200002'])   // el «BANCO Sin Saldo» sigue excluido
        ->and(Cliente::pluck('documento')->all())->toBe(['900200002']);
});

it('S-169: un saldo en cero o negativo (saldo a favor) no se carga y se reporta', function () {
    $salida = s169Cargar([['1001', 'Ana Pérez', 'FE4956', '2026-11-01', '100', '-3209200'], ['1001', 'Ana Pérez', 'FVE1', '2026-11-01', '100', '0']], []);

    expect(Venta::count())->toBe(0)->and($salida)->toContain('con error');
});

it('S-169: el saldo cargado cuenta en saldos y vencimientos y no es venta del período (panel, caja, meta, comparativo)', function () {
    $antes = [];
    foreach (['caja' => '/api/caja/dias/2026-12-10', 'panel' => '/api/panel/ventas-por-dia?desde=2026-10-01&hasta=2026-12-10', 'comparativo' => '/api/contable/comparativo?periodo=2026-10&alcance=mes_completo'] as $k => $url) {
        actuarComo(Rol::Admin);
        $antes[$k] = test()->getJson($url)->assertOk()->json();
    }

    s169Cargar(S169_CLI, S169_PRO);

    foreach (['caja' => '/api/caja/dias/2026-12-10', 'panel' => '/api/panel/ventas-por-dia?desde=2026-10-01&hasta=2026-12-10', 'comparativo' => '/api/contable/comparativo?periodo=2026-10&alcance=mes_completo'] as $k => $url) {
        actuarComo(Rol::Admin);
        $despues = test()->getJson($url)->assertOk()->json();
        // Solo cambia la cartera del comparativo (por cobrar / por pagar); ventas, meta y caja quedan iguales.
        if ($k === 'comparativo') {
            unset($despues['cartera'], $despues['proveedores'], $antes[$k]['cartera'], $antes[$k]['proveedores']);
        }
        expect($despues)->toEqual($antes[$k], $k);
    }

    $cliente = Cliente::where('documento', '1001')->firstOrFail();
    expect(app(CarteraService::class)->saldoCliente($cliente)->saldo)->toBe('200000.00');
    actuarComo(Rol::Admin);
    test()->getJson('/api/reportes/cuentas-por-pagar')->assertOk()->assertJsonPath('totales.saldo', '700001.00');
    $venc = test()->getJson('/api/vencimientos')->assertOk()->json();
    expect(json_encode($venc))->toContain('FVE100')->toContain('FP-9');
    // «Compras» del período no lo cuenta como compra.
    test()->getJson('/api/reportes/compras?desde=2026-10-01&hasta=2026-10-31')->assertOk()->assertJsonPath('totales.total', '0.00');
});

it('S-169 / S-79: un pago a un saldo inicial exige valor > 0 y <= su pendiente, y el contable lo registra y lo anula', function () {
    s169Cargar([], S169_PRO);
    $ingreso = Ingreso::firstOrFail();
    $prov = Proveedor::firstOrFail();
    $contable = actuarComo(Rol::Contable);

    $this->postJson("/api/proveedores/{$prov->id}/pagos", ['valor' => 0, 'cuenta_pago_id' => cuentaEfectivo()->id, 'ingreso_id' => $ingreso->id])->assertUnprocessable();
    $this->postJson("/api/proveedores/{$prov->id}/pagos", ['valor' => 700002, 'cuenta_pago_id' => cuentaEfectivo()->id, 'ingreso_id' => $ingreso->id])->assertUnprocessable();
    $pago = $this->postJson("/api/proveedores/{$prov->id}/pagos", ['valor' => 100000, 'cuenta_pago_id' => cuentaEfectivo()->id, 'ingreso_id' => $ingreso->id])->assertCreated();
    expect(app(CarteraService::class)->saldoProveedor($prov)->saldo)->toBe('600001.00')
        ->and($contable->rol)->toBe(Rol::Contable);

    actuarComo(Rol::Admin); // anular un pago es del admin (S-27)
    $this->postJson('/api/pagos/'.$pago->json('id').'/anulaciones', ['motivo' => 'Prueba de la carga'])->assertSuccessful();
    expect(app(CarteraService::class)->saldoProveedor($prov)->saldo)->toBe('700001.00');
});

it('S-169 / RF-28: un saldo inicial solo admite corregir número y fecha', function () {
    s169Cargar([], S169_PRO);
    $ingreso = Ingreso::firstOrFail();
    actuarComo(Rol::Logistica);

    $this->postJson("/api/ingresos/{$ingreso->id}/correcciones", ['motivo' => 'Prueba', 'forma_pago' => 'contado'])->assertUnprocessable();
    $this->postJson("/api/ingresos/{$ingreso->id}/correcciones", ['motivo' => 'Número mal digitado', 'numero_documento' => 'FP-9B'])->assertSuccessful();

    expect($ingreso->refresh()->numero_documento)->toBe('FP-9B')->and($ingreso->total)->toBe('700001.00');
});

it('S-169: Cartera con período lista al cliente con saldo cargado y su saldo, sin contarlo como venta del período', function () {
    s169Cargar(S169_CLI, []);

    foreach (['', '?desde=2026-12-01&hasta=2026-12-31', '?desde=2026-09-10&hasta=2026-12-09'] as $periodo) {
        actuarComo(Rol::Mostrador);
        $r = test()->getJson('/api/cartera'.$periodo)->assertOk();
        $r->assertJsonPath('totales.cartera_total', '200000.00')->assertJsonPath('totales.clientes_con_saldo', 1);
        expect($r->json('data'))->toHaveCount(1);
        if ($periodo !== '') {
            $r->assertJsonPath('totales.ventas_periodo_total', '0.00')->assertJsonPath('data.0.ventas_periodo', '0.00');
        }
    }

    // Un cliente normal sin ventas en el período sigue sin salir (no cambia el comportamiento previo).
    $otro = Cliente::factory()->create();
    Carbon::setTestNow('2026-06-10 12:00:00');
    app(VentaService::class)->registrarCredito($otro->id, TipoDocumentoVenta::Factura, 50000, 'X1', $this->admin);
    Carbon::setTestNow('2026-12-10 15:00:00');
    actuarComo(Rol::Mostrador);
    expect(collect(test()->getJson('/api/cartera?desde=2026-12-01&hasta=2026-12-31')->json('data'))->pluck('cliente.id')->all())->not->toContain($otro->id);
});
