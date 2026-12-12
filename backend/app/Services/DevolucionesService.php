<?php

namespace App\Services;

use App\Enums\EstadoVenta;
use App\Support\RangoFechas;
use App\Support\VariacionComparativa;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/**
 * S-149 (RF-07, RF-29, RF-30, RF-23): informe «Devoluciones», SOLO LECTURA (no cambia cómo se registra una devolución;
 * ese es DevolucionService / ReversoService). Mismo servicio para el informe del contable, la tarjeta del panel del admin
 * y el bloque del Comparativo: una sola definición.
 *
 * Qué es una devolución (provisional): un reverso hecho DESPUÉS del cierre de una venta cerrada (quitar un ítem de una
 * venta abierta no lo es: nunca se vendió) más la anulación de una venta a crédito de solo valor (S-73; no tiene
 * referencias). Se fecha el día en que se registra el reverso. Valor = precio con que se vendió, IVA incluido.
 *
 * Tasa de devolución = valor devuelto del período ÷ valor VENDIDO BRUTO cerrado en el mismo período (ítems no quitados
 * antes del cierre + registros de solo valor, antes de devoluciones), 1 decimal; sin ventas → null («—»). Con filtros
 * de categoría, proveedor, calidad o referencia, el denominador se acota igual (el solo valor no se puede atribuir y
 * sale de ambos lados).
 *
 * Consultas agrupadas (sin N+1) y una paginada con UNION; la página se completa por lote.
 */
class DevolucionesService
{
    private const ESCALA = 2;

    public const TOPE_REFERENCIAS = 5;

    /** @param array<string, mixed> $f desde, hasta, tipo_venta, motivo, cliente_id, categoria_id, proveedor_id, calidad, usuario_id, q */
    public function consultar(array $f, int $porPagina): array
    {
        $f = $this->normalizar($f);
        $totales = $this->totales($f);

        $pagina = DB::query()->fromSub($this->union($f), 'u')
            ->orderByDesc('u.fecha_devolucion')->orderByDesc('u.reverso_id')->orderBy('u.referencia_id')
            ->paginate($porPagina);

        return [
            ...$pagina->toArray(),
            'data' => $this->completar($pagina->getCollection()->all()),
            'totales' => ['unidades' => $totales['unidades'], 'valor' => $totales['valor'], 'devoluciones' => $totales['devoluciones']],
            'resumen' => $this->resumen($f, $totales),
            'bloques' => $this->bloques($f, $totales),
            'opciones' => $this->opciones($f),
        ];
    }

    /**
     * Cifras del período (las del resumen del informe): panel del admin y Comparativo las usan tal cual.
     *
     * @return array<string, mixed>
     */
    public function resumenDelPeriodo(string $desde, string $hasta, array $filtros = []): array
    {
        $f = $this->normalizar([...$filtros, 'desde' => $desde, 'hasta' => $hasta]);

        return $this->resumen($f, $this->totales($f));
    }

    /** @return array<string, mixed> */
    private function normalizar(array $f): array
    {
        return [
            'desde' => $f['desde'], 'hasta' => $f['hasta'],
            'tipo_venta' => in_array($f['tipo_venta'] ?? 'todas', ['contado', 'credito'], true) ? $f['tipo_venta'] : 'todas',
            'motivo' => ($f['motivo'] ?? null) ?: null,
            'cliente_id' => ($f['cliente_id'] ?? null) ? (int) $f['cliente_id'] : null,
            'categoria_id' => ($f['categoria_id'] ?? null) ? (int) $f['categoria_id'] : null,
            'proveedor_id' => ($f['proveedor_id'] ?? null) ? (int) $f['proveedor_id'] : null,
            'calidad' => ($f['calidad'] ?? null) ?: null,
            'usuario_id' => ($f['usuario_id'] ?? null) ? (int) $f['usuario_id'] : null,
            'q' => trim((string) ($f['q'] ?? '')) ?: null,
        ];
    }

    /* ───────────────────────── Fuentes ───────────────────────── */

