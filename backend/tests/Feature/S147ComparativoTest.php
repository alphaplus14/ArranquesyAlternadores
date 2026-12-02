<?php

use App\Enums\Rol;
use App\Models\AbonoAnulacion;
use App\Models\Cliente;
use App\Models\PagoAnulacion;
use App\Models\User;
use App\Support\VariacionComparativa;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

/*
 * S-147 (RF-29, RF-30): «Comparativo» del contable. GET /api/contable/comparativo compara dos meses en compras, ventas,
 * cartera y proveedores, con la misma definición de los informes. Hoy en las pruebas: miércoles 2-dic-2026.
 */

beforeEach(function () {
    Carbon::setTestNow('2026-12-02 15:00:00'); // 10:00 en Bogotá
});

afterEach(fn () => Carbon::setTestNow());

/** Catálogo de la demo; sus ingresos de arranque se fechan el 1-sep (primer registro del sistema), fuera de los meses comparados. */
function s147Sembrar(): void
{
    sembrarDemo();
    DB::table('ingresos')->update(['fecha' => '2026-09-01']);
    referencia('RN-4410')->update(['precio_venta' => 50000]);
}

function s147(array $params = [], Rol $rol = Rol::Contable)
{
    actuarComo($rol);

    return test()->getJson('/api/contable/comparativo?'.http_build_query($params));
}

/** Compra de contado (o a crédito) sin IVA: cantidad × costo, en la fecha dada. */
function s147Compra(string $fecha, int $cantidad, int $costo, bool $credito = false)
{
    return compra(referencia('RN-4410'), $cantidad, $costo, ['fecha' => $fecha] + ($credito ? aCredito('2027-01-31') : []));
}

/** Venta de contado cerrada y fechada. */
function s147Venta(string $dia): int
{
    [$id] = venderComoMostrador('RN-4410');
    fecharVenta($id, $dia, $dia);

    return $id;
}

it('S-147: contable y admin entran; mostrador y logística, 403', function () {
    s147()->assertOk();
    s147([], Rol::Admin)->assertOk();
    s147([], Rol::Mostrador)->assertForbidden();
    s147([], Rol::Logistica)->assertForbidden();
});

it('S-147: por defecto compara el mes vigente (hasta hoy) con el mes anterior, mismos días', function () {
    s147Sembrar();
    s147Compra('2026-11-20', 1, 1000); // da historia: el sistema ya existía en noviembre
    $r = s147()->assertOk();

    $r->assertJsonPath('periodos.a.desde', '2026-12-01')->assertJsonPath('periodos.a.hasta', '2026-12-02')
        ->assertJsonPath('periodos.b.desde', '2026-11-01')->assertJsonPath('periodos.b.hasta', '2026-11-02')
        ->assertJsonPath('periodos.alcance', 'hasta_hoy')->assertJsonPath('periodos.b.con_datos', true);
});

it('S-147: «hasta la misma fecha» deja fuera lo posterior del otro mes; «mes completo» lo incluye', function () {
    s147Sembrar();
    s147Compra('2026-11-01', 1, 10000);
    s147Compra('2026-11-20', 1, 5000);
    s147Compra('2026-12-01', 2, 10000);

    $hasta = s147(['periodo' => '2026-12', 'alcance' => 'hasta_hoy'])->assertOk();
    expect($hasta->json('compras.total.a'))->toBe('20000.00')->and($hasta->json('compras.total.b'))->toBe('10000.00');

    $completo = s147(['periodo' => '2026-12', 'alcance' => 'mes_completo'])->assertOk();
    expect($completo->json('periodos.b.hasta'))->toBe('2026-11-30')->and($completo->json('compras.total.b'))->toBe('15000.00')
        ->and($completo->json('compras.total.variacion.porcentaje'))->toBe(33.3);
});

