<?php

use App\Enums\Rol;
use App\Enums\TipoCuentaPago;
use App\Models\CategoriaCaja;
use App\Models\Cliente;
use App\Models\CuentaPago;
use App\Models\Proveedor;
use App\Models\User;
use App\Services\CajaService;
use Carbon\Carbon;
use Illuminate\Support\Facades\DB;

/*
 * S-88 / S-49 / S-50 / S-51 / S-84 / S-98 (RF-24 a RF-26): el saldo anterior de las billeteras se calcula con
 * UNA consulta de SUM por origen (sin agrupar por día ni tocar ventas con ítems) y solo para quien lo ve.
 * El resultado visible tiene que ser IDÉNTICO al cálculo anterior: la copia del cálculo viejo
 * (`agregados` por día + neto de la cuenta) está en este archivo como referencia y se compara en varios
 * días. Los datos se escriben directo en las tablas para controlar el día de cada movimiento.
 */

beforeEach(function () {
    Carbon::setTestNow('2026-11-20 15:00:00'); // 10:00 en Bogotá
    sembrarDemo();
});

afterEach(fn () => Carbon::setTestNow());

/* ───────── Cálculo anterior (referencia): agregados por día + neto de la cuenta ───────── */

/** @return array<int, string> cuenta_pago_id => saldo al empezar $fecha, como se calculaba antes. */
function saldosBilleteraViejo(string $fecha): array
{
    $caja = app(CajaService::class);
    $cuentas = $caja->cuentas();
    $ids = $cuentas->filter(fn (CuentaPago $c) => $c->tipo === TipoCuentaPago::Billetera)->keys()->all();
    $saldos = array_fill_keys($ids, '0.00');
    $hasta = Carbon::parse($fecha)->subDay()->toDateString();
    if ($ids === [] || $hasta < '2000-01-01') {
        return $saldos;
    }

    foreach ($caja->agregados('2000-01-01', $hasta, $cuentas) as $a) {
        foreach ($ids as $id) {
            $mov = $a['movimientos'];
            $entra = '0.00';
            foreach ([
                $a['ventas'][$id] ?? '0',
                $a['recaudo'][$id] ?? '0',
                $mov['otro_ingreso'][$id] ?? '0',
                $mov['ingreso_externo'][$id] ?? '0',
                $a['abonos_empleados'][$id] ?? '0',
            ] as $valor) {
                $entra = bcadd($entra, (string) $valor, 2);
            }
            $sale = '0.00';
            foreach (['vario', 'fijo', 'financiero'] as $grupo) {
                $sale = bcadd($sale, (string) ($mov[$grupo][$id] ?? '0'), 2);
            }
            foreach ([$a['pagos_proveedores'][$id] ?? '0', $a['prestamos_empleados'][$id] ?? '0'] as $valor) {
                $sale = bcadd($sale, (string) $valor, 2);
            }
            $saldos[$id] = bcadd($saldos[$id], bcsub($entra, $sale, 2), 2);
        }
    }

    return $saldos;
}

/* ───────── Datos de varios días (hora de Bogotá = UTC − 5) ───────── */