    /** Ítems devueltos después del cierre, un renglón por ítem, con los filtros. $conMotivoUsuario: false para denominadores. */
    private function itemsDevueltos(array $f, ?string $desde = null, ?string $hasta = null): Builder
    {
        $ini = RangoFechas::inicio($desde ?? $f['desde']);
        $fin = RangoFechas::finExclusivo($hasta ?? $f['hasta']);

        return DB::table('reversos as r')
            ->join('ventas as v', 'v.id', '=', 'r.venta_id')
            ->join('reverso_items as ri', 'ri.reverso_id', '=', 'r.id')
            ->join('venta_items as vi', 'vi.id', '=', 'ri.venta_item_id')
            ->join('unidades as u', 'u.id', '=', 'vi.unidad_id')
            ->join('referencias as ref', 'ref.id', '=', 'u.referencia_id')
            ->where('v.estado', EstadoVenta::Cerrada->value)
            ->whereColumn('r.created_at', '>=', 'v.cerrada_at')
            ->where('r.es_correccion_captura', false) // S-152
            ->where('r.created_at', '>=', $ini)->where('r.created_at', '<', $fin)
            ->tap(fn ($q) => $this->filtrosComunes($q, $f, true))
            ->when($f['motivo'], fn ($q, $m) => $q->whereRaw("SUBSTRING_INDEX(r.motivo, ' — ', 1) = ?", [$m]))
            ->when($f['usuario_id'], fn ($q, $u) => $q->where('r.usuario_id', $u));
    }

    /** Anulaciones de registros de solo valor: no tienen referencia, así que no entran con filtros de producto. */
    private function soloValorDevuelto(array $f, ?string $desde = null, ?string $hasta = null): Builder
    {
        $ini = RangoFechas::inicio($desde ?? $f['desde']);
        $fin = RangoFechas::finExclusivo($hasta ?? $f['hasta']);

        return DB::table('reversos as r')
            ->join('ventas as v', 'v.id', '=', 'r.venta_id')
            ->whereNotNull('r.valor')
            ->where('v.saldo_cargado', false) // S-169: anular un saldo cargado no es una devolución
            ->where('r.es_correccion_captura', false) // S-152
            ->where('r.created_at', '>=', $ini)->where('r.created_at', '<', $fin)
            ->tap(fn ($q) => $this->filtrosComunes($q, $f, false))
            ->when($f['motivo'], fn ($q, $m) => $q->whereRaw("SUBSTRING_INDEX(r.motivo, ' — ', 1) = ?", [$m]))
            ->when($f['usuario_id'], fn ($q, $u) => $q->where('r.usuario_id', $u));
    }

    /** Ítems vendidos (brutos) cerrados en el rango: los no quitados antes del cierre. */
    private function itemsVendidos(array $f, ?string $desde = null, ?string $hasta = null): Builder
    {
        $ini = RangoFechas::inicio($desde ?? $f['desde']);
        $fin = RangoFechas::finExclusivo($hasta ?? $f['hasta']);

        return DB::table('ventas as v')
            ->join('venta_items as vi', 'vi.venta_id', '=', 'v.id')
            ->join('unidades as u', 'u.id', '=', 'vi.unidad_id')
            ->join('referencias as ref', 'ref.id', '=', 'u.referencia_id')
            ->leftJoin('reverso_items as ri', 'ri.venta_item_id', '=', 'vi.id')
            ->leftJoin('reversos as r', fn ($j) => $j->on('r.id', '=', 'ri.reverso_id')->on('r.created_at', '<', 'v.cerrada_at'))
            ->whereNull('r.id')
            ->where('v.estado', EstadoVenta::Cerrada->value)
            ->where('v.cerrada_at', '>=', $ini)->where('v.cerrada_at', '<', $fin)
            ->tap(fn ($q) => $this->filtrosComunes($q, $f, true));
    }

    private function soloValorVendido(array $f, ?string $desde = null, ?string $hasta = null): Builder
    {
        $ini = RangoFechas::inicio($desde ?? $f['desde']);
        $fin = RangoFechas::finExclusivo($hasta ?? $f['hasta']);

        return DB::table('ventas as v')
            ->where('v.estado', EstadoVenta::Cerrada->value)
            ->whereNotNull('v.valor_total')
            ->where('v.saldo_cargado', false) // S-169
            ->where('v.cerrada_at', '>=', $ini)->where('v.cerrada_at', '<', $fin)
            ->tap(fn ($q) => $this->filtrosComunes($q, $f, false));
    }