it('S-147: las compras suman lo mismo que el informe «Compras» (una sola definición)', function () {
    s147Sembrar();
    s147Compra('2026-12-01', 3, 10000);
    s147Compra('2026-12-02', 2, 7000, credito: true);

    $comparativo = s147(['periodo' => '2026-12'])->json('compras');
    $informe = test()->getJson('/api/reportes/compras?desde=2026-12-01&hasta=2026-12-02')->assertOk()->json('totales.total');

    expect($comparativo['total']['a'])->toBe(bcadd((string) $informe, '0', 2))->and($comparativo['total']['a'])->toBe('44000.00')
        ->and($comparativo['documentos']['a'])->toBe('2')
        ->and($comparativo['contado']['a'])->toBe('30000.00')->and($comparativo['credito']['a'])->toBe('14000.00');
});

it('S-147: una remisión cubierta por una factura confirmada no se cuenta dos veces', function () {
    s147Sembrar();
    $ref = referencia('RN-4410');
    $logistica = User::factory()->rol(Rol::Logistica)->create();
    $servicio = app(\App\Services\IngresoService::class);
    $remision = $servicio->crearBorrador(['proveedor_id' => $ref->proveedor_id, 'numero_documento' => 'REM-147', 'fecha' => '2026-12-01', 'tipo' => 'remision'], $logistica);
    $servicio->agregarItem($remision, ['referencia_id' => $ref->id, 'cantidad' => 2, 'costo_unitario' => 10000, 'iva_porcentaje' => 0]);
    $servicio->confirmar($remision, $logistica);
    $factura = $servicio->crearBorrador(['proveedor_id' => $ref->proveedor_id, 'numero_documento' => 'FAC-147', 'fecha' => '2026-12-02', 'tipo' => 'factura'], $logistica);
    $servicio->agregarItem($factura, ['referencia_id' => $ref->id, 'cantidad' => 2, 'costo_unitario' => 10000, 'iva_porcentaje' => 0]);
    $servicio->ligarRemisiones($factura, [$remision->id]);
    $servicio->confirmar($factura->refresh(), $logistica);

    $c = s147(['periodo' => '2026-12'])->assertOk()->json('compras');

    expect($c['total']['a'])->toBe('20000.00')->and($c['documentos']['a'])->toBe('1');
});

it('S-147: las ventas salen netas de reversos y sin descartadas, igual que el panel', function () {
    s147Sembrar();
    ingresar(referencia('RN-4410'), 10);
    $ventaA = s147Venta('2026-12-01');
    s147Venta('2026-12-02');
    // Una venta abierta sin cerrar (no cuenta) y otra cerrada que se devuelve por completo.
    venderComoMostrador('RN-4410', cerrar: false);
    [$devuelta] = venderComoMostrador('RN-4410');
    fecharVenta($devuelta, '2026-12-02', '2026-12-02');
    $item = DB::table('venta_items')->where('venta_id', $devuelta)->first();
    actuarComo(Rol::Admin);
    test()->postJson("/api/ventas/{$devuelta}/reversos", ["tipo" => "devolucion", "motivo" => "Prueba", "venta_item_id" => $item->id])->assertOk();

    $r = s147(['periodo' => '2026-12'])->assertOk()->json('ventas');

    expect($r['total']['a'])->toBe('100000.00')->and($r['contado']['a'])->toBe('100000.00')->and($r['credito']['a'])->toBe('0.00')
        ->and($r['ventas']['a'])->toBe('2')
        ->and(collect($r['acumulado'])->firstWhere('dia', 2)['a'])->toBe('100000.00')
        ->and(collect($r['acumulado'])->firstWhere('dia', 1)['a'])->toBe('50000.00')
        ->and($ventaA)->toBeGreaterThan(0);
});

