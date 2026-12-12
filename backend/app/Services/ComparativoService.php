<?php

namespace App\Services;

use App\Enums\EstadoIngreso;
use App\Enums\EstadoVenta;
use App\Support\VariacionComparativa;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

/**
 * S-147 (RF-29, RF-30): dashboard «Comparativo» del contable. Compara dos meses (A y B) en compras, ventas, cartera y
 * proveedores y devuelve, en UNA respuesta, la cifra de cada período, su variación y las series que pintan los gráficos.
 * Solo lectura. No define nada nuevo: reutiliza los cálculos de los informes (ReporteService, RecaudoCarteraService,
 * ConsultaContableService) y de las ventas del panel (PanelService::ventasPorDia), y la variación sale de
 * VariacionComparativa. El frontend no calcula variaciones ni totales.
 *
 * Reglas: compras por fecha del documento (remisión cubierta no cuenta, RF-19); ventas por fecha de cierre, netas de
 * reversos (devoluciones, S-149) y sin descartadas, con IVA incluido; abonos y pagos por fecha de registro, sin anulados; cartera por cobrar y
 * cuentas por pagar al último día de cada período. «Hasta la misma fecha» solo aplica si A es el mes vigente. Un período
 * anterior al primer registro del sistema es «sin datos» (no cero).
 */
class ComparativoService
{
    private const ESCALA = 2;

    public function __construct(
        private readonly ReporteService $reportes,
        private readonly PanelService $panel,
        private readonly RecaudoCarteraService $recaudos,
        private readonly ConsultaContableService $consultas,
        private readonly DevolucionesService $informeDevoluciones,
    ) {}

    /**
     * @param  string  $mesA  Y-m
     * @param  string  $comparar  mes_anterior | anio_anterior | Y-m
     * @param  string|null  $alcance  hasta_hoy | mes_completo; null = hasta_hoy si A es el mes vigente
     * @return array<string, mixed>
     */
    public function comparar(string $mesA, string $comparar = 'mes_anterior', ?string $alcance = null): array
    {
        $hoy = Carbon::today();
        $inicioA = Carbon::createFromFormat('!Y-m', $mesA)->startOfMonth();
        $inicioB = match ($comparar) {
            'mes_anterior' => $inicioA->copy()->subMonthNoOverflow(),
            'anio_anterior' => $inicioA->copy()->subYearNoOverflow(),
            default => Carbon::createFromFormat('!Y-m', $comparar)->startOfMonth(),
        };

        $esVigente = $inicioA->isSameMonth($hoy);
        $solicitado = $alcance ?? ($esVigente ? 'hasta_hoy' : 'mes_completo');
        // «Hasta la misma fecha» solo tiene sentido con el mes en curso; en un mes cerrado se compara el mes completo.
        $efectivo = $solicitado === 'hasta_hoy' && $esVigente ? 'hasta_hoy' : 'mes_completo';
        $dia = $efectivo === 'hasta_hoy' ? $hoy->day : null;

        $primero = $this->primerRegistro();
        $a = $this->periodo($inicioA, $dia, $primero, $hoy);
        $b = $this->periodo($inicioB, $dia, $primero, $hoy);

        $porPeriodo = fn (array $p) => [
            'compras' => $this->compras($p),
            'ventas' => $this->ventas($p),
            'devoluciones' => $this->devoluciones($p),
            'recaudo' => $this->recaudo($p),
            'pagos' => $this->pagos($p),
            'cartera' => $this->carteraAlCorte($p),
            'por_pagar' => $this->porPagarAlCorte($p),
        ];
        $da = $porPeriodo($a);
        $db = $porPeriodo($b);
        $bd = $b['con_datos'];

        $m = fn (string|int $x, string|int $y) => ['a' => (string) $x, 'b' => $bd ? (string) $y : null, 'variacion' => VariacionComparativa::calcular($x, $y, $bd)];

        return [
            'periodos' => [
                'a' => $this->descripcion($a),
                'b' => $this->descripcion($b),
                'comparar' => in_array($comparar, ['mes_anterior', 'anio_anterior'], true) ? $comparar : 'mes',
                'alcance' => $efectivo,
                'alcance_solicitado' => $solicitado,
            ],
            'compras' => [
                'total' => $m($da['compras']['total'], $db['compras']['total']),
                'documentos' => $m($da['compras']['documentos'], $db['compras']['documentos']),
                'contado' => $m($da['compras']['contado'], $db['compras']['contado']),
                'credito' => $m($da['compras']['credito'], $db['compras']['credito']),
                'proveedores' => $this->topProveedores($da['compras']['proveedores'], $db['compras']['proveedores'], $bd),
            ],
            'ventas' => [
                'total' => $m($da['ventas']['total'], $db['ventas']['total']),
                'contado' => $m($da['ventas']['contado'], $db['ventas']['contado']),
                'credito' => $m($da['ventas']['credito'], $db['ventas']['credito']),
                'ventas' => $m($da['ventas']['cantidad'], $db['ventas']['cantidad']),
                'acumulado' => $this->acumulado($da['ventas']['serie'], $bd ? $db['ventas']['serie'] : null),
            ],
            // S-149: devoluciones del informe «Devoluciones» (mismo servicio). Las ventas de arriba ya son NETAS de devoluciones.
            'devoluciones' => [
                'valor' => $m($da['devoluciones']['valor'], $db['devoluciones']['valor']),
                'unidades' => $m($da['devoluciones']['unidades'], $db['devoluciones']['unidades']),
                'devoluciones' => $m($da['devoluciones']['cantidad'], $db['devoluciones']['cantidad']),
                'tasa' => [
                    'a' => $da['devoluciones']['tasa'],
                    'b' => $bd ? $db['devoluciones']['tasa'] : null,
                    'puntos' => $bd && $da['devoluciones']['tasa'] !== null && $db['devoluciones']['tasa'] !== null
                        ? round($da['devoluciones']['tasa'] - $db['devoluciones']['tasa'], 1) : null,
                ],
            ],
            'cartera' => [
                'recaudo' => $m($da['recaudo']['abonos'], $db['recaudo']['abonos']),
                // S-76/S-105: la anotación de Contapyme (SAS) va aparte; no mueve la cartera del sistema.
                'recaudo_sas' => $m($da['recaudo']['sas'], $db['recaudo']['sas']),
                'por_cobrar' => $m($da['cartera']['saldo'], $db['cartera']['saldo']),
                'vencida' => $m($da['cartera']['vencido'], $db['cartera']['vencido']),
            ],
            'proveedores' => [
                'pagado' => $m($da['pagos']['pagado'], $db['pagos']['pagado']),
                'por_pagar' => $m($da['por_pagar']['saldo'], $db['por_pagar']['saldo']),
                'vencido' => $m($da['por_pagar']['vencido'], $db['por_pagar']['vencido']),
            ],
        ];
    }