    /** Filtros que valen para devoluciones y ventas: tipo de venta, cliente y, con referencia, categoría, proveedor, calidad y búsqueda. */
    private function filtrosComunes(Builder $q, array $f, bool $conReferencia): void
    {
        $q->when($f['tipo_venta'] !== 'todas', fn ($w) => $w->where('v.forma_pago', $f['tipo_venta']))
            ->when($f['cliente_id'], fn ($w, $c) => $w->where('v.cliente_id', $c));

        $producto = $f['categoria_id'] || $f['proveedor_id'] || $f['calidad'];
        if (! $conReferencia) {
            // El solo valor no se atribuye a un producto: con filtro de producto o código no entra; con un número, solo su venta.
            if ($producto || ($f['q'] && ! ctype_digit($f['q']))) {
                $q->whereRaw('1 = 0');
            } elseif ($f['q']) {
                $q->where('v.id', (int) $f['q']);
            }

            return;
        }
        $q->when($f['categoria_id'], fn ($w, $c) => $w->where('ref.categoria_id', $c))
            ->when($f['proveedor_id'], fn ($w, $p) => $w->where('ref.proveedor_id', $p))
            ->when($f['calidad'], fn ($w, $c) => $w->where('ref.calidad', $c))
            ->when($f['q'], fn ($w, $t) => $w->where(fn ($x) => $x
                ->where('ref.codigo_referencia', 'like', strtoupper(addcslashes($t, '%_\\')).'%')
                ->when(ctype_digit($t), fn ($y) => $y->orWhere('v.id', (int) $t))));
    }

    /* ───────────────────────── Tabla ───────────────────────── */

    private function union(array $f): Builder
    {
        $items = $this->itemsDevueltos($f)
            ->selectRaw('r.id AS reverso_id, r.created_at AS fecha_devolucion, r.tipo AS tipo, r.motivo AS motivo, r.usuario_id AS usuario_id')
            ->selectRaw('v.id AS venta_id, v.cerrada_at AS venta_cerrada_at, v.forma_pago AS forma_pago, v.cliente_id AS cliente_id')
            ->selectRaw('u.referencia_id AS referencia_id, COUNT(*) AS cantidad, SUM(vi.precio_unitario) AS valor')
            ->groupBy('r.id', 'r.created_at', 'r.tipo', 'r.motivo', 'r.usuario_id', 'v.id', 'v.cerrada_at', 'v.forma_pago', 'v.cliente_id', 'u.referencia_id', 'vi.precio_unitario');

        $solo = $this->soloValorDevuelto($f)
            ->selectRaw('r.id, r.created_at, r.tipo, r.motivo, r.usuario_id, v.id, v.cerrada_at, v.forma_pago, v.cliente_id')
            ->selectRaw('NULL, 0, r.valor');

        return $items->unionAll($solo);
    }

    /** @param list<object> $filas */
    private function completar(array $filas): array
    {
        $col = collect($filas);
        $refs = DB::table('referencias as r')
            ->join('proveedores as p', 'p.id', '=', 'r.proveedor_id')
            ->join('categorias as c', 'c.id', '=', 'r.categoria_id')
            ->whereIn('r.id', $col->pluck('referencia_id')->filter()->unique()->all())
            ->get(['r.id', 'r.codigo_referencia', 'r.descripcion', 'r.calidad', 'p.nombre as proveedor', 'c.nombre as categoria'])->keyBy('id');
        $clientes = DB::table('clientes')->whereIn('id', $col->pluck('cliente_id')->filter()->unique()->all())->pluck('nombre', 'id');
        $usuarios = DB::table('users')->whereIn('id', $col->pluck('usuario_id')->unique()->all())->pluck('name', 'id');

        return $col->map(function ($x) use ($refs, $clientes, $usuarios) {
            $ref = $x->referencia_id ? $refs[$x->referencia_id] ?? null : null;
            $dev = RangoFechas::diaLocal($x->fecha_devolucion);
            $venta = RangoFechas::diaLocal($x->venta_cerrada_at);

            return [
                'reverso_id' => (int) $x->reverso_id,
                'fecha' => $dev,
                'venta_id' => (int) $x->venta_id,
                'fecha_venta' => $venta,
                'dias' => (int) Carbon::parse($venta)->diffInDays(Carbon::parse($dev)),
                'cliente' => $x->cliente_id ? ($clientes[$x->cliente_id] ?? null) : null,
                'forma_pago' => $x->forma_pago,
                'tipo' => $x->tipo,
                'referencia' => $ref ? ['id' => (int) $x->referencia_id, 'codigo' => $ref->codigo_referencia, 'descripcion' => $ref->descripcion, 'calidad' => $ref->calidad, 'categoria' => $ref->categoria] : null,
                'proveedor' => $ref?->proveedor,
                'cantidad' => (int) $x->cantidad,
                'valor' => bcadd((string) $x->valor, '0', self::ESCALA),
                'motivo' => $x->motivo,
                'usuario' => $usuarios[$x->usuario_id] ?? null,
            ];
        })->all();
    }