it('S-147: abonos y pagos anulados no suman; las anotaciones SAS van aparte', function () {
    s147Sembrar();
    $cliente = Cliente::factory()->create();
    $a1 = abonoHistorico($cliente, 30000, '2026-12-01');
    $a2 = abonoHistorico($cliente, 5000, '2026-12-02');
    AbonoAnulacion::create(['abono_id' => $a2->id, 'motivo' => 'Error', 'usuario_id' => User::factory()->rol(Rol::Admin)->create()->id]);
    $proveedor = referencia('RN-4410')->proveedor;
    pagoHistorico($proveedor->id, 40000, '2026-12-01');
    $p2 = pagoHistorico($proveedor->id, 7000, '2026-12-02');
    PagoAnulacion::create(['pago_id' => $p2->id, 'motivo' => 'Error', 'usuario_id' => User::factory()->rol(Rol::Admin)->create()->id]);

    $r = s147(['periodo' => '2026-12'])->assertOk();

    expect($r->json('cartera.recaudo.a'))->toBe('30000.00')->and($r->json('cartera.recaudo_sas.a'))->toBe('0.00')
        ->and($r->json('proveedores.pagado.a'))->toBe('40000.00')->and($a1->id)->toBeGreaterThan(0);
});

it('S-147: la cartera por cobrar y las cuentas por pagar se miden al último día de cada período', function () {
    s147Sembrar();
    $cliente = Cliente::factory()->create();
    $venta = ventaCreditoCerrada($cliente, 2, 50000);
    fecharVenta($venta->id, '2026-11-10', '2026-11-30');
    $compra = s147Compra('2026-11-12', 4, 10000, credito: true);
    DB::table('ingresos')->where('id', $compra->id)->update(['confirmado_at' => '2026-11-12 15:00:00']);

    $r = s147(['periodo' => '2026-12', 'alcance' => 'mes_completo'])->assertOk();

    // Al 31-dic y al 30-nov: la misma deuda en ambos cierres.
    expect($r->json('cartera.por_cobrar.a'))->toBe('100000.00')->and($r->json('cartera.por_cobrar.b'))->toBe('100000.00')
        ->and($r->json('proveedores.por_pagar.a'))->toBe('40000.00')->and($r->json('proveedores.por_pagar.b'))->toBe('40000.00')
        ->and($r->json('cartera.vencida.b'))->toBe('0.00');
});

it('S-147: «mismo mes del año anterior» sin historia devuelve «sin datos» y variación nula, no cero', function () {
    s147Sembrar();
    s147Compra('2026-12-01', 1, 10000);

    $r = s147(['periodo' => '2026-12', 'comparar' => 'anio_anterior'])->assertOk();

    $r->assertJsonPath('periodos.b.mes', '2025-12')->assertJsonPath('periodos.b.con_datos', false)
        ->assertJsonPath('compras.total.b', null)->assertJsonPath('compras.total.variacion.estado', 'sin_datos')
        ->assertJsonPath('compras.total.variacion.porcentaje', null)->assertJsonPath('compras.total.variacion.absoluta', null)
        ->assertJsonPath('ventas.acumulado.0.b', null);
});

it('S-147: sin ningún registro en el sistema, todo es «sin datos»', function () {
    $r = s147()->assertOk();

    $r->assertJsonPath('periodos.a.con_datos', false)->assertJsonPath('periodos.b.con_datos', false)
        ->assertJsonPath('compras.total.variacion.estado', 'sin_datos');
});

it('S-147: cambio de mes: un mes pasado se compara completo aunque se pida «hasta hoy»', function () {
    s147Sembrar();
    s147Compra('2026-10-15', 1, 4000);
    s147Compra('2026-11-25', 1, 6000);

    $r = s147(['periodo' => '2026-11', 'comparar' => 'mes_anterior', 'alcance' => 'hasta_hoy'])->assertOk();

    $r->assertJsonPath('periodos.alcance', 'mes_completo')->assertJsonPath('periodos.alcance_solicitado', 'hasta_hoy')
        ->assertJsonPath('periodos.a.hasta', '2026-11-30')->assertJsonPath('periodos.b.hasta', '2026-10-31')
        ->assertJsonPath('compras.total.a', '6000.00')->assertJsonPath('compras.total.b', '4000.00')
        ->assertJsonPath('compras.total.variacion.absoluta', '2000.00')->assertJsonPath('compras.total.variacion.porcentaje', 50);
});

