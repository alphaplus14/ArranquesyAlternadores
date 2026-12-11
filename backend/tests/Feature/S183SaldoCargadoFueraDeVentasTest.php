<?php

use App\Enums\Rol;
use App\Enums\TipoDocumentoVenta;
use App\Models\Cliente;
use App\Models\User;
use App\Models\Venta;
use App\Services\CarteraService;
use App\Services\VentaService;
use Illuminate\Support\Carbon;

/*
 * S-183 (S-169, B-03, B-09): un saldo cargado de Contapyme cuenta en la cartera del cliente pero NO es una venta del
 * período: ni en «Ventas a crédito», ni en la caja y su mes, ni en Devoluciones. Cada prueba mira el día ORIGINAL del saldo
 * (5-oct-2026), no el día de la carga (10-dic), que es donde la exclusión se nota: quitarla hace fallar la prueba.
 * Hoy en las pruebas: jueves 10-dic-2026.
 */
beforeEach(function () {
    Carbon::setTestNow('2026-12-10 15:00:00');
    $this->admin = User::factory()->rol(Rol::Admin)->create();
    $this->cliente = Cliente::factory()->create(['plazo_dias' => 30]);
    // Carga de un saldo de $ 200.000 con la fecha original del documento (5-oct).
    $this->saldo = app(VentaService::class)->registrarSaldoCargado($this->cliente->id, 'FVE100', '2026-10-05', '200000.00', $this->admin);
});

afterEach(fn () => Carbon::setTestNow());

it('S-183 (B-03): «Ventas a crédito» no lista el saldo cargado, pero sí una venta a crédito normal del mismo período', function () {
    Carbon::setTestNow('2026-10-20 10:00:00');
    $normal = app(VentaService::class)->registrarCredito($this->cliente->id, TipoDocumentoVenta::Factura, 50000, 'N-1', $this->admin);
    Carbon::setTestNow('2026-12-10 15:00:00');

    actuarComo(Rol::Contable);
    $r = $this->getJson('/api/reportes/ventas-credito?desde=2026-10-01&hasta=2026-10-31')->assertOk();

    expect(collect($r->json('data'))->pluck('id')->all())->toBe([$normal->id])
        ->and($r->json('totales.total'))->toBe('50000.00');
    // El saldo cargado sigue en la cartera del cliente (S-169).
    expect(app(CarteraService::class)->saldoDe($this->cliente->refresh()))->toBe('250000.00');
});

it('S-183 (B-09): la caja del día original del saldo cargado (5-oct) no lo cuenta como crédito del día, ni su mes', function () {
    actuarComo(Rol::Admin);

    $dia = $this->getJson('/api/caja/dias/2026-10-05')->assertOk();
    expect($dia->json('resumen.ventas_credito'))->toBe('0.00')
        ->and($dia->json('resumen.total_ingreso_dia'))->toBe('0.00');

    $mes = collect($this->getJson('/api/caja/meses/2026-10')->assertOk()->json('dias'))->firstWhere('fecha', '2026-10-05');
    expect($mes['ventas_credito'])->toBe('0.00')->and($mes['total_ingreso_dia'])->toBe('0.00');
});

it('S-183 (B-09): Devoluciones no cuenta el saldo cargado como vendido ni su anulación como devolución', function () {
    Carbon::setTestNow('2026-10-20 10:00:00');
    actuarComo(Rol::Admin);
    $this->postJson("/api/ventas/{$this->saldo->id}/reversos", ['tipo' => 'anulacion', 'motivo' => 'Prueba de la carga'])->assertOk();

    actuarComo(Rol::Contable);
    $r = $this->getJson('/api/contable/informes/devoluciones?desde=2026-10-01&hasta=2026-10-31')->assertOk();

    expect($r->json('data'))->toBe([])
        ->and($r->json('resumen.vendido'))->toBe('0.00')
        ->and($r->json('resumen.valor'))->toBe('0.00');
});