    /** @return array{inicio: Carbon, fin: Carbon, dias: int, con_datos: bool, mes: string} */
    private function periodo(Carbon $inicio, ?int $dia, ?string $primero, Carbon $hoy): array
    {
        $dias = $dia === null ? $inicio->daysInMonth : min($dia, $inicio->daysInMonth);
        $fin = $inicio->copy()->addDays($dias - 1);

        return [
            'mes' => $inicio->format('Y-m'),
            'inicio' => $inicio,
            'fin' => $fin,
            'dias' => $dias,
            // Sin datos = termina antes del primer registro del sistema, o aún no empieza.
            'con_datos' => $primero !== null && $fin->toDateString() >= $primero && $inicio->lte($hoy),
        ];
    }

    /** @return array<string, mixed> */
    private function descripcion(array $p): array
    {
        return ['mes' => $p['mes'], 'desde' => $p['inicio']->toDateString(), 'hasta' => $p['fin']->toDateString(), 'dias' => $p['dias'], 'con_datos' => $p['con_datos']];
    }

    /** Fecha del registro más antiguo del sistema (ingreso confirmado, venta cerrada, abono o pago); null si no hay nada. */
    private function primerRegistro(): ?string
    {
        $fechas = array_filter([
            DB::table('ingresos')->where('estado', EstadoIngreso::Confirmado->value)->where('saldo_inicial', false)->min('fecha'),
            DB::table('ventas')->where('estado', EstadoVenta::Cerrada->value)->where('saldo_cargado', false)->min('cerrada_at'),
            DB::table('abonos_clientes')->min('fecha'),
            DB::table('pagos_proveedores')->min('fecha'),
        ]);

        return $fechas === [] ? null : substr((string) min(array_map(fn ($f) => $f instanceof \DateTimeInterface ? $f->format('Y-m-d') : substr((string) $f, 0, 10), $fechas)), 0, 10);
    }

    /** Compras del informe «Compras»: total, documentos, contado y crédito, y total por proveedor. */
    private function compras(array $p): array
    {
        $informe = $this->reportes->compras($p['inicio'], $p['fin'], null);
        $filas = $informe['filas'];
        $suma = fn ($lista) => $lista->reduce(fn ($s, $f) => bcadd($s, (string) $f['total'], self::ESCALA), '0.00');

        return [
            'total' => $informe['totales']['total'],
            'documentos' => $filas->count(),
            'contado' => $suma($filas->where('forma_pago', 'contado')),
            'credito' => $suma($filas->where('forma_pago', 'credito')),
            'proveedores' => $filas->groupBy(fn ($f) => $f['proveedor']['id'])
                ->map(fn ($g) => ['id' => (int) $g->first()['proveedor']['id'], 'nombre' => $g->first()['proveedor']['nombre'], 'total' => $suma($g)])
                ->values()->all(),
        ];
    }

