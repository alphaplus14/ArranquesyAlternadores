<?php

use App\Enums\Rol;
use App\Models\Categoria;
use App\Models\Cliente;
use App\Models\Proveedor;
use App\Models\Referencia;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

/*
 * S-149 (RF-07, RF-29, RF-30, RF-23, RF-26): informe «Devoluciones» y su efecto en los informes. Hoy en las pruebas:
 * jueves 10-dic-2026, 10:00 en Bogotá. Precios con IVA incluido, como se vendió.
 */

beforeEach(function () {
    Carbon::setTestNow('2026-12-10 15:00:00');
    sembrarDemo();
});

afterEach(fn () => Carbon::setTestNow());

/** Referencia con proveedor, categoría y calidad propios, y `n` unidades. */
function s149Ref(string $codigo, int $n, int $precio, ?Proveedor $prov = null, ?Categoria $cat = null, ?string $calidad = null): Referencia
{
    $ref = Referencia::factory()->create(array_filter([
        'codigo_referencia' => $codigo, 'precio_venta' => $precio, 'calidad' => $calidad,
        'proveedor_id' => $prov?->id, 'categoria_id' => $cat?->id,
    ], fn ($v) => $v !== null));
    ingresar($ref, $n);

    return $ref->refresh();
}

/** Devolución (o anulación) como mostrador: devuelve la respuesta. */
function s149Revertir(int $ventaId, ?int $itemId = null, string $motivo = 'Producto defectuoso', string $tipo = 'devolucion', Rol $rol = Rol::Mostrador)
{
    actuarComo($rol);

    return test()->postJson("/api/ventas/{$ventaId}/reversos", array_filter(['tipo' => $tipo, 'motivo' => $motivo, 'venta_item_id' => $itemId], fn ($v) => $v !== null));
}

function s149Informe(array $params = [], Rol $rol = Rol::Contable)
{
    actuarComo($rol);

    return test()->getJson('/api/contable/informes/devoluciones?'.http_build_query($params));
}

it('RF-07 / S-149: matriz de efecto: contado y crédito, total y parcial, reflejados en ventas netas, cartera y caja', function () {
    $ref = s149Ref('DEV-1', 8, 100000);
    $c = codigosS38($ref);
    $cliente = Cliente::factory()->create();
    [$vA, $itA] = venderS38([$c[0], $c[1]]);                                            // contado 200.000
    [$vC, $itC] = venderS38([$c[2], $c[3]], $cliente);                                  // crédito 200.000
    actuarComo(Rol::Admin);
    $antes = $this->getJson('/api/contable/comparativo?periodo=2026-12&alcance=mes_completo')->json();
    $cajaAntes = $this->getJson('/api/caja/dias/2026-12-10')->json('resumen');
    expect($antes['ventas']['total']['a'])->toBe('400000.00')->and($antes['cartera']['por_cobrar']['a'])->toBe('200000.00')
        ->and($cajaAntes['total_ingreso_dia'])->toBe('400000.00');

    s149Revertir($vA, $itA[0])->assertOk();   // contado parcial
    s149Revertir($vC, $itC[0])->assertOk();   // crédito parcial

    actuarComo(Rol::Admin);
    $d = $this->getJson('/api/contable/comparativo?periodo=2026-12&alcance=mes_completo')->json();
    $caja = $this->getJson('/api/caja/dias/2026-12-10')->json('resumen');
    expect($d['ventas']['total']['a'])->toBe('200000.00')                 // netas de las dos devoluciones
        ->and($d['ventas']['contado']['a'])->toBe('100000.00')
        ->and($d['ventas']['credito']['a'])->toBe('100000.00')
        ->and($d['cartera']['por_cobrar']['a'])->toBe('100000.00')        // la de crédito baja la cartera
        ->and($caja['devoluciones'])->toBe('100000.00')                   // la de contado sale del efectivo
        ->and($caja['efectivo']['neto'])->toBe('100000.00')
        ->and($caja['total_ingreso_dia'])->toBe('300000.00')              // S-149 (A): resta la de contado, no la de crédito
        ->and($caja['faltante_meta'])->toBe(bcsub('10900000.00', '300000.00', 2));

    s149Revertir($vA)->assertOk();            // contado total (lo que quedaba)
    s149Revertir($vC)->assertOk();            // crédito total
    actuarComo(Rol::Admin);
    $f = $this->getJson('/api/contable/comparativo?periodo=2026-12&alcance=mes_completo')->json();
    expect($f['ventas']['total']['a'])->toBe('0.00')->and($f['cartera']['por_cobrar']['a'])->toBe('0.00')
        ->and($this->getJson('/api/caja/dias/2026-12-10')->json('resumen.total_ingreso_dia'))->toBe('200000.00'); // 400.000 − 200.000 de contado

    // El informe suma las cuatro devoluciones: 2 de contado y 2 de crédito, de 100.000 cada ítem.
    $r = s149Informe()->assertOk();
    expect($r->json('resumen.unidades'))->toBe(4)->and($r->json('resumen.valor'))->toBe('400000.00')
        ->and($r->json('resumen.valor_contado'))->toBe('200000.00')->and($r->json('resumen.valor_credito'))->toBe('200000.00')
        ->and($r->json('resumen.vendido'))->toBe('400000.00')->and($r->json('resumen.tasa'))->toEqual(100)
        ->and($r->json('totales'))->toMatchArray(['unidades' => 4, 'valor' => '400000.00']);
});

