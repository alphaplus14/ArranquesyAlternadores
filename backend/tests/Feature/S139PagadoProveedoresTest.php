<?php

use App\Enums\Rol;
use App\Models\Ingreso;
use App\Models\PagoAnulacion;
use App\Models\PagoProveedor;
use App\Models\Proveedor;
use App\Models\User;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

/*
 * S-139 (RF-17, RF-18, RF-29): GET /api/reportes/pagos-proveedores, solo consulta. Pagos a proveedores por la fecha del pago,
 * en detalle, por mes (con acumulado desde `desde`) o por proveedor (con su saldo actual); totales de todo lo filtrado que
 * no dependen de la vista, la página ni el estado; un pago anulado nunca suma al total pagado (regla 8).
 */

beforeEach(function () {
    sembrarDemo();
    Carbon::setTestNow('2026-10-20 10:00:00');
    $this->contable = actuarComo(Rol::Contable);
});

afterEach(fn () => Carbon::setTestNow());

function s139Pago(Proveedor $proveedor, int $valor, string $fecha, array $extra = [], ?\App\Models\CuentaPago $cuenta = null): PagoProveedor
{
    return pagoHistorico($proveedor->id, $valor, $fecha, $cuenta);
}

function s139Anular(PagoProveedor $pago, string $motivo = 'Pago duplicado'): void
{
    PagoAnulacion::create(['pago_id' => $pago->id, 'motivo' => $motivo, 'usuario_id' => User::factory()->rol(Rol::Admin)->create()->id]);
}

function s139(array $params = [])
{
    return test()->getJson('/api/reportes/pagos-proveedores?'.http_build_query(['desde' => '2026-01-01', 'hasta' => '2026-12-31', ...$params]))->assertOk();
}

function s139Ids(array $params = []): array
{
    return collect(s139($params)->json('data'))->pluck('id')->all();
}

it('S-139: el detalle trae una fila por pago, más reciente primero, con cuenta, documento y anulación', function () {
    $prov = Proveedor::factory()->create(['nombre' => 'Eléctricos del Sur']);
    $banco = cuentaBanco();
    $a = s139Pago($prov, 100000, '2026-10-02');
    $b = s139Pago($prov, 250000, '2026-10-10', [], $banco);
    s139Anular($a, 'Se digitó dos veces');

    $filas = collect(s139(['estado' => 'todos'])->json('data'));
    expect($filas->pluck('id')->all())->toBe([$b->id, $a->id]);
    $fila = $filas->firstWhere('id', $a->id);
    expect($fila['anulado'])->toBeTrue()
        ->and($fila['anulacion']['motivo'])->toBe('Se digitó dos veces')
        ->and($fila['proveedor']['nombre'])->toBe('Eléctricos del Sur')
        ->and($fila['documento'])->toBeNull() // pago anterior a S-79
        ->and($filas->firstWhere('id', $b->id)['cuenta']['nombre'])->toBe($banco->nombre);
});

it('S-139: un pago anulado nunca suma al total pagado; el estado solo decide las filas', function () {
    $prov = Proveedor::factory()->create();
    s139Pago($prov, 1000, '2026-10-05');
    $anulado = s139Pago($prov, 400, '2026-10-06');
    s139Anular($anulado);

    foreach (['vigentes', 'anulados', 'todos'] as $estado) {
        expect(s139(['estado' => $estado])->json('totales'))->toMatchArray([
            'total_pagado' => '1000.00', 'cantidad_pagos' => 1, 'proveedores' => 1, 'total_anulado' => '400.00', 'cantidad_anulados' => 1,
        ]);
    }
    expect(s139Ids())->toHaveCount(1)->and(s139Ids(['estado' => 'anulados']))->toBe([$anulado->id])->and(s139Ids(['estado' => 'todos']))->toHaveCount(2);
});

it('S-139: por mes agrupa en SQL, separa lo anulado y el acumulado cuenta desde `desde` (no desde el primer pago)', function () {
    $prov = Proveedor::factory()->create();
    s139Pago($prov, 50000, '2025-12-15'); // fuera del rango: no entra al acumulado
    s139Pago($prov, 100000, '2026-01-10');
    s139Pago($prov, 200000, '2026-01-31');
    s139Anular(s139Pago($prov, 70000, '2026-01-20'));
    s139Pago($prov, 300000, '2026-03-02');

    $r = s139(['vista' => 'por_mes', 'orden' => 'mes_asc', 'estado' => 'todos']);
    $filas = collect($r->json('data'))->keyBy('mes');
    expect($filas->keys()->all())->toBe(['2026-01', '2026-03'])
        ->and($filas['2026-01'])->toMatchArray(['pagos' => 2, 'pagado' => '300000.00', 'cantidad_anulados' => 1, 'anulado' => '70000.00', 'acumulado' => '300000.00'])
        ->and($filas['2026-03'])->toMatchArray(['pagos' => 1, 'pagado' => '300000.00', 'acumulado' => '600000.00']);
    // Con un rango que abarca diciembre, el acumulado empieza en diciembre.
    $con = collect(s139(['vista' => 'por_mes', 'orden' => 'mes_asc', 'desde' => '2025-12-01'])->json('data'))->keyBy('mes');
    expect($con['2026-03']['acumulado'])->toBe('650000.00');
});

