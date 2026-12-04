<?php

namespace App\Services;

use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;

/**
 * S-146 (RF-29, RF-30; abonos de RF-15 y S-140, recaudo SAS de S-76, Henry de S-105): informe de solo lectura que une en
 * un listado, por fecha, los abonos reales de clientes (un recibo = una fila, aunque se reparta en varias facturas; los
 * abonos anteriores sin recibo, una fila cada uno) y las anotaciones «Recaudo de cartera SAS». Estas últimas NO son
 * ventas ni abonos: no tocan inventario ni cartera, y aquí solo se muestran aparte («Origen»). Un registro anulado
 * nunca suma a los totales (regla 8): `estado` solo decide qué filas se listan y los totales cubren todo lo filtrado.
 * Una consulta con UNION, paginada en servidor; los datos de la página se completan por lote (sin N+1).
 */
class RecaudoCarteraService
{
    private const ESCALA = 2;

    /**
     * @param  array<string, mixed>  $f  desde, hasta, origen, cliente_id, cuenta_pago_id, estado, q
     * @return array<string, mixed>
     */
    public function consultar(array $f, int $porPagina): array
    {
        $estado = $f['estado'] ?? 'vigentes';
        $union = fn () => DB::query()->fromSub($this->union($f), 'u');

        $pagina = $union()
            ->when($estado === 'vigentes', fn (Builder $q) => $q->where('u.anulado', 0))
            ->when($estado === 'anulados', fn (Builder $q) => $q->where('u.anulado', 1))
            ->orderByDesc('u.fecha')->orderByDesc('u.origen')->orderByDesc('u.id')
            ->paginate($porPagina);

        return [...$pagina->toArray(), 'data' => $this->completar($pagina->getCollection()->all()), 'totales' => $this->totales($union())];
    }

    /**
     * S-147: totales vigentes del rango (abonos reales y recaudo SAS por separado), los mismos del informe «Recaudo de cartera».
     *
     * @return array<string, mixed>
     */
    public function totalesDelPeriodo(string $desde, string $hasta): array
    {
        return $this->totales(DB::query()->fromSub($this->union(['desde' => $desde, 'hasta' => $hasta]), 'u'));
    }

    /** Las dos fuentes con las mismas columnas. Fecha, cuenta, cliente y texto se filtran dentro de cada rama. */
    private function union(array $f): Builder
    {
        $origen = $f['origen'] ?? 'todos';

        if ($origen === 'abono') {
            return $this->ramaAbonos($f);
        }
        // El cliente solo existe en los abonos: filtrar por cliente deja fuera las anotaciones SAS.
        if ($origen === 'sas') {
            return empty($f['cliente_id']) ? $this->ramaSas($f) : $this->ramaSas($f)->whereRaw('1 = 0');
        }
        if (! empty($f['cliente_id'])) {
            return $this->ramaAbonos($f);
        }

        return $this->ramaAbonos($f)->unionAll($this->ramaSas($f));
    }

    private function ramaAbonos(array $f): Builder
    {
        $texto = $this->texto($f);

        return DB::table('abonos_clientes as a')
            ->leftJoin('abono_anulaciones as an', 'an.abono_id', '=', 'a.id')
            ->selectRaw("'abono' AS origen")
            ->selectRaw('MIN(a.id) AS id, a.recibo_id AS recibo_id, MIN(a.fecha) AS fecha, MIN(a.cliente_id) AS cliente_id')
            ->selectRaw('MIN(a.cuenta_pago_id) AS cuenta_pago_id, SUM(a.valor) AS valor')
            ->selectRaw('SUM(CASE WHEN a.saldo_a_favor = 0 THEN a.valor ELSE 0 END) AS aplicado')
            ->selectRaw('SUM(CASE WHEN a.saldo_a_favor = 1 THEN a.valor ELSE 0 END) AS saldo_favor')
            ->selectRaw('MAX(a.referencia) AS referencia, MAX(a.nota) AS nota, NULL AS numero_documento, NULL AS tipo_documento')
            ->selectRaw('MIN(a.usuario_id) AS usuario_id, MAX(CASE WHEN an.id IS NULL THEN 0 ELSE 1 END) AS anulado')
            ->when($f['desde'] ?? null, fn (Builder $q, $v) => $q->where('a.fecha', '>=', $v))
            ->when($f['hasta'] ?? null, fn (Builder $q, $v) => $q->where('a.fecha', '<=', $v))
            ->when($f['cuenta_pago_id'] ?? null, fn (Builder $q, $v) => $q->where('a.cuenta_pago_id', $v))
            ->when($f['cliente_id'] ?? null, fn (Builder $q, $v) => $q->where('a.cliente_id', $v))
            ->when($texto, fn (Builder $q, string $like) => $this->buscarAbono($q, $like, trim((string) $f['q'])))
            // Un recibo es una sola fila; el abono anterior sin recibo, una por abono.
            ->groupByRaw('COALESCE(a.recibo_id, -a.id), a.recibo_id');
    }