    /* ───────────────────────── Cifras ───────────────────────── */

    /** @return array{unidades:int, valor:string, devoluciones:int, valor_contado:string, valor_credito:string, vendido:string} */
    private function totales(array $f): array
    {
        $it = $this->itemsDevueltos($f)
            ->selectRaw('v.forma_pago, COUNT(*) AS unidades, COALESCE(SUM(vi.precio_unitario), 0) AS valor, COUNT(DISTINCT r.id) AS n')
            ->groupBy('v.forma_pago')->get()->keyBy('forma_pago');
        $nItems = $this->itemsDevueltos($f)->distinct()->count('r.id');
        $so = $this->soloValorDevuelto($f)->selectRaw('COUNT(*) AS n, COALESCE(SUM(r.valor), 0) AS valor')->first();

        $contado = (string) ($it['contado']->valor ?? '0');
        $credito = bcadd((string) ($it['credito']->valor ?? '0'), (string) $so->valor, self::ESCALA);

        return [
            'unidades' => (int) ($it['contado']->unidades ?? 0) + (int) ($it['credito']->unidades ?? 0),
            'valor' => bcadd($contado, $credito, self::ESCALA),
            'devoluciones' => $nItems + (int) $so->n,
            'valor_contado' => bcadd($contado, '0', self::ESCALA),
            'valor_credito' => $credito,
            'vendido' => $this->vendido($f),
        ];
    }

    /** Valor vendido bruto del rango con los filtros de venta y producto (no los de motivo ni usuario). */
    private function vendido(array $f, ?string $desde = null, ?string $hasta = null): string
    {
        $items = (string) ($this->itemsVendidos($f, $desde, $hasta)->sum('vi.precio_unitario') ?? 0);
        $solo = (string) ($this->soloValorVendido($f, $desde, $hasta)->sum('v.valor_total') ?? 0);

        return bcadd(bcadd($items, $solo, self::ESCALA), '0', self::ESCALA);
    }

    /** Tasa en %, 1 decimal, mitad hacia fuera de cero; sin denominador, null. */
    public static function tasa(string $devuelto, string $vendido): ?float
    {
        if (bccomp($vendido, '0', self::ESCALA) <= 0) {
            return null;
        }

        return (float) bcadd(bcdiv(bcmul($devuelto, '100', 6), $vendido, 6), '0.05', 1);
    }

    /** Mismo tramo del mes anterior si el rango está dentro de un mes desde el día 1; si no, el rango inmediato anterior de igual duración. */
    public static function periodoAnterior(string $desde, string $hasta): array
    {
        $d = Carbon::parse($desde);
        $h = Carbon::parse($hasta);
        if ($d->day === 1 && $h->format('Y-m') === $d->format('Y-m')) {
            $a = $d->copy()->subMonthNoOverflow();

            return [$a->toDateString(), $a->copy()->day(min($h->day, $a->daysInMonth))->toDateString()];
        }
        $n = (int) $d->diffInDays($h) + 1;

        return [$d->copy()->subDays($n)->toDateString(), $d->copy()->subDay()->toDateString()];
    }