it('S-139: el acumulado y el total no cambian con la página ni con la vista', function () {
    $prov = Proveedor::factory()->create();
    foreach (range(1, 6) as $m) {
        s139Pago($prov, 1000 * $m, sprintf('2026-%02d-10', $m));
    }
    $paginas = collect(range(1, 3))->flatMap(fn ($p) => s139(['vista' => 'por_mes', 'orden' => 'mes_asc', 'por_pagina' => 2, 'page' => $p])->json('data'))->keyBy('mes');
    expect($paginas['2026-06']['acumulado'])->toBe('21000.00')->and($paginas['2026-02']['acumulado'])->toBe('3000.00');

    $totales = s139(['por_pagina' => 2])->json('totales');
    expect($totales)->toMatchArray(['total_pagado' => '21000.00', 'cantidad_pagos' => 6])
        ->and(s139(['por_pagina' => 2, 'page' => 3])->json('totales'))->toBe($totales)
        ->and(s139(['vista' => 'por_mes'])->json('totales'))->toBe($totales)
        ->and(s139(['vista' => 'por_proveedor'])->json('totales'))->toBe($totales)
        ->and(s139(['estado' => 'todos'])->json('totales'))->toBe($totales);
});

it('S-139: el límite de mes usa los días de Bogotá (31 de octubre 9 p. m. en Bogotá aún es octubre)', function () {
    // 01-nov 02:00 UTC = 31-oct 21:00 en Bogotá.
    Carbon::setTestNow('2026-11-01 02:00:00');
    $prov = Proveedor::factory()->create();
    $oct = s139Pago($prov, 100, '2026-10-31');
    s139Pago($prov, 200, '2026-11-01');

    // Sin rango: el detalle toma el mes en curso de Bogotá (octubre).
    expect(collect($this->getJson('/api/reportes/pagos-proveedores')->assertOk()->json('data'))->pluck('id')->all())->toBe([$oct->id]);
    // Por mes: el año en curso (Bogotá).
    $meses = collect($this->getJson('/api/reportes/pagos-proveedores?vista=por_mes')->assertOk()->json('data'))->pluck('mes')->all();
    expect($meses)->toBe(['2026-10']);
});

it('S-139: desde y hasta son inclusivos y vacíos significan «todo»', function () {
    $prov = Proveedor::factory()->create();
    $a = s139Pago($prov, 1, '2025-06-30');
    $b = s139Pago($prov, 2, '2026-10-01');
    $c = s139Pago($prov, 3, '2026-10-31');

    expect(s139Ids(['desde' => '2026-10-01', 'hasta' => '2026-10-31']))->toBe([$c->id, $b->id]);
    $todo = $this->getJson('/api/reportes/pagos-proveedores?desde=&hasta=')->assertOk()->json('data');
    expect(collect($todo)->pluck('id')->all())->toBe([$c->id, $b->id, $a->id]);
});

it('S-139: filtra por proveedor, cuenta y q (documento, referencia, nota, nombre y NIT)', function () {
    $ana = Proveedor::factory()->create(['nombre' => 'José Peña Repuestos', 'nit' => '900.123.456']);
    $beto = Proveedor::factory()->create(['nombre' => 'Beto SAS', 'nit' => '800.555.111']);
    $banco = cuentaBanco();
    $p1 = s139Pago($ana, 100, '2026-10-02');
    $p2 = s139Pago($beto, 200, '2026-10-03', [], $banco);
    $p3 = s139Pago($beto, 300, '2026-10-04');
    DB::table('pagos_proveedores')->where('id', $p3->id)->update(['referencia' => 'TRF-889', 'nota' => 'Consignación Bancolombia']);
    $compra = compra(referencia('RN-4410'), 2, 5000, aCredito());
    $conDocumento = pagar($compra->proveedor_id, 1000)->assertCreated()->json('id');

    expect(s139Ids(['proveedor_id' => $beto->id]))->toBe([$p3->id, $p2->id])
        ->and(s139Ids(['cuenta_pago_id' => $banco->id]))->toBe([$p2->id])
        ->and(s139Ids(['q' => 'jose pena']))->toBe([$p1->id])
        ->and(s139Ids(['q' => '900123456']))->toBe([$p1->id])
        ->and(s139Ids(['q' => 'trf-889']))->toBe([$p3->id])
        ->and(s139Ids(['q' => 'consignacion']))->toBe([$p3->id])
        ->and(s139Ids(['q' => $compra->numero_documento]))->toBe([$conDocumento]);
});