it('RF-29 / S-149: la tabla trae venta, días, cliente, referencia, proveedor, cantidad, valor, motivo y usuario; mes vigente por defecto', function () {
    $prov = Proveedor::factory()->create(['nombre' => 'Delco Remy']);
    $ref = s149Ref('DEV-2', 5, 90000, $prov, null, 'fino');
    $c = codigosS38($ref);
    $cliente = Cliente::factory()->create(['nombre' => 'Talleres Henry']);
    [$v, $it] = venderS38([$c[0], $c[1]], $cliente);
    Carbon::setTestNow('2026-12-12 15:00:00');
    s149Revertir($v, $it[0], 'Ya no lo necesita')->assertOk();

    $r = s149Informe()->assertOk();
    expect($r->json('resumen.desde'))->toBe('2026-12-01')->and($r->json('resumen.hasta'))->toBe('2026-12-12')
        ->and($r->json('data'))->toHaveCount(1);
    $fila = $r->json('data.0');
    expect($fila)->toMatchArray([
        'venta_id' => $v, 'fecha' => '2026-12-12', 'fecha_venta' => '2026-12-10', 'dias' => 2, 'cliente' => 'Talleres Henry',
        'forma_pago' => 'credito', 'proveedor' => 'Delco Remy', 'cantidad' => 1, 'valor' => '90000.00', 'motivo' => 'Ya no lo necesita',
    ])->and($fila['referencia']['codigo'])->toBe('DEV-2')->and($fila['usuario'])->not->toBeNull();

    // Otro mes: sin devoluciones, con ventas.
    $vacio = s149Informe(['desde' => '2026-11-01', 'hasta' => '2026-11-30'])->assertOk();
    expect($vacio->json('data'))->toBe([])->and($vacio->json('resumen.valor'))->toBe('0.00')->and($vacio->json('resumen.tasa'))->toBeNull();
});