    private function ramaSas(array $f): Builder
    {
        $texto = $this->texto($f);

        return DB::table('recaudos_documento as r')
            ->leftJoin('recaudo_documento_anulaciones as an', 'an.recaudo_id', '=', 'r.id')
            ->selectRaw("'sas' AS origen, r.id AS id, NULL AS recibo_id, r.fecha AS fecha, NULL AS cliente_id")
            ->selectRaw('r.cuenta_pago_id AS cuenta_pago_id, r.valor AS valor, 0 AS aplicado, 0 AS saldo_favor')
            ->selectRaw('NULL AS referencia, r.observacion AS nota, r.numero_documento AS numero_documento, r.tipo_documento AS tipo_documento')
            ->selectRaw('r.usuario_id AS usuario_id, CASE WHEN an.id IS NULL THEN 0 ELSE 1 END AS anulado')
            ->when($f['desde'] ?? null, fn (Builder $q, $v) => $q->where('r.fecha', '>=', $v))
            ->when($f['hasta'] ?? null, fn (Builder $q, $v) => $q->where('r.fecha', '<=', $v))
            ->when($f['cuenta_pago_id'] ?? null, fn (Builder $q, $v) => $q->where('r.cuenta_pago_id', $v))
            ->when($texto, fn (Builder $q, string $like) => $q->where(fn (Builder $w) => $w
                ->where('r.numero_documento', 'like', $like)->orWhere('r.observacion', 'like', $like)));
    }

    /** q: cliente (nombre o documento), factura de Contapyme de lo abonado, #recibo, referencia o nota. */
    private function buscarAbono(Builder $q, string $like, string $texto): void
    {
        $id = ltrim($texto, '#');
        $q->where(fn (Builder $w) => $w
            ->where('a.referencia', 'like', $like)
            ->orWhere('a.nota', 'like', $like)
            ->orWhereExists(fn (Builder $c) => $c->selectRaw('1')->from('clientes as cl')->whereColumn('cl.id', 'a.cliente_id')
                ->where(fn (Builder $x) => $x->where('cl.nombre', 'like', $like)->orWhere('cl.documento', 'like', $like)))
            // La factura se busca en todas las filas del mismo recibo, no solo en la de esta fila.
            ->orWhereExists(fn (Builder $c) => $c->selectRaw('1')->from('abonos_clientes as b')->join('ventas as v', 'v.id', '=', 'b.venta_id')
                ->whereRaw('(b.recibo_id = a.recibo_id OR b.id = a.id)')->where('v.factura_contapyme', 'like', $like))
            ->when(ctype_digit($id), fn (Builder $o) => $o->orWhere('a.recibo_id', (int) $id)));
    }