    /** Ventas netas del panel (contado, crédito, con IVA) con su serie diaria. */
    private function ventas(array $p): array
    {
        $r = $this->panel->ventasPorDia(['desde' => $p['inicio']->toDateString(), 'hasta' => $p['fin']->toDateString(), 'categoria_id' => null, 'proveedor_id' => null]);

        return [
            'total' => $r['totales']['total'],
            'contado' => $r['totales']['contado'],
            'credito' => $r['totales']['credito'],
            'cantidad' => $r['totales']['ventas'],
            'serie' => array_map(fn ($d) => $d['total'], $r['serie']),
        ];
    }

    /** S-149: devoluciones del período (valor con IVA, unidades, cantidad y tasa sobre lo vendido bruto del mismo período). */
    private function devoluciones(array $p): array
    {
        $r = $this->informeDevoluciones->resumenDelPeriodo($p['inicio']->toDateString(), $p['fin']->toDateString());

        return ['valor' => $r['valor'], 'unidades' => $r['unidades'], 'cantidad' => $r['devoluciones'], 'tasa' => $r['tasa']];
    }

    /** Recaudo del informe «Recaudo de cartera»: abonos reales y anotaciones SAS por separado. */
    private function recaudo(array $p): array
    {
        $t = $this->recaudos->totalesDelPeriodo($p['inicio']->toDateString(), $p['fin']->toDateString());

        return ['abonos' => $t['abonos'], 'sas' => $t['recaudo_sas']];
    }

    private function pagos(array $p): array
    {
        $t = $this->consultas->totalesPagadosEntre($p['inicio']->toDateString(), $p['fin']->toDateString());

        return ['pagado' => $t['total_pagado']];
    }

    /** Cartera por cobrar y vencida al último día del período (misma cuenta que «Cartera de clientes»). */
    private function carteraAlCorte(array $p): array
    {
        $t = $this->reportes->carteraClientes($p['fin'])['totales'];

        return ['saldo' => $t['saldo'], 'vencido' => $t['vencido']];
    }

    /** Cuentas por pagar y vencido al último día del período (misma cuenta que «Cuentas por pagar»). */
    private function porPagarAlCorte(array $p): array
    {
        $t = $this->reportes->cuentasPorPagar($p['fin'])['totales'];

        return ['saldo' => $t['saldo'], 'vencido' => $t['vencido']];
    }

    /**
     * Top 5 proveedores por lo comprado entre los dos períodos juntos, más «Otros».
     *
     * @param  list<array{id: int, nombre: string, total: string}>  $a
     * @param  list<array{id: int, nombre: string, total: string}>  $b
     * @return list<array{nombre: string, a: string, b: ?string}>
     */
    private function topProveedores(array $a, array $b, bool $bConDatos): array
    {
        $porId = [];
        foreach ($a as $x) {
            $porId[$x['id']] = ['nombre' => $x['nombre'], 'a' => $x['total'], 'b' => '0.00'];
        }
        foreach ($b as $x) {
            $porId[$x['id']] ??= ['nombre' => $x['nombre'], 'a' => '0.00', 'b' => '0.00'];
            $porId[$x['id']]['b'] = $x['total'];
        }
        $orden = collect($porId)->sortByDesc(fn ($f) => (float) bcadd($f['a'], $f['b'], self::ESCALA))->values();
        $top = $orden->take(5)->all();
        $resto = $orden->slice(5);
        if ($resto->isNotEmpty()) {
            $top[] = [
                'nombre' => 'Otros',
                'a' => $resto->reduce(fn ($s, $f) => bcadd($s, $f['a'], self::ESCALA), '0.00'),
                'b' => $resto->reduce(fn ($s, $f) => bcadd($s, $f['b'], self::ESCALA), '0.00'),
            ];
        }

        return array_map(fn ($f) => ['nombre' => $f['nombre'], 'a' => $f['a'], 'b' => $bConDatos ? $f['b'] : null], $top);
    }

    /**
     * Ventas acumuladas por día del mes (A contra B). Un día más allá del largo de un período es null (no 0).
     *
     * @param  list<string>  $a  total de cada día de A
     * @param  list<string>|null  $b  total de cada día de B; null si B no tiene datos
     * @return list<array{dia: int, a: ?string, b: ?string}>
     */
    private function acumulado(array $a, ?array $b): array
    {
        $acum = function (?array $serie): ?array {
            if ($serie === null) {
                return null;
            }
            $total = '0.00';

            return array_map(function ($v) use (&$total) {
                $total = bcadd($total, $v, self::ESCALA);

                return $total;
            }, $serie);
        };
        $ca = $acum($a);
        $cb = $acum($b);
        $n = max(count($a), $b === null ? 0 : count($b));
        $salida = [];
        for ($i = 0; $i < $n; $i++) {
            $salida[] = ['dia' => $i + 1, 'a' => $ca[$i] ?? null, 'b' => $cb[$i] ?? null];
        }

        return $salida;
    }
}