it('RF-29 / S-149: filtra por motivo, tipo de venta, cliente, categoría, proveedor, calidad, usuario y búsqueda', function () {
    $p1 = Proveedor::factory()->create();
    $p2 = Proveedor::factory()->create();
    $cat1 = Categoria::factory()->create();
    $cat2 = Categoria::factory()->create();
    $r1 = s149Ref('FIL-A', 4, 50000, $p1, $cat1, 'fino');
    $r2 = s149Ref('FIL-B', 4, 70000, $p2, $cat2, 'generico');
    $cl = Cliente::factory()->create();
    [$v1, $i1] = venderS38([codigosS38($r1)[0]]);                // contado, A
    [$v2, $i2] = venderS38([codigosS38($r2)[0]], $cl);           // crédito, B
    s149Revertir($v1, $i1[0], 'Producto equivocado')->assertOk();
    s149Revertir($v2, $i2[0], 'Ya no lo necesita')->assertOk();

    $n = fn (array $p) => count(s149Informe($p)->assertOk()->json('data'));
    expect($n([]))->toBe(2)
        ->and($n(['motivo' => 'Producto equivocado']))->toBe(1)
        ->and($n(['tipo_venta' => 'contado']))->toBe(1)
        ->and($n(['tipo_venta' => 'credito']))->toBe(1)
        ->and($n(['cliente_id' => $cl->id]))->toBe(1)
        ->and($n(['categoria_id' => $cat1->id]))->toBe(1)
        ->and($n(['proveedor_id' => $p2->id]))->toBe(1)
        ->and($n(['calidad' => 'fino']))->toBe(1)
        ->and($n(['usuario_id' => s149Informe()->json('opciones.usuarios.0.id')]))->toBe(1)
        ->and($n(['q' => 'fil-b']))->toBe(1)
        ->and($n(['q' => (string) $v1]))->toBe(1);
    // La tasa se acota igual: con el proveedor 2 solo cuenta lo vendido de ese proveedor.
    $r = s149Informe(['proveedor_id' => $p2->id]);
    expect($r->json('resumen.vendido'))->toBe('70000.00')->and($r->json('resumen.tasa'))->toEqual(100);
});

it('RF-07 / S-149: no son devolución una venta abierta, un ítem quitado antes del cierre ni una venta descartada; el solo valor sí', function () {
    $ref = s149Ref('NOD-1', 6, 40000);
    $c = codigosS38($ref);
    // Ítem quitado de una venta abierta y luego cerrada con otro: el quitado nunca se vendió.
    actuarComo(Rol::Mostrador);
    $venta = abrirVenta();
    $i1 = $this->postJson("/api/ventas/{$venta}/escanear", ['codigo_barras' => $c[0], 'metodo_captura' => 'escaneado'])->json('venta_item_id');
    $this->postJson("/api/ventas/{$venta}/escanear", ['codigo_barras' => $c[1], 'metodo_captura' => 'escaneado'])->assertCreated();
    s149Revertir($venta, $i1, 'Me equivoqué', 'anulacion')->assertOk();
    Carbon::setTestNow('2026-12-10 15:01:00'); // el cierre es posterior a quitar el ítem
    actuarComo(Rol::Mostrador);
    cerrarVenta($venta)->assertOk();
    // Venta abierta con un ítem quitado.
    [$vAbierta, $ia] = venderS38([$c[2]], null, false);
    s149Revertir($vAbierta, $ia[0], 'Me equivoqué', 'anulacion')->assertOk();

    $r = s149Informe()->assertOk();
    expect($r->json('data'))->toBe([])->and($r->json('resumen.valor'))->toBe('0.00')
        ->and($r->json('resumen.vendido'))->toBe('40000.00');   // solo el ítem que sí quedó vendido

    // S-73: la anulación de un registro de solo valor sí entra, sin referencia.
    $cliente = Cliente::factory()->create();
    actuarComo(Rol::Mostrador);
    $solo = $this->postJson('/api/ventas/credito', ['cliente_id' => $cliente->id, 'tipo_documento' => 'factura', 'valor_total' => 500000])->assertCreated()->json('id');
    s149Revertir($solo, null, 'Factura mal digitada', 'anulacion', Rol::Admin)->assertOk();
    $r = s149Informe()->assertOk();
    expect($r->json('data'))->toHaveCount(1)->and($r->json('data.0.referencia'))->toBeNull()->and($r->json('data.0.valor'))->toBe('500000.00')
        ->and($r->json('resumen.valor_credito'))->toBe('500000.00')->and($r->json('resumen.vendido'))->toBe('540000.00')
        ->and($r->json('bloques.sin_atribuir'))->toBe(['devoluciones' => 1, 'valor' => '500000.00']);
    // Con un filtro de producto el solo valor no entra (no tiene referencia).
    expect(s149Informe(['categoria_id' => $ref->categoria_id])->json('data'))->toBe([]);
});

