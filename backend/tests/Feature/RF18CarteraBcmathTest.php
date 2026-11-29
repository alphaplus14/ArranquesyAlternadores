<?php

use App\Enums\Rol;
use App\Models\Cliente;

/*
 * RF-13 a RF-18 (regla 13, reglas 11 y 15): saldos, antigüedad y estado de cuenta se calculan con bcmath,
 * sin acumular error de coma flotante. Con float, 0.1 + 0.2 y las sumas de muchos abonos parciales
 * dejan residuos (p. ej. 0.30000000000000004) que rompen comparaciones como "pendiente <= 0".
 */

beforeEach(fn () => sembrarDemo());

it('RF-18: abonos parciales de centavos dejan el saldo exacto en 0.00 y la venta al día', function () {
    $cliente = Cliente::factory()->create();
    [$venta] = ventaCredito($cliente, [0.10, 0.20]); // 0.30 exacto

    // 0.1 + 0.2 != 0.3 en float: seis abonos de 0.05 tampoco suman 0.3 de forma exacta.
    expect(0.1 + 0.2 === 0.3)->toBeFalse();
    for ($i = 0; $i < 6; $i++) {
        abonoHistorico($cliente, '0.05');
    }

    actuarComo(Rol::Mostrador);
    $this->getJson("/api/clientes/{$cliente->id}/cartera")->assertOk()
        ->assertJsonPath('ventas.0.id', $venta)
        ->assertJsonPath('ventas.0.total', '0.30')
        ->assertJsonPath('ventas.0.aplicado', '0.30')
        ->assertJsonPath('ventas.0.pendiente', '0.00')
        ->assertJsonPath('ventas.0.estado', 'al_dia')
        ->assertJsonPath('resumen.saldo', '0.00')
        ->assertJsonPath('resumen.saldo_a_favor', false);

    $this->getJson('/api/cartera')->assertOk()
        ->assertJsonPath('totales.cartera_total', '0.00')
        ->assertJsonPath('totales.saldo_a_favor', '0.00')
        ->assertJsonPath('totales.clientes_con_saldo', 0);
});

it('RF-18: el estado de cuenta acumula 0.1 + 0.2 y muchos abonos de 0.07 con el saldo exacto de bcmath', function () {
    $cliente = Cliente::factory()->create();
    ventaCredito($cliente, [0.10, 0.20, 1234567.89]);
    for ($i = 0; $i < 25; $i++) {
        abonoHistorico($cliente, '0.07');
    }

    // Esperado con bcmath: 0.10 + 0.20 + 1234567.89 - 25 * 0.07.
    $esperado = bcsub(bcadd(bcadd('0.10', '0.20', 2), '1234567.89', 2), bcmul('0.07', '25', 2), 2);

    actuarComo(Rol::Mostrador);
    $estado = $this->getJson("/api/clientes/{$cliente->id}/estado-cuenta")->assertOk();
    expect($estado->json('saldo_final'))->toBe($esperado)->toBe('1234566.44');
    expect(collect($estado->json('movimientos'))->last()['saldo'])->toBe($esperado);

    $this->getJson("/api/clientes/{$cliente->id}/cartera")->assertOk()
        ->assertJsonPath('resumen.saldo', $esperado);

    $this->getJson('/api/cartera')->assertOk()
        ->assertJsonPath('totales.cartera_total', $esperado)
        ->assertJsonPath('totales.antiguedad.al_dia', $esperado);
});

it('RF-18: el saldo a favor y los totales de la cartera suman exacto con centavos', function () {
    $a = Cliente::factory()->create();
    $b = Cliente::factory()->create();
    ventaCredito($a, [0.10]);
    abonoHistorico($a, '0.30'); // a favor 0.20
    ventaCredito($b, [0.10, 0.20]);

    actuarComo(Rol::Mostrador);
    $this->getJson('/api/cartera')->assertOk()
        ->assertJsonPath('totales.cartera_total', '0.30')
        ->assertJsonPath('totales.saldo_a_favor', '0.20')
        ->assertJsonPath('totales.clientes_con_saldo', 1);
});