    /**
     * Totales de TODO lo filtrado (sin el estado): abonos y recaudo SAS vigentes por separado, anulado aparte y desglose
     * por cuenta, en UNA consulta agrupada por origen y cuenta.
     *
     * @return array<string, mixed>
     */
    private function totales(Builder $u): array
    {
        $filas = $u
            ->join('cuentas_pago as cp', 'cp.id', '=', 'u.cuenta_pago_id')
            ->selectRaw('u.origen, u.cuenta_pago_id AS cuenta_id, MAX(cp.nombre) AS cuenta, MAX(cp.tipo) AS tipo')
            ->selectRaw('COALESCE(SUM(CASE WHEN u.anulado = 0 THEN u.valor END), 0) AS vigente')
            ->selectRaw('SUM(CASE WHEN u.anulado = 0 THEN 1 ELSE 0 END) AS cantidad')
            ->selectRaw('COALESCE(SUM(CASE WHEN u.anulado = 0 THEN u.aplicado END), 0) AS aplicado')
            ->selectRaw('COALESCE(SUM(CASE WHEN u.anulado = 0 THEN u.saldo_favor END), 0) AS saldo_favor')
            ->selectRaw('COALESCE(SUM(CASE WHEN u.anulado = 1 THEN u.valor END), 0) AS anulado')
            ->selectRaw('SUM(CASE WHEN u.anulado = 1 THEN 1 ELSE 0 END) AS cantidad_anulados')
            ->groupBy('u.origen', 'u.cuenta_pago_id')
            ->get();

        $suma = function (string $campo, ?string $origen = null) use ($filas): string {
            $t = '0';
            foreach ($filas as $x) {
                if ($origen === null || $x->origen === $origen) {
                    $t = bcadd($t, (string) $x->{$campo}, self::ESCALA);
                }
            }

            return bcadd($t, '0', self::ESCALA);
        };
        $cuentas = [];
        foreach ($filas as $x) {
            $cuentas[$x->cuenta_id] ??= ['cuenta_id' => (int) $x->cuenta_id, 'cuenta' => $x->cuenta, 'tipo' => $x->tipo, 'abonos' => '0.00', 'recaudo_sas' => '0.00', 'total' => '0.00', 'cantidad' => 0];
            $campo = $x->origen === 'abono' ? 'abonos' : 'recaudo_sas';
            $cuentas[$x->cuenta_id][$campo] = bcadd($cuentas[$x->cuenta_id][$campo], (string) $x->vigente, self::ESCALA);
            $cuentas[$x->cuenta_id]['total'] = bcadd($cuentas[$x->cuenta_id]['total'], (string) $x->vigente, self::ESCALA);
            $cuentas[$x->cuenta_id]['cantidad'] += (int) $x->cantidad;
        }
        $porCuenta = collect($cuentas)->filter(fn ($c) => $c['cantidad'] > 0)
            ->sort(fn ($a, $b) => bccomp($b['total'], $a['total'], self::ESCALA))->values()->all();

        return [
            // Solo «abonos» mueve la cartera del sistema; «recaudo_sas» es una anotación (S-76).
            'abonos' => $suma('vigente', 'abono'),
            'cantidad_abonos' => (int) $filas->where('origen', 'abono')->sum('cantidad'),
            'recaudo_sas' => $suma('vigente', 'sas'),
            'cantidad_recaudo_sas' => (int) $filas->where('origen', 'sas')->sum('cantidad'),
            'total_recaudado' => $suma('vigente'),
            'aplicado_a_facturas' => $suma('aplicado', 'abono'),
            'saldo_a_favor' => $suma('saldo_favor', 'abono'),
            'total_anulado' => $suma('anulado'),
            'cantidad_anulados' => (int) $filas->sum('cantidad_anulados'),
            'por_cuenta' => $porCuenta,
        ];
    }