    /** @return array<string, mixed> */
    private function resumen(array $f, array $t): array
    {
        [$ad, $ah] = self::periodoAnterior($f['desde'], $f['hasta']);
        $fa = $this->normalizar([...$f, 'desde' => $ad, 'hasta' => $ah]);
        $ta = $this->totales($fa);
        $tasa = self::tasa($t['valor'], $t['vendido']);
        $tasaAnterior = self::tasa($ta['valor'], $ta['vendido']);

        return [
            'desde' => $f['desde'], 'hasta' => $f['hasta'],
            'unidades' => $t['unidades'],
            'valor' => $t['valor'],
            'devoluciones' => $t['devoluciones'],
            'vendido' => $t['vendido'],
            'tasa' => $tasa,
            'valor_contado' => $t['valor_contado'],
            'valor_credito' => $t['valor_credito'],
            'anterior' => [
                'desde' => $ad, 'hasta' => $ah,
                'unidades' => $ta['unidades'], 'valor' => $ta['valor'], 'devoluciones' => $ta['devoluciones'],
                'vendido' => $ta['vendido'], 'tasa' => $tasaAnterior,
            ],
            'variacion_valor' => VariacionComparativa::calcular($t['valor'], $ta['valor'], true),
            'variacion_tasa_puntos' => $tasa === null || $tasaAnterior === null ? null : round($tasa - $tasaAnterior, 1),
        ];
    }

    /* ───────────────────────── Bloques ───────────────────────── */

    /** @return array<string, mixed> */
    private function bloques(array $f, array $t): array
    {
        $por = function (string $clave, string $nombre) use ($f) {
            return $this->itemsDevueltos($f)
                ->join('proveedores as p', 'p.id', '=', 'ref.proveedor_id')
                ->join('categorias as c', 'c.id', '=', 'ref.categoria_id')
                ->selectRaw("{$clave} AS clave, {$nombre} AS nombre, COUNT(*) AS unidades, SUM(vi.precio_unitario) AS valor")
                ->groupByRaw("{$clave}, {$nombre}")->orderByRaw('SUM(vi.precio_unitario) DESC')->get();
        };
        $vendidoPor = function (string $clave) use ($f) {
            return $this->itemsVendidos($f)
                ->join('proveedores as p', 'p.id', '=', 'ref.proveedor_id')
                ->join('categorias as c', 'c.id', '=', 'ref.categoria_id')
                ->selectRaw("{$clave} AS clave, SUM(vi.precio_unitario) AS valor")
                ->groupByRaw($clave)->pluck('valor', 'clave');
        };
        $conTasa = function (Collection $filas, Collection $vendido) {
            return $filas->map(function ($x) use ($vendido) {
                $v = (string) ($vendido[$x->clave] ?? '0');

                return [
                    'clave' => $x->clave, 'nombre' => $x->nombre ?? 'Sin dato', 'unidades' => (int) $x->unidades,
                    'valor' => bcadd((string) $x->valor, '0', self::ESCALA),
                    'vendido' => bcadd($v, '0', self::ESCALA), 'tasa' => self::tasa((string) $x->valor, $v),
                ];
            })->values()->all();
        };

        $motivos = $this->itemsDevueltos($f)
            ->selectRaw("SUBSTRING_INDEX(r.motivo, ' — ', 1) AS motivo, COUNT(*) AS unidades, SUM(vi.precio_unitario) AS valor, COUNT(DISTINCT r.id) AS n")
            ->groupByRaw("SUBSTRING_INDEX(r.motivo, ' — ', 1)")->get();
        $motivosSolo = $this->soloValorDevuelto($f)
            ->selectRaw("SUBSTRING_INDEX(r.motivo, ' — ', 1) AS motivo, 0 AS unidades, SUM(r.valor) AS valor, COUNT(*) AS n")
            ->groupByRaw("SUBSTRING_INDEX(r.motivo, ' — ', 1)")->get();
        $porMotivo = $motivos->concat($motivosSolo)->groupBy('motivo')->map(fn ($g, $m) => [
            'motivo' => (string) $m,
            'unidades' => (int) $g->sum('unidades'),
            'devoluciones' => (int) $g->sum('n'),
            'valor' => $g->reduce(fn ($a, $x) => bcadd($a, (string) $x->valor, self::ESCALA), '0.00'),
        ])->sortByDesc(fn ($x) => (float) $x['valor'])->values()->all();

        $usuarios = $this->itemsDevueltos($f)->join('users as us', 'us.id', '=', 'r.usuario_id')
            ->selectRaw('us.id AS id, us.name AS nombre, COUNT(DISTINCT r.id) AS n, SUM(vi.precio_unitario) AS valor')->groupBy('us.id', 'us.name')->get();
        $usuariosSolo = $this->soloValorDevuelto($f)->join('users as us', 'us.id', '=', 'r.usuario_id')
            ->selectRaw('us.id AS id, us.name AS nombre, COUNT(*) AS n, SUM(r.valor) AS valor')->groupBy('us.id', 'us.name')->get();
        $porUsuario = $usuarios->concat($usuariosSolo)->groupBy('id')->map(fn ($g) => [
            'usuario' => $g->first()->nombre,
            'devoluciones' => (int) $g->sum('n'),
            'valor' => $g->reduce(fn ($a, $x) => bcadd($a, (string) $x->valor, self::ESCALA), '0.00'),
        ])->sortByDesc(fn ($x) => (float) $x['valor'])->values()->all();

        $refs = $this->itemsDevueltos($f)
            ->selectRaw('ref.id AS id, ref.codigo_referencia AS codigo, ref.descripcion AS descripcion, COUNT(*) AS unidades, SUM(vi.precio_unitario) AS valor')
            ->groupBy('ref.id', 'ref.codigo_referencia', 'ref.descripcion')->orderByRaw('COUNT(*) DESC, SUM(vi.precio_unitario) DESC')->get();
        $top = $refs->take(self::TOPE_REFERENCIAS);
        $resto = $refs->slice(self::TOPE_REFERENCIAS);
        $referencias = $top->map(fn ($x) => [
            'id' => (int) $x->id, 'codigo' => $x->codigo, 'descripcion' => $x->descripcion,
            'unidades' => (int) $x->unidades, 'valor' => bcadd((string) $x->valor, '0', self::ESCALA),
        ])->all();
        if ($resto->isNotEmpty()) {
            $referencias[] = [
                'id' => null, 'codigo' => 'Otros', 'descripcion' => $resto->count().' referencias más',
                'unidades' => (int) $resto->sum('unidades'),
                'valor' => $resto->reduce(fn ($a, $x) => bcadd($a, (string) $x->valor, self::ESCALA), '0.00'),
            ];
        }

        // Lo que no se atribuye a un producto (anulaciones de solo valor): para que los bloques por producto cuadren con el total.
        $sinAtribuir = $this->soloValorDevuelto($f)->selectRaw('COUNT(*) AS n, COALESCE(SUM(r.valor), 0) AS valor')->first();

        return [
            'por_motivo' => $porMotivo,
            'referencias' => $referencias,
            'por_proveedor' => $conTasa($por('p.id', 'p.nombre'), $vendidoPor('p.id')),
            'por_calidad' => $conTasa($por('COALESCE(ref.calidad, \'sin_calidad\')', 'COALESCE(ref.calidad, \'sin_calidad\')'), $vendidoPor('COALESCE(ref.calidad, \'sin_calidad\')')),
            'por_categoria' => $conTasa($por('c.id', 'c.nombre'), $vendidoPor('c.id')),
            'por_usuario' => $porUsuario,
            'sin_atribuir' => ['devoluciones' => (int) $sinAtribuir->n, 'valor' => bcadd((string) $sinAtribuir->valor, '0', self::ESCALA)],
            'evolucion' => $this->evolucion($f),
            'dias_promedio' => $this->diasPromedio($f, $f['desde'], $f['hasta']),
        ];
    }