/** Escribe un conjunto de movimientos en dos billeteras, un banco y el efectivo, en varios días. */
function sembrarCajaVariosDias(): array
{
    $usuario = User::factory()->rol(Rol::Mostrador)->create();
    $efectivo = cuentaEfectivo();
    $banco = cuentaBanco();
    $nequi = CuentaPago::where('nombre', 'Nequi')->firstOrFail();
    $dav = CuentaPago::create(['nombre' => 'Daviplata prueba', 'tipo' => TipoCuentaPago::Billetera, 'activa' => true]);
    $cliente = Cliente::factory()->create();
    $proveedor = Proveedor::factory()->create();
    $categoria = CategoriaCaja::query()->firstOrFail();
    $empleado = DB::table('empleados')->insertGetId(['nombre' => 'Empleado prueba', 'activo' => true, 'created_at' => now(), 'updated_at' => now()]);

    $venta = function (string $cerradaUtc, array $pagos, string $forma = 'contado') use ($usuario) {
        $id = DB::table('ventas')->insertGetId([
            'usuario_id' => $usuario->id, 'estado' => 'cerrada', 'forma_pago' => $forma,
            'cerrada_at' => $cerradaUtc, 'created_at' => $cerradaUtc, 'updated_at' => $cerradaUtc,
        ]);
        foreach ($pagos as [$cuenta, $valor]) {
            DB::table('venta_pagos')->insert(['venta_id' => $id, 'cuenta_pago_id' => $cuenta->id, 'valor' => $valor]);
        }

        return $id;
    };
    $movimiento = fn (string $fecha, string $grupo, CuentaPago $cuenta, string $valor) => DB::table('movimientos_caja')->insertGetId([
        'fecha' => $fecha, 'categoria_caja_id' => $categoria->id, 'grupo' => $grupo, 'concepto' => 'Prueba', 'valor' => $valor,
        'cuenta_pago_id' => $cuenta->id, 'usuario_id' => $usuario->id, 'created_at' => $fecha.' 15:00:00',
    ]);
    $anularMov = fn (string $tabla, int $id, string $utc, string $fk = 'movimiento_id') => DB::table($tabla)->insert([
        $fk => $id, 'motivo' => 'Prueba', 'usuario_id' => $usuario->id, 'created_at' => $utc,
    ]);

    // Ventas de contado (varias cuentas y días; 04:30 UTC del 11 es la noche del 10 en Bogotá) y una a crédito.
    $venta('2026-11-08 15:00:00', [[$nequi, '50000.00']]);
    $venta('2026-11-11 04:30:00', [[$nequi, '12345.67'], [$efectivo, '1000.00']]); // día 10 en Bogotá
    $venta('2026-11-11 05:30:00', [[$dav, '80000.50']]);                            // día 11 en Bogotá
    $venta('2026-11-14 18:00:00', [[$banco, '99999.99'], [$dav, '20000.00']]);
    $venta('2026-11-18 20:00:00', [[$nequi, '33333.33']]);
    $venta('2026-11-19 12:00:00', [], 'credito');
    $venta('2026-11-20 16:00:00', [[$nequi, '70000.00']]);                           // hoy

    // Abonos de clientes y pagos a proveedores (día de registro), uno de cada uno anulado otro día.
    $abono = fn (CuentaPago $c, string $valor, string $utc) => DB::table('abonos_clientes')->insertGetId([
        'cliente_id' => $cliente->id, 'venta_id' => null, 'fecha' => substr($utc, 0, 10), 'valor' => $valor, 'medio' => $c->tipo->medio(),
        'cuenta_pago_id' => $c->id, 'usuario_id' => $usuario->id, 'created_at' => $utc,
    ]);
    $pago = fn (CuentaPago $c, string $valor, string $utc) => DB::table('pagos_proveedores')->insertGetId([
        'proveedor_id' => $proveedor->id, 'ingreso_id' => null, 'fecha' => substr($utc, 0, 10), 'valor' => $valor, 'medio' => $c->tipo->medio(),
        'cuenta_pago_id' => $c->id, 'usuario_id' => $usuario->id, 'created_at' => $utc,
    ]);
    $abono($nequi, '15000.25', '2026-11-09 16:00:00');
    $anulado = $abono($dav, '7000.00', '2026-11-10 16:00:00');
    $anularMov('abono_anulaciones', $anulado, '2026-11-15 16:00:00', 'abono_id');
    $abono($efectivo, '4000.00', '2026-11-12 16:00:00');
    $pago($nequi, '22000.10', '2026-11-12 17:00:00');
    $pagoAnulado = $pago($dav, '9000.00', '2026-11-13 17:00:00');
    $anularMov('pago_anulaciones', $pagoAnulado, '2026-11-13 18:00:00', 'pago_id');
    $pago($banco, '3000.00', '2026-11-14 17:00:00');

    // Recaudo de documentos (S-76), uno anulado.
    $recaudo = fn (string $fecha, CuentaPago $c, string $valor) => DB::table('recaudos_documento')->insertGetId([
        'cuenta_pago_id' => $c->id, 'fecha' => $fecha, 'numero_documento' => 'F-'.random_int(1000, 9999), 'tipo_documento' => 'factura',
        'usuario_id' => $usuario->id, 'valor' => $valor, 'created_at' => $fecha.' 15:00:00', 'updated_at' => $fecha.' 15:00:00',
    ]);
    $recaudo('2026-11-12', $nequi, '40000.00');
    $recaudo('2026-11-13', $dav, '1234.56');
    $recaudoAnulado = $recaudo('2026-11-16', $nequi, '5000.00');
    $anularMov('recaudo_documento_anulaciones', $recaudoAnulado, '2026-11-16 18:00:00', 'recaudo_id');

    // Movimientos de caja: ingresos y gastos en billetera (el negocio solo deja otro ingreso fuera del efectivo;
    // los demás se escriben directo para cubrir todos los caminos del cálculo), uno anulado.
    $movimiento('2026-11-09', 'otro_ingreso', $nequi, '10000.00');
    $movimiento('2026-11-10', 'ingreso_externo', $dav, '25000.00');
    $movimiento('2026-11-12', 'vario', $nequi, '1500.75');
    $movimiento('2026-11-13', 'fijo', $dav, '2500.00');
    $movimiento('2026-11-15', 'financiero', $nequi, '800.00');
    $movimiento('2026-11-17', 'otro_ingreso', $efectivo, '300.00');
    $movimientoAnulado = $movimiento('2026-11-17', 'otro_ingreso', $nequi, '60000.00');
    $anularMov('movimiento_caja_anulaciones', $movimientoAnulado, '2026-11-17 20:00:00');
    $movimiento('2026-11-20', 'otro_ingreso', $nequi, '555.00'); // hoy

    // Empleados: préstamo y abono por caja en billetera, abono por nómina, uno anulado, y una apertura.
    $emp = fn (string $fecha, string $tipo, ?string $forma, ?CuentaPago $c, string $valor, bool $apertura = false) => DB::table('movimientos_empleado')->insertGetId([
        'empleado_id' => $empleado, 'fecha' => $fecha, 'tipo' => $tipo, 'forma' => $forma, 'cuenta_pago_id' => $c?->id, 'valor' => $valor,
        'apertura' => $apertura, 'usuario_id' => $usuario->id, 'created_at' => $fecha.' 15:00:00',
    ]);
    $emp('2026-11-09', 'prestamo', null, $nequi, '30000.00');
    $emp('2026-11-12', 'abono', 'caja', $nequi, '12000.00');
    $emp('2026-11-12', 'abono', 'nomina', null, '8000.00');
    $emp('2026-11-13', 'prestamo', null, $dav, '4000.00');
    $emp('2026-11-13', 'prestamo', null, $dav, '1111.11', true); // apertura: no toca la caja
    $empAnulado = $emp('2026-11-14', 'abono', 'caja', $dav, '3000.00');
    $anularMov('movimiento_empleado_anulaciones', $empAnulado, '2026-11-16 20:00:00');
    $emp('2026-11-19', 'abono', 'caja', $nequi, '700.00');

    return [$nequi, $dav];
}