    /**
     * Datos de la página por lote: clientes, cuentas, usuarios, documentos de cada recibo y motivo de anulación.
     *
     * @param  list<object>  $filas
     * @return list<array<string, mixed>>
     */
    private function completar(array $filas): array
    {
        if ($filas === []) {
            return [];
        }
        $col = collect($filas);
        $clientes = DB::table('clientes')->whereIn('id', $col->pluck('cliente_id')->filter()->unique())->get(['id', 'nombre', 'documento'])->keyBy('id');
        $cuentas = DB::table('cuentas_pago')->whereIn('id', $col->pluck('cuenta_pago_id')->unique())->get(['id', 'nombre', 'tipo'])->keyBy('id');
        $usuarios = DB::table('users')->whereIn('id', $col->pluck('usuario_id')->unique())->get(['id', 'name'])->keyBy('id');

        $abonos = $col->where('origen', 'abono');
        $recibos = $abonos->pluck('recibo_id')->filter()->unique()->all();
        $sueltos = $abonos->whereNull('recibo_id')->pluck('id')->all();
        $docs = $abonos->isEmpty() ? collect() : DB::table('abonos_clientes as a')
            ->leftJoin('ventas as v', 'v.id', '=', 'a.venta_id')
            ->where(fn (Builder $q) => $q->whereIn('a.recibo_id', $recibos)->orWhereIn('a.id', $sueltos))
            ->where('a.saldo_a_favor', 0)->whereNotNull('a.venta_id')
            ->orderBy('a.id')
            ->get(['a.id', 'a.recibo_id', 'a.venta_id', 'a.valor', 'v.factura_contapyme', 'v.tipo_documento']);

        $anuladosAbono = $abonos->where('anulado', 1);
        $motivosAbono = $anuladosAbono->isEmpty() ? collect() : DB::table('abono_anulaciones')->whereIn('abono_id', $anuladosAbono->pluck('id'))->pluck('motivo', 'abono_id');
        $anuladosSas = $col->where('origen', 'sas')->where('anulado', 1);
        $motivosSas = $anuladosSas->isEmpty() ? collect() : DB::table('recaudo_documento_anulaciones')->whereIn('recaudo_id', $anuladosSas->pluck('id'))->pluck('motivo', 'recaudo_id');

        return $col->map(function ($f) use ($clientes, $cuentas, $usuarios, $docs, $motivosAbono, $motivosSas) {
            $p = fn ($v) => bcadd((string) $v, '0', self::ESCALA);
            $esAbono = $f->origen === 'abono';
            $lista = ! $esAbono ? [] : $docs
                ->filter(fn ($d) => $f->recibo_id !== null ? (int) $d->recibo_id === (int) $f->recibo_id : (int) $d->id === (int) $f->id)
                ->map(fn ($d) => ['venta_id' => (int) $d->venta_id, 'tipo' => $d->tipo_documento, 'numero' => $d->factura_contapyme, 'valor' => $p($d->valor)])->values()->all();
            $cliente = $f->cliente_id ? $clientes->get($f->cliente_id) : null;
            $cuenta = $cuentas->get($f->cuenta_pago_id);
            $usuario = $usuarios->get($f->usuario_id);

            return [
                'clave' => $f->origen.'-'.($esAbono && $f->recibo_id ? 'r'.$f->recibo_id : $f->id),
                'origen' => $f->origen,
                'id' => (int) $f->id,
                'recibo_id' => $f->recibo_id === null ? null : (int) $f->recibo_id,
                'fecha' => substr((string) $f->fecha, 0, 10),
                'cliente' => $cliente ? ['id' => (int) $cliente->id, 'nombre' => $cliente->nombre, 'documento' => $cliente->documento] : null,
                'valor' => $p($f->valor),
                'cuenta' => $cuenta ? ['id' => (int) $cuenta->id, 'nombre' => $cuenta->nombre, 'tipo' => $cuenta->tipo] : null,
                'referencia' => $f->referencia,
                'nota' => $f->nota,
                // Abono: los documentos a que se aplicó (vacío = general, anterior a S-79). SAS: el número de Contapyme (texto).
                'documentos' => $lista,
                'documento_contapyme' => $esAbono ? null : ['tipo' => $f->tipo_documento, 'numero' => $f->numero_documento],
                'aplicado' => $esAbono ? $p($f->aplicado) : null,
                'saldo_a_favor' => $esAbono ? $p($f->saldo_favor) : null,
                'usuario' => $usuario ? ['id' => (int) $usuario->id, 'name' => $usuario->name] : null,
                'anulado' => (int) $f->anulado === 1,
                'motivo_anulacion' => (int) $f->anulado === 1 ? ($esAbono ? $motivosAbono->get($f->id) : $motivosSas->get($f->id)) : null,
            ];
        })->values()->all();
    }

    private function texto(array $f): ?string
    {
        $q = trim((string) ($f['q'] ?? ''));

        return $q === '' ? null : '%'.addcslashes($q, '%_\\').'%';
    }
}