    /** Promedio de días entre el cierre de la venta y la devolución, por unidad devuelta (el solo valor no cuenta). */
    private function diasPromedio(array $f, string $desde, string $hasta): ?float
    {
        $dev = $this->dia('r.created_at');
        $ven = $this->dia('v.cerrada_at');
        $v = $this->itemsDevueltos($f, $desde, $hasta)->selectRaw("AVG(DATEDIFF({$dev}, {$ven})) AS d")->value('d');

        return $v === null ? null : round((float) $v, 1);
    }

    /** Últimos 6 meses terminando en el mes de `hasta`: valor devuelto, vendido bruto, tasa y días promedio por mes. */
    private function evolucion(array $f): array
    {
        $fin = Carbon::parse($f['hasta'])->startOfMonth();
        $meses = [];
        for ($i = 5; $i >= 0; $i--) {
            $m = $fin->copy()->subMonthsNoOverflow($i);
            $desde = $m->toDateString();
            $hasta = $m->copy()->endOfMonth()->toDateString();
            $base = [...$f, 'desde' => $desde, 'hasta' => $hasta];
            $meses[] = ['mes' => $m->format('Y-m'), 'f' => $base];
        }

        // Una consulta por serie (devuelto y vendido) para los seis meses, agrupadas por mes local.
        $desde = $meses[0]['f']['desde'];
        $hasta = $meses[5]['f']['hasta'];
        $mesDev = $this->dia('r.created_at');
        $mesVen = $this->dia('v.cerrada_at');
        $devItems = $this->itemsDevueltos($f, $desde, $hasta)
            ->selectRaw("DATE_FORMAT({$mesDev}, '%Y-%m') AS mes, SUM(vi.precio_unitario) AS valor, COUNT(*) AS unidades, AVG(DATEDIFF({$mesDev}, {$mesVen})) AS dias")
            ->groupByRaw("DATE_FORMAT({$mesDev}, '%Y-%m')")->get()->keyBy('mes');
        $devSolo = $this->soloValorDevuelto($f, $desde, $hasta)
            ->selectRaw("DATE_FORMAT({$mesDev}, '%Y-%m') AS mes, SUM(r.valor) AS valor")
            ->groupByRaw("DATE_FORMAT({$mesDev}, '%Y-%m')")->pluck('valor', 'mes');
        $venItems = $this->itemsVendidos($f, $desde, $hasta)
            ->selectRaw("DATE_FORMAT({$mesVen}, '%Y-%m') AS mes, SUM(vi.precio_unitario) AS valor")
            ->groupByRaw("DATE_FORMAT({$mesVen}, '%Y-%m')")->pluck('valor', 'mes');
        $venSolo = $this->soloValorVendido($f, $desde, $hasta)
            ->selectRaw("DATE_FORMAT({$mesVen}, '%Y-%m') AS mes, SUM(v.valor_total) AS valor")
            ->groupByRaw("DATE_FORMAT({$mesVen}, '%Y-%m')")->pluck('valor', 'mes');

        return array_map(function ($m) use ($devItems, $devSolo, $venItems, $venSolo) {
            $k = $m['mes'];
            $valor = bcadd((string) ($devItems[$k]->valor ?? '0'), (string) ($devSolo[$k] ?? '0'), self::ESCALA);
            $vendido = bcadd((string) ($venItems[$k] ?? '0'), (string) ($venSolo[$k] ?? '0'), self::ESCALA);

            return [
                'mes' => $k, 'valor' => $valor, 'unidades' => (int) ($devItems[$k]->unidades ?? 0),
                'vendido' => $vendido, 'tasa' => self::tasa($valor, $vendido),
                'dias_promedio' => isset($devItems[$k]->dias) ? round((float) $devItems[$k]->dias, 1) : null,
            ];
        }, $meses);
    }