it('S-139: por proveedor agrupa, ordena y su saldo actual coincide con GET /proveedores/{id}/saldo', function () {
    $compra = compra(referencia('RN-4410'), 10, 10000, aCredito());
    $p = Proveedor::findOrFail($compra->proveedor_id);
    pagar($p->id, 30000)->assertCreated();
    s139Anular(PagoProveedor::latest('id')->first());
    pagar($p->id, 20000)->assertCreated();
    $otro = Proveedor::factory()->create(['nombre' => 'AAA Sin deuda']);
    s139Pago($otro, 500, '2026-10-05');

    $filas = collect(s139(['vista' => 'por_proveedor', 'desde' => '', 'hasta' => ''])->json('data'));
    expect($filas->pluck('proveedor.id')->first())->toBe($p->id) // mayor pagado primero
        ->and(collect(s139(['vista' => 'por_proveedor', 'orden' => 'nombre'])->json('data'))->first()['proveedor']['nombre'])->toBe('AAA Sin deuda');
    $fila = $filas->firstWhere('proveedor.id', $p->id);
    expect($fila)->toMatchArray(['pagos' => 1, 'pagado' => '20000.00'])->and($fila['anulado'])->toBe('0.00');
    foreach ([$p, $otro] as $prov) {
        $saldo = $this->getJson("/api/proveedores/{$prov->id}/saldo")->assertOk()->json('saldo');
        expect($filas->firstWhere('proveedor.id', $prov->id)['saldo_actual'])->toBe($saldo);
    }
});

it('S-139: pagina sin repetir ni saltar pagos de la misma fecha', function () {
    $prov = Proveedor::factory()->create();
    $ids = collect(range(1, 7))->map(fn () => s139Pago($prov, 100, '2026-10-15')->id);

    $vistos = collect(range(1, 3))->flatMap(fn ($p) => s139Ids(['por_pagina' => 3, 'page' => $p]))->all();
    expect($vistos)->toHaveCount(7)->and(collect($vistos)->unique()->count())->toBe(7)->and(collect($vistos)->sort()->values()->all())->toBe($ids->sort()->values()->all());
});

it('S-139: es de solo lectura y por rol: contable y admin 200; mostrador y logística 403', function () {
    s139Pago(Proveedor::factory()->create(), 100, '2026-10-02');
    $antes = [PagoProveedor::count(), PagoAnulacion::count()];

    $this->getJson('/api/reportes/pagos-proveedores')->assertOk();
    actuarComo(Rol::Admin);
    $this->getJson('/api/reportes/pagos-proveedores')->assertOk();
    foreach ([Rol::Mostrador, Rol::Logistica] as $rol) {
        actuarComo($rol);
        $this->getJson('/api/reportes/pagos-proveedores')->assertForbidden();
    }
    actuarComo(Rol::Contable);
    $this->postJson('/api/reportes/pagos-proveedores', [])->assertStatus(405);
    expect([PagoProveedor::count(), PagoAnulacion::count()])->toBe($antes);
});

it('S-139: valida los parámetros (vista, rango invertido, estado)', function () {
    $this->getJson('/api/reportes/pagos-proveedores?vista=otra')->assertUnprocessable();
    $this->getJson('/api/reportes/pagos-proveedores?desde=2026-10-10&hasta=2026-10-01')->assertUnprocessable();
    $this->getJson('/api/reportes/pagos-proveedores?estado=raro')->assertUnprocessable();
});

it('S-139: con 10 000 pagos en dos años responde bajo 800 ms y sin consultas por fila', function () {
    $prov = Proveedor::factory()->create();
    $cuenta = cuentaEfectivo();
    // Lotes de 1000 (sin armar un arreglo de 10 000 filas): la suite completa corre con poca memoria.
    foreach (range(0, 9) as $lote) {
        $filas = [];
        foreach (range($lote * 1000, $lote * 1000 + 999) as $n) {
            $filas[] = [
                'proveedor_id' => $prov->id, 'fecha' => Carbon::parse('2025-01-01')->addDays($n % 700)->toDateString(), 'valor' => 1000 + $n,
                'medio' => 'efectivo', 'cuenta_pago_id' => $cuenta->id, 'usuario_id' => $this->contable->id, 'created_at' => now(),
            ];
        }
        DB::table('pagos_proveedores')->insert($filas);
        unset($filas);
    }

    foreach (['detalle', 'por_mes', 'por_proveedor'] as $vista) {
        DB::enableQueryLog();
        $t = microtime(true);
        s139(['vista' => $vista, 'desde' => '2025-01-01', 'hasta' => '2026-12-31']);
        $ms = (microtime(true) - $t) * 1000;
        $consultas = count(DB::getQueryLog());
        DB::disableQueryLog();
        fwrite(STDERR, sprintf("S-139 %s: %.0f ms, %d consultas\n", $vista, $ms, $consultas));
        expect($ms)->toBeLessThan(800)->and($consultas)->toBeLessThan(30);
    }
});
