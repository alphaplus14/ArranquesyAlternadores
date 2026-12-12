<?php

use App\Enums\Rol;
use App\Models\Cliente;
use Illuminate\Support\Facades\DB;

/*
 * S-124 (RF-18, RF-29): las ventas a crédito de un cliente y los documentos con saldo salen por páginas cuando se pide
 * `por_pagina`; sin él, la respuesta sigue completa (los diálogos de abono la necesitan).
 */

beforeEach(fn () => sembrarDemo());

function clienteConTresVentas(): array
{
    $cliente = Cliente::factory()->create();
    $ids = [];
    foreach ([10, 20, 30] as $i => $precio) {
        [$id] = ventaCredito($cliente, [$precio]);
        DB::table('ventas')->where('id', $id)->update(['factura_contapyme' => 'FE-'.($i + 1)]);
        $ids[] = $id;
    }

    return [$cliente, $ids];
}

it('S-124: el detalle del mostrador pagina las ventas sin cambiar el resumen ni el total', function () {
    [$cliente, [$v1, $v2, $v3]] = clienteConTresVentas();
    actuarComo(Rol::Mostrador);

    $completo = $this->getJson("/api/clientes/{$cliente->id}/cartera")->assertOk();
    expect($completo->json('ventas'))->toHaveCount(3)
        ->and($completo->json())->not->toHaveKey('paginacion');

    $r = $this->getJson("/api/clientes/{$cliente->id}/cartera?por_pagina=2&page=2")->assertOk();
    expect(collect($r->json('ventas'))->pluck('id')->all())->toBe([$v3])
        ->and($r->json('paginacion'))->toBe(['current_page' => 2, 'last_page' => 2, 'per_page' => 2, 'total' => 3])
        ->and($r->json('ventas_total'))->toBe(3)
        ->and($r->json('resumen'))->toBe($completo->json('resumen'));

    // El total de la paginación es el de lo filtrado y una página de más cae en la última.
    $r = $this->getJson("/api/clientes/{$cliente->id}/cartera?por_pagina=2&page=9&busqueda=FE-2")->assertOk();
    expect(collect($r->json('ventas'))->pluck('id')->all())->toBe([$v2])
        ->and($r->json('paginacion.current_page'))->toBe(1)
        ->and($r->json('paginacion.total'))->toBe(1);

    $this->getJson("/api/clientes/{$cliente->id}/cartera?por_pagina=500")->assertStatus(422);
});

it('S-124: los documentos con saldo del contable se filtran y paginan en el servidor', function () {
    [$cliente, [$v1, $v2, $v3]] = clienteConTresVentas();
    actuarComo(Rol::Contable);

    $completo = $this->getJson("/api/clientes/{$cliente->id}/saldo")->assertOk();
    expect($completo->json('documentos'))->toHaveCount(3)
        ->and($completo->json())->not->toHaveKey('paginacion');

    $r = $this->getJson("/api/clientes/{$cliente->id}/saldo?por_pagina=2")->assertOk();
    expect($r->json('documentos'))->toHaveCount(2)
        ->and($r->json('paginacion.total'))->toBe(3)
        ->and($r->json('pendiente_filtrado'))->toBe($completo->json('saldo'))
        ->and($r->json('saldo'))->toBe($completo->json('saldo'));

    $r = $this->getJson("/api/clientes/{$cliente->id}/saldo?por_pagina=2&q=fe-3")->assertOk();
    expect(collect($r->json('documentos'))->pluck('id')->all())->toBe([$v3])
        ->and($r->json('pendiente_filtrado'))->toBe($r->json('documentos.0.pendiente'));

    $r = $this->getJson("/api/clientes/{$cliente->id}/saldo?por_pagina=2&estado=vencidas")->assertOk();
    expect($r->json('documentos'))->toBe([])->and($r->json('pendiente_filtrado'))->toBe('0.00');
});