it('S-149: la tasa es null («—») si el período no tuvo ventas, y los bloques traen motivo, referencias, proveedor, calidad, categoría, usuario y evolución', function () {
    $r = s149Informe(['desde' => '2026-10-01', 'hasta' => '2026-10-31'])->assertOk();
    expect($r->json('resumen.vendido'))->toBe('0.00')->and($r->json('resumen.tasa'))->toBeNull()
        ->and($r->json('bloques.por_motivo'))->toBe([])->and($r->json('bloques.evolucion'))->toHaveCount(6)
        ->and($r->json('bloques.dias_promedio'))->toBeNull();

    $prov = Proveedor::factory()->create();
    $refs = collect(range(1, 7))->map(fn ($i) => s149Ref("TOP-{$i}", 3, 10000 * $i, $prov, null, $i % 2 ? 'fino' : null));
    foreach ($refs as $i => $ref) {
        [$v, $it] = venderS38([codigosS38($ref)[0]]);
        s149Revertir($v, $it[0], $i < 4 ? 'Producto defectuoso' : 'Ya no lo necesita')->assertOk();
    }
    $b = s149Informe()->assertOk()->json('bloques');
    expect($b['por_motivo'])->toHaveCount(2)->and($b['por_motivo'][0]['motivo'])->toBe('Ya no lo necesita')
        ->and($b['referencias'])->toHaveCount(6)                              // top 5 + «Otros»
        ->and($b['referencias'][5]['codigo'])->toBe('Otros')
        ->and($b['por_proveedor'][0]['tasa'])->toEqual(100)
        ->and(collect($b['por_calidad'])->pluck('clave')->sort()->values()->all())->toBe(['fino', 'sin_calidad'])
        ->and($b['por_usuario'])->toHaveCount(7)->and($b['por_usuario'][0]['devoluciones'])->toBe(1)
        ->and($b['evolucion'][5]['mes'])->toBe('2026-12')->and($b['evolucion'][5]['valor'])->toBe('280000.00')
        ->and($b['evolucion'][0]['mes'])->toBe('2026-07')->and($b['dias_promedio'])->toEqual(0);
});

it('S-149: la variación compara con el mismo tramo del mes anterior', function () {
    $ref = s149Ref('VAR-1', 6, 100000);
    $c = codigosS38($ref);
    Carbon::setTestNow('2026-11-05 15:00:00');
    [$vn, $in] = venderS38([$c[0], $c[1]]);
    s149Revertir($vn, $in[0])->assertOk();
    Carbon::setTestNow('2026-12-05 15:00:00');
    [$vd, $id] = venderS38([$c[2], $c[3]]);
    s149Revertir($vd, $id[0])->assertOk();
    s149Revertir($vd, $id[1])->assertOk();

    $r = s149Informe(['desde' => '2026-12-01', 'hasta' => '2026-12-10'])->assertOk();
    expect($r->json('resumen.valor'))->toBe('200000.00')
        ->and($r->json('resumen.anterior'))->toMatchArray(['desde' => '2026-11-01', 'hasta' => '2026-11-10', 'valor' => '100000.00', 'tasa' => 50])
        ->and($r->json('resumen.variacion_valor'))->toMatchArray(['estado' => 'normal', 'porcentaje' => 100])
        ->and($r->json('resumen.variacion_tasa_puntos'))->toEqual(50);
});