it('S-147: «Elegir mes» y los meses de distinto largo respetan el último día del mes', function () {
    s147Sembrar();
    s147Compra('2026-02-10', 1, 3000);
    Carbon::setTestNow('2026-03-31 15:00:00');

    $r = s147(['periodo' => '2026-03', 'comparar' => '2026-02', 'alcance' => 'hasta_hoy'])->assertOk();

    $r->assertJsonPath('periodos.a.hasta', '2026-03-31')->assertJsonPath('periodos.b.hasta', '2026-02-28')->assertJsonPath('periodos.b.dias', 28);
});

it('S-147: variación con B = 0 con datos es «nuevo» sin porcentaje; con A y B en 0 es «sin base»', function () {
    s147Sembrar();
    s147Compra('2026-10-15', 1, 1000); // el sistema ya existía; noviembre sin compras
    s147Compra('2026-12-01', 1, 9000);

    $r = s147(['periodo' => '2026-12', 'comparar' => '2026-11'])->assertOk();

    $r->assertJsonPath('compras.total.b', '0.00')->assertJsonPath('compras.total.variacion.estado', 'nuevo')
        ->assertJsonPath('compras.total.variacion.porcentaje', null)->assertJsonPath('compras.total.variacion.absoluta', '9000.00')
        ->assertJsonPath('ventas.total.variacion.estado', 'sin_base')->assertJsonPath('ventas.total.variacion.absoluta', '0.00');
});

it('S-147: la variación se calcula en una sola función, al peso y a 1 decimal, con signo', function () {
    expect(VariacionComparativa::calcular('12000', '10000', true))->toBe(['absoluta' => '2000.00', 'porcentaje' => 20.0, 'estado' => 'normal'])
        ->and(VariacionComparativa::calcular('1', '3', true)['porcentaje'])->toBe(-66.7)
        ->and(VariacionComparativa::calcular('20000', '30000', true)['absoluta'])->toBe('-10000.00')
        ->and(VariacionComparativa::calcular('5', '-10', true)['porcentaje'])->toBe(150.0)
        ->and(VariacionComparativa::calcular('5', '0', false)['estado'])->toBe('sin_datos');
});

it('S-147: los proveedores del gráfico son los 5 mayores y «Otros»', function () {
    s147Sembrar();
    s147Compra('2026-12-01', 1, 5000);
    foreach (range(1, 6) as $i) {
        $proveedor = \App\Models\Proveedor::factory()->create(['nombre' => "Proveedor $i"]);
        $ref = referencia('RN-4410')->replicate(['codigo_referencia', 'existencia'])->fill(['proveedor_id' => $proveedor->id, 'codigo_referencia' => "X147-$i", 'existencia' => 0]);
        $ref->save();
        compra($ref, 1, 1000 * $i, ['fecha' => '2026-12-02']);
    }

    $lista = s147(['periodo' => '2026-12'])->assertOk()->json('compras.proveedores');

    expect($lista)->toHaveCount(6)->and(end($lista)['nombre'])->toBe('Otros')->and($lista[0]['a'])->toBe('6000.00');
});

it('S-147: valida los parámetros: sin meses futuros ni el mismo mes', function () {
    s147(['periodo' => '2027-01'])->assertUnprocessable()->assertJsonValidationErrors('periodo');
    s147(['periodo' => '2026-12', 'comparar' => '2026-12'])->assertUnprocessable()->assertJsonValidationErrors('comparar');
    s147(['comparar' => 'otro'])->assertUnprocessable()->assertJsonValidationErrors('comparar');
    s147(['alcance' => 'ayer'])->assertUnprocessable()->assertJsonValidationErrors('alcance');
});

it('S-147: sin N+1: las consultas no crecen con la cantidad de documentos', function () {
    s147Sembrar();
    $contar = function () {
        $n = 0;
        DB::listen(function () use (&$n) { $n++; });
        s147(['periodo' => '2026-12'])->assertOk();

        return $n;
    };
    s147Compra('2026-12-01', 1, 1000);
    $pocas = $contar();
    foreach (range(1, 8) as $i) {
        s147Compra('2026-12-02', 1, 1000 + $i);
        s147Venta('2026-12-02');
    }

    expect($contar())->toBeLessThanOrEqual($pocas + 4); // las líneas se leen por lote; no una consulta por documento
});