    /** Opciones de los filtros «Motivo» y «Registrado por»: los que tuvieron devoluciones en el período (sin acotar por ellos mismos). */
    private function opciones(array $f): array
    {
        $g = [...$f, 'motivo' => null, 'usuario_id' => null];
        $motivos = $this->itemsDevueltos($g)->selectRaw("DISTINCT SUBSTRING_INDEX(r.motivo, ' — ', 1) AS motivo")->pluck('motivo')
            ->merge($this->soloValorDevuelto($g)->selectRaw("DISTINCT SUBSTRING_INDEX(r.motivo, ' — ', 1) AS motivo")->pluck('motivo'))
            ->unique()->sort()->values()->all();
        $usuarios = $this->itemsDevueltos($g)->join('users as us', 'us.id', '=', 'r.usuario_id')->selectRaw('DISTINCT us.id AS id, us.name AS nombre')->get()
            ->merge($this->soloValorDevuelto($g)->join('users as us', 'us.id', '=', 'r.usuario_id')->selectRaw('DISTINCT us.id AS id, us.name AS nombre')->get())
            ->unique('id')->sortBy('nombre')->map(fn ($u) => ['id' => (int) $u->id, 'nombre' => $u->nombre])->values()->all();

        return ['motivos' => $motivos, 'usuarios' => $usuarios];
    }

    /** Día local de una columna timestamp (UTC en la base) con desfase fijo, como CajaService. */
    private function dia(string $columna): string
    {
        $app = Carbon::now(config('app.timezone'))->format('P');
        $local = Carbon::now(config('app.zona_local', 'America/Bogota'))->format('P');

        return "DATE(CONVERT_TZ({$columna}, '{$app}', '{$local}'))";
    }
}