it('RF-14 / S-149: permisos del informe: contable y admin 200; mostrador y logística 403; la tarjeta del panel es solo del admin', function () {
    foreach ([Rol::Contable, Rol::Admin] as $rol) {
        s149Informe([], $rol)->assertOk();
    }
    foreach ([Rol::Mostrador, Rol::Logistica] as $rol) {
        s149Informe([], $rol)->assertForbidden();
    }
    actuarComo(Rol::Admin);
    $this->getJson('/api/panel/devoluciones?desde=2026-12-01&hasta=2026-12-31')->assertOk()->assertJsonStructure(['unidades', 'valor', 'tasa', 'anterior', 'variacion_valor']);
    foreach ([Rol::Contable, Rol::Mostrador, Rol::Logistica] as $rol) {
        actuarComo($rol);
        $this->getJson('/api/panel/devoluciones')->assertForbidden();
    }
    actuarComo(Rol::Contable);
    $this->getJson('/api/contable/informes/devoluciones?hasta=2026-11-01&desde=2026-12-01')->assertUnprocessable();
});

it('RF-15 / S-149: sin N+1: las consultas no crecen con las filas', function () {
    $ref = s149Ref('NPL-1', 12, 10000);
    $c = codigosS38($ref);
    $contar = function () {
        $n = 0;
        DB::listen(function () use (&$n) {
            $n++;
        });
        s149Informe()->assertOk();

        return $n;
    };
    [$v, $it] = venderS38(array_slice($c, 0, 2));
    s149Revertir($v, $it[0])->assertOk();
    $pocas = $contar();
    foreach ([[2, 3], [4, 5], [6, 7], [8, 9]] as [$a, $b]) {
        [$v, $it] = venderS38([$c[$a], $c[$b]]);
        s149Revertir($v, $it[0])->assertOk();
        s149Revertir($v, $it[1])->assertOk();
    }
    expect(s149Informe()->json('data'))->toHaveCount(9)->and($contar())->toBeLessThanOrEqual($pocas + 2);
});

it('RF-23 / S-149 (B): el Control del panel cuenta la anulación de una venta de solo valor', function () {
    $cliente = Cliente::factory()->create();
    actuarComo(Rol::Mostrador);
    $solo = $this->postJson('/api/ventas/credito', ['cliente_id' => $cliente->id, 'tipo_documento' => 'factura', 'valor_total' => 500000])->assertCreated()->json('id');
    s149Revertir($solo, null, 'Factura mal digitada', 'anulacion', Rol::Admin)->assertOk();
    actuarComo(Rol::Admin);
    $r = $this->getJson('/api/panel/control?desde=2026-12-01&hasta=2026-12-31&refrescar=1')->assertOk();
    expect($r->json('reversos.anulacion'))->toBe(['reversos' => 1, 'items' => 0, 'valor' => '500000.00']);
});

it('RF-29 / S-149: el Comparativo trae el bloque de devoluciones (valor, unidades y tasa de A y B) y sus ventas ya son netas', function () {
    $ref = s149Ref('CMP-1', 6, 100000);
    $c = codigosS38($ref);
    Carbon::setTestNow('2026-11-05 15:00:00');
    [$vn, $in] = venderS38([$c[0], $c[1]]);
    s149Revertir($vn, $in[0])->assertOk();           // nov: vendido 200.000, devuelto 100.000 (50 %)
    Carbon::setTestNow('2026-12-05 15:00:00');
    [$vd, $id] = venderS38([$c[2], $c[3], $c[4]]);
    s149Revertir($vd, $id[0])->assertOk();           // dic: vendido 300.000, devuelto 100.000 (33,3 %)

    actuarComo(Rol::Contable);
    $r = $this->getJson('/api/contable/comparativo?periodo=2026-12&comparar=mes_anterior&alcance=mes_completo')->assertOk();
    expect($r->json('devoluciones.valor.a'))->toBe('100000.00')->and($r->json('devoluciones.valor.b'))->toBe('100000.00')
        ->and($r->json('devoluciones.unidades.a'))->toBe('1')->and($r->json('devoluciones.valor.variacion.estado'))->toBe('normal')
        ->and($r->json('devoluciones.tasa.a'))->toEqual(33.3)->and($r->json('devoluciones.tasa.b'))->toEqual(50)
        ->and($r->json('devoluciones.tasa.puntos'))->toEqual(-16.7)
        ->and($r->json('ventas.total.a'))->toBe('200000.00')->and($r->json('ventas.total.b'))->toBe('100000.00'); // netas de devoluciones
});