function saldosAnterioresDeLaRespuesta(array $resumen): array
{
    return collect($resumen['cuentas'])->where('tipo', 'billetera')->mapWithKeys(fn ($c) => [(int) $c['cuenta_pago_id'] => $c['saldo_anterior']])->all();
}

it('S-88: el saldo anterior de cada billetera (una consulta por origen) es idéntico al cálculo por día de antes', function () {
    [$nequi, $dav] = sembrarCajaVariosDias();
    $caja = app(CajaService::class);

    $algunoNoCero = false;
    foreach (['2026-11-08', '2026-11-09', '2026-11-10', '2026-11-11', '2026-11-12', '2026-11-13', '2026-11-15', '2026-11-17', '2026-11-19', '2026-11-20', '2026-11-21', '2027-01-15'] as $fecha) {
        $viejo = saldosBilleteraViejo($fecha);
        $nuevo = saldosAnterioresDeLaRespuesta($caja->resumenDia($fecha, Rol::Admin));

        ksort($viejo);
        ksort($nuevo);
        expect($nuevo)->toBe($viejo, "saldo anterior al {$fecha}");
        $algunoNoCero = $algunoNoCero || collect($viejo)->contains(fn ($v) => bccomp($v, '0', 2) !== 0);
    }
    expect($algunoNoCero)->toBeTrue();

    // Un valor calculado a mano para anclar la prueba (saldo de Nequi antes del 21: ventas 50000 + 12345.67 +
    // 33333.33 + 70000, abono 15000.25, recaudo 40000, otro ingreso 10000 + 555, abono de empleado 12000 + 700,
    // menos pago 22000.10, gasto 1500.75 + 800 y préstamo 30000; el anulado y la nómina no cuentan).
    expect(saldosAnterioresDeLaRespuesta($caja->resumenDia('2026-11-21', Rol::Admin))[$nequi->id])->toBe('189633.40');
});

