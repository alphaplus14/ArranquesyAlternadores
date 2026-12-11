<?php

use App\Enums\Rol;
use App\Models\AbonoCliente;
use App\Models\Cliente;

/** S-124 (RF-18): estado de cuenta paginado; el saldo de cada fila se acumula sobre todo el historial. */
beforeEach(function () {
    sembrarDemo();
    $this->cliente = Cliente::factory()->create(['plazo_dias' => 30]);
});

function estadoPagina(Cliente $cliente, array $params = [])
{
    actuarComo(Rol::Mostrador);

    return test()->getJson("/api/clientes/{$cliente->id}/estado-cuenta?".http_build_query($params))->assertOk();
}

function tresVentasFechadas(Cliente $cliente): array
{
    $ids = [];
    foreach ([[100000, '2026-10-01'], [200000, '2026-11-01'], [300000, '2026-12-01']] as [$precio, $dia]) {
        [$id] = ventaCredito($cliente, [$precio]);
        fecharVenta($id, $dia, '2026-12-31');
        $ids[] = $id;
    }

    return $ids;
}

it('S-124: la página 2 continúa el saldo de la 1 y los totales son de todo el período', function () {
    tresVentasFechadas($this->cliente);

    $todo = estadoPagina($this->cliente);
    $uno = estadoPagina($this->cliente, ['por_pagina' => 2]);
    $dos = estadoPagina($this->cliente, ['por_pagina' => 2, 'page' => 2]);

    expect($todo->json('paginacion'))->toBeNull()
        ->and($uno->json('paginacion'))->toMatchArray(['current_page' => 1, 'last_page' => 2, 'per_page' => 2, 'total' => 3])
        ->and(array_column($uno->json('movimientos'), 'saldo'))->toBe(['100000.00', '300000.00'])
        ->and(array_column($dos->json('movimientos'), 'saldo'))->toBe(['600000.00'])
        ->and($uno->json('saldo_final'))->toBe($todo->json('saldo_final'))
        ->and($dos->json('saldo_final'))->toBe('600000.00')
        ->and([...$uno->json('movimientos'), ...$dos->json('movimientos')])->toBe($todo->json('movimientos'));
});

it('S-124: el abono anulado queda en su fecha, con su anulación, y el saldo vuelve', function () {
    [$venta] = tresVentasFechadas($this->cliente);
    actuarComo(Rol::Mostrador);
    abonar($this->cliente, 40000, ['venta_id' => $venta])->assertCreated();
    $abono = AbonoCliente::where('cliente_id', $this->cliente->id)->value('id');
    $this->postJson("/api/abonos/{$abono}/anulaciones", ['motivo' => 'Digitado dos veces'])->assertCreated();

    $dos = estadoPagina($this->cliente, ['por_pagina' => 3, 'page' => 2]);

    expect(array_column($dos->json('movimientos'), 'tipo'))->toBe(['abono', 'anulacion_abono'])
        ->and(array_column($dos->json('movimientos'), 'saldo'))->toBe(['560000.00', '600000.00'])
        ->and($dos->json('movimientos.0.anulado'))->toBeTrue()
        ->and($dos->json('movimientos.0.documento.venta_id'))->toBe($venta)
        ->and($dos->json('movimientos.0'))->not->toHaveKey('id_orden');
});

it('S-124: con período, el saldo inicial arrastra lo anterior en todas las páginas', function () {
    tresVentasFechadas($this->cliente);

    $dos = estadoPagina($this->cliente, ['desde' => '2026-11-01', 'por_pagina' => 1, 'page' => 2]);

    expect($dos->json('saldo_inicial'))->toBe('100000.00')
        ->and($dos->json('paginacion.total'))->toBe(2)
        ->and($dos->json('movimientos.0.saldo'))->toBe('600000.00');
});

it('S-124: sin movimientos hay una sola página vacía; una página de más cae en la última', function () {
    $vacio = estadoPagina($this->cliente, ['por_pagina' => 25]);

    expect($vacio->json('movimientos'))->toBe([])
        ->and($vacio->json('paginacion'))->toMatchArray(['current_page' => 1, 'last_page' => 1, 'total' => 0]);

    tresVentasFechadas($this->cliente);
    expect(estadoPagina($this->cliente, ['por_pagina' => 2, 'page' => 9])->json('paginacion.current_page'))->toBe(2);
});