it('S-88 / S-49: el efectivo esperado, el arqueo y todo lo demás del día no cambian con ni sin saldos; el mostrador no recibe saldos', function () {
    sembrarCajaVariosDias();
    $caja = app(CajaService::class);

    foreach (['2026-11-10', '2026-11-12', '2026-11-19', '2026-11-20'] as $fecha) {
        $admin = $caja->resumenDia($fecha, Rol::Admin);
        $contable = $caja->resumenDia($fecha, Rol::Contable);
        $sinRol = $caja->resumenDia($fecha);            // usaBase y cierre del día: sin saldos
        $mostrador = $caja->resumenDia($fecha, Rol::Mostrador);

        expect($contable)->toBe($admin)
            ->and($admin)->toHaveKey('billeteras')
            ->and($sinRol)->not->toHaveKey('billeteras')
            // Sin los campos de saldo, el resto del resumen es el mismo (efectivo esperado, neto, totales, metas).
            ->and($caja->sinDuenosNiSaldos($admin))->toBe($mostrador)
            ->and($mostrador)->not->toHaveKey('billeteras')
            ->and(array_diff_key($admin, ['billeteras' => 1, 'cuentas' => 1]))->toBe(array_diff_key($sinRol, ['cuentas' => 1]))
            ->and($admin['efectivo_esperado'])->toBe($sinRol['efectivo_esperado'])
            ->and($admin['efectivo_neto_dia'])->toBe($sinRol['efectivo_neto_dia']);

        $quitarSaldos = fn (array $r) => collect($r['cuentas'])->map(fn ($c) => array_diff_key($c, array_flip(['saldo_anterior', 'saldo'])))->all();
        expect($quitarSaldos($admin))->toBe($quitarSaldos($sinRol));
    }
});

it('S-88: el resumen del día del mostrador y el uso de la base no calculan los saldos acumulados (sin consultas desde el 2000)', function () {
    sembrarCajaVariosDias();
    $caja = app(CajaService::class);

    $consultas = function (callable $accion): array {
        DB::flushQueryLog();
        DB::enableQueryLog();
        $accion();
        $log = DB::getQueryLog();
        DB::disableQueryLog();

        return $log;
    };
    $desdeElDosMil = fn (array $log) => collect($log)->filter(fn ($q) => collect($q['bindings'])->contains(fn ($b) => is_string($b) && str_starts_with($b, '2000-01-01')))->count();

    $admin = $consultas(fn () => $caja->resumenDia('2026-11-20', Rol::Admin));
    $mostrador = $consultas(fn () => $caja->resumenDia('2026-11-20', Rol::Mostrador));
    $base = $consultas(fn () => $caja->usaBase('2026-11-20'));

    expect($desdeElDosMil($admin))->toBeGreaterThan(0)
        ->and($desdeElDosMil($mostrador))->toBe(0)
        ->and($desdeElDosMil($base))->toBe(0)
        ->and(count($mostrador))->toBeLessThan(count($admin))
        // Con saldos, ninguna consulta acumulada toca los ítems de venta ni sus reversos.
        ->and(collect($admin)->filter(fn ($q) => collect($q['bindings'])->contains(fn ($b) => is_string($b) && str_starts_with($b, '2000-01-01')) && str_contains($q['query'], 'venta_items'))->count())->toBe(0);
});

it('S-88: el mes del admin arranca con el mismo saldo anterior de billeteras que el cálculo de antes', function () {
    sembrarCajaVariosDias();
    $mes = app(CajaService::class)->resumenMes('2026-11');

    $anterior = collect($mes['billeteras'])->flatMap(fn ($g) => $g['cuentas'])->mapWithKeys(fn ($c) => [(int) $c['cuenta_pago_id'] => $c['saldo_anterior']])->all();
    $viejo = saldosBilleteraViejo('2026-11-01');

    foreach ($viejo as $id => $saldo) {
        expect($anterior[$id] ?? '0.00')->toBe($saldo);
    }
});
