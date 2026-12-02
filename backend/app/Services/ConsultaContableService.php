<?php

namespace App\Services;

use App\Enums\EstadoIngreso;
use App\Enums\FormaPago;
use App\Http\Resources\AbonoResource;
use App\Http\Resources\PagoResource;
use App\Models\AbonoCliente;
use App\Models\Cliente;
use App\Models\PagoProveedor;
use App\Models\Proveedor;
use App\Support\Antiguedad;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

/**
 * S-89 (RF-17, RF-18, RF-29): consultas de solo lectura del módulo contable. Historial de pagos de
 * un proveedor y de abonos de un cliente (vigentes, anulados o todos) y saldo del cliente con el
 * mismo contrato que el del proveedor. No escribe ni cambia cálculos: los saldos salen de
 * CarteraService / Antiguedad (S-30, S-32, S-73/S-74, S-79).
 */
class ConsultaContableService
{
    private const ESCALA = 2;

    public function __construct(private readonly CarteraService $cartera, private readonly ReporteService $reportes) {}

    /**
     * @param  array{desde?: ?string, hasta?: ?string, estado?: ?string, cuenta_pago_id?: ?int, q?: ?string}  $filtros
     * @return array<string, mixed>
     */
    public function historialPagos(Proveedor $proveedor, array $filtros, Request $peticion, int $porPagina): array
    {
        $base = fn () => PagoProveedor::query()
            ->where('pagos_proveedores.proveedor_id', $proveedor->id)
            ->tap(fn (Builder $q) => $this->filtrosComunes($q, 'pagos_proveedores', $filtros))
            ->when($this->texto($filtros), fn (Builder $q, string $like) => $q->where(fn (Builder $w) => $w
                ->where('pagos_proveedores.referencia', 'like', $like)
                ->orWhere('pagos_proveedores.nota', 'like', $like)
                ->orWhereHas('ingreso', fn (Builder $i) => $i->where('numero_documento', 'like', $like))));

        return $this->historial($base, 'pagos_proveedores', 'pago_anulaciones', 'pago_id', $filtros, $porPagina,
            ['usuario:id,name', 'anulacion.usuario:id,name', 'cuenta:id,nombre,tipo', 'ingreso:id,tipo,numero_documento'],
            fn ($m) => (new PagoResource($m))->resolve($peticion));
    }

    /**
     * @param  array{desde?: ?string, hasta?: ?string, estado?: ?string, cuenta_pago_id?: ?int, q?: ?string}  $filtros
     * @return array<string, mixed>
     */
    public function historialAbonos(Cliente $cliente, array $filtros, Request $peticion, int $porPagina): array
    {
        $base = fn () => AbonoCliente::query()
            ->where('abonos_clientes.cliente_id', $cliente->id)
            ->tap(fn (Builder $q) => $this->filtrosComunes($q, 'abonos_clientes', $filtros))
            ->when($this->texto($filtros), fn (Builder $q, string $like) => $q->where(fn (Builder $w) => $w
                ->where('abonos_clientes.referencia', 'like', $like)
                ->orWhere('abonos_clientes.nota', 'like', $like)
                ->orWhereHas('venta', fn (Builder $v) => $v->where('factura_contapyme', 'like', $like))
                ->when(ctype_digit(ltrim(trim((string) $filtros['q']), '#')), fn (Builder $o) => $o->orWhere('abonos_clientes.venta_id', (int) ltrim(trim((string) $filtros['q']), '#')))));

        return $this->historial($base, 'abonos_clientes', 'abono_anulaciones', 'abono_id', $filtros, $porPagina,
            ['usuario:id,name', 'anulacion.usuario:id,name', 'cuenta:id,nombre,tipo', 'venta:id,factura_contapyme,tipo_documento'],
            fn ($m) => (new AbonoResource($m))->resolve($peticion));
    }

    /**
     * Saldo del cliente a hoy con el contrato de GET /proveedores/{id}/saldo: resumen, rangos y las
     * ventas a crédito cerradas con pendiente > 0 (incluidas las de solo valor), con tipo y número.
     *
     * @return array<string, mixed>
     */
    public function saldoCliente(Cliente $cliente): array
    {
        $hoy = Carbon::today();
        $antiguedad = $this->cartera->saldoCliente($cliente, $hoy);

        return [
            'cliente' => $cliente->only('id', 'nombre', 'documento', 'telefono', 'plazo_dias', 'activo'),
            'corte' => $hoy->toDateString(),
            ...$antiguedad->resumen(),
            'documentos' => collect($antiguedad->documentos)->map(fn (array $d) => [
                'id' => $d['id'],
                // Solo valor: su tipo; con ítems, "factura" si lleva número de Contapyme (si no, null).
                'tipo' => $d['tipo_documento'] ?? ($d['factura_contapyme'] ? 'factura' : null),
                'numero_documento' => $d['factura_contapyme'] ?? null,
                'documento' => $d['documento'] ?? null,
                'fecha' => $d['fecha'],
                'vence_el' => $d['vence_el'],
                'valor' => $d['valor'],
                'abonado' => $d['abonado'],
                'pendiente' => $d['pendiente'],
                'dias_vencido' => $d['dias_vencido'],
                'dias_para_vencer' => $d['dias_para_vencer'],
                'rango' => $d['rango'],
            ])->values()->all(),
        ];
    }

    /**
     * S-97 (RF-17, RF-18, RF-29): cartera recuperada = abonos de clientes por la fecha del abono, en
     * detalle (una fila por abono) o por cliente (con su saldo actual). Los totales cubren TODAS las
     * filas filtradas y no dependen de la vista, la página ni el estado: recuperado y cantidad de los
     * vigentes, clientes distintos, anulado aparte y el total por cuenta, en UNA consulta agregada
     * (GROUP BY cuenta WITH ROLLUP). No incluye los recaudos de Contapyme (S-76).
     *
     * @param  array<string, mixed>  $filtros  desde, hasta, cliente_id, cuenta_pago_id, estado, tipo_aplicacion, q, vista, orden
     * @return array<string, mixed>
     */
    public function carteraRecuperada(array $filtros, int $porPagina): array
    {
        $base = fn () => AbonoCliente::query()
            ->tap(fn (Builder $q) => $this->filtrosComunes($q, 'abonos_clientes', $filtros))
            ->when($filtros['cliente_id'] ?? null, fn (Builder $q, $v) => $q->where('abonos_clientes.cliente_id', $v))
            ->when(($filtros['tipo_aplicacion'] ?? 'todos') === 'a_factura', fn (Builder $q) => $q->whereNotNull('abonos_clientes.venta_id'))
            ->when(($filtros['tipo_aplicacion'] ?? 'todos') === 'general', fn (Builder $q) => $q->whereNull('abonos_clientes.venta_id'))
            ->when($this->texto($filtros), fn (Builder $q, string $like) => $this->buscarAbono($q, $like, trim((string) $filtros['q'])));
        $estado = $filtros['estado'] ?? 'vigentes';
        $conEstado = fn (Builder $q) => $q
            ->when($estado === 'vigentes', fn (Builder $w) => $w->whereDoesntHave('anulacion'))
            ->when($estado === 'anulados', fn (Builder $w) => $w->whereHas('anulacion'));

        $porCliente = ($filtros['vista'] ?? 'detalle') === 'por_cliente';
        $pagina = $porCliente
            ? $this->recuperadoPorCliente($base()->tap($conEstado), $filtros['orden'] ?? 'valor_desc', $porPagina)
            : $this->recuperadoDetalle($base()->tap($conEstado), $filtros['orden'] ?? 'fecha_desc', $porPagina);

        return [...$pagina, 'totales' => $this->totalesRecuperados($base())];
    }

    /** q: nombre o documento del cliente, número de la factura o remisión, #venta, referencia o nota. */
    private function buscarAbono(Builder $q, string $like, string $texto): void
    {
        $digitos = preg_replace('/\D/', '', $texto);
        $q->where(fn (Builder $w) => $w
            ->where('abonos_clientes.referencia', 'like', $like)
            ->orWhere('abonos_clientes.nota', 'like', $like)
            ->orWhereHas('cliente', fn (Builder $c) => $c->where('nombre', 'like', $like)
                ->orWhere('documento', 'like', $like)
                ->when($digitos !== '', fn (Builder $d) => $d->orWhereRaw("REPLACE(REPLACE(REPLACE(documento, '.', ''), '-', ''), ' ', '') like ?", ['%'.$digitos.'%'])))
            ->orWhereHas('venta', fn (Builder $v) => $v->where('factura_contapyme', 'like', $like))
            ->when(ctype_digit(ltrim($texto, '#')), fn (Builder $o) => $o->orWhere('abonos_clientes.venta_id', (int) ltrim($texto, '#'))));
    }

    /** @return array<string, mixed> */
    private function recuperadoDetalle(Builder $q, string $orden, int $porPagina): array
    {
        $pagina = $q->with(['cliente:id,nombre,documento', 'cuenta:id,nombre,tipo', 'venta:id,factura_contapyme,tipo_documento', 'usuario:id,name', 'anulacion.usuario:id,name'])
            ->when($orden === 'valor_desc', fn (Builder $o) => $o->orderByDesc('abonos_clientes.valor'), fn (Builder $o) => $o->orderByDesc('abonos_clientes.fecha'))
            ->orderByDesc('abonos_clientes.id')
            ->paginate($porPagina);

        return [
            ...$pagina->toArray(),
            'data' => $pagina->getCollection()->map(fn (AbonoCliente $a) => [
                'id' => $a->id,
                'fecha' => $a->fecha?->toDateString(),
                'cliente' => $a->cliente ? ['id' => $a->cliente->id, 'nombre' => $a->cliente->nombre, 'documento' => $a->cliente->documento] : null,
                'valor' => bcadd((string) $a->valor, '0', self::ESCALA),
                'cuenta' => $a->cuenta ? ['id' => $a->cuenta->id, 'nombre' => $a->cuenta->nombre, 'tipo' => $a->cuenta->tipo] : null,
                'referencia' => $a->referencia,
                'nota' => $a->nota,
                // «General»: sin venta (abonos FIFO anteriores a S-79).
                'documento' => $a->venta_id === null ? null : [
                    'venta_id' => $a->venta_id,
                    'tipo' => $a->venta?->tipo_documento?->value ?? ($a->venta?->factura_contapyme ? 'factura' : null),
                    'numero' => $a->venta?->factura_contapyme,
                ],
                'aplicado_a' => $a->aplicadoA(),
                'usuario' => $a->usuario ? ['id' => $a->usuario->id, 'name' => $a->usuario->name] : null,
                'anulado' => $a->anulacion !== null,
                'anulacion' => $a->anulacion ? [
                    'motivo' => $a->anulacion->motivo,
                    'created_at' => $a->anulacion->created_at,
                    'usuario' => $a->anulacion->usuario ? ['id' => $a->anulacion->usuario->id, 'name' => $a->anulacion->usuario->name] : null,
                ] : null,
            ])->values()->all(),
        ];
    }

    /** Una fila por cliente (agrupada en SQL) y su saldo actual en una sola consulta para la página. */
    private function recuperadoPorCliente(Builder $q, string $orden, int $porPagina): array
    {
        $pagina = $q->toBase()
            ->join('clientes as cl', 'cl.id', '=', 'abonos_clientes.cliente_id')
            ->leftJoin('abono_anulaciones as an', 'an.abono_id', '=', 'abonos_clientes.id')
            ->groupBy('abonos_clientes.cliente_id', 'cl.nombre', 'cl.documento')
            ->selectRaw('abonos_clientes.cliente_id AS id, cl.nombre, cl.documento')
            ->selectRaw('SUM(CASE WHEN an.id IS NULL THEN 1 ELSE 0 END) AS abonos')
            ->selectRaw('COALESCE(SUM(CASE WHEN an.id IS NULL THEN abonos_clientes.valor END), 0) AS recuperado')
            ->selectRaw('MAX(abonos_clientes.fecha) AS ultimo_abono')
            ->when($orden === 'nombre', fn ($o) => $o->orderBy('cl.nombre'), fn ($o) => $o->orderByDesc('recuperado'))
            ->orderBy('abonos_clientes.cliente_id')
            ->paginate($porPagina);

        $saldos = $this->cartera->saldosClientes($pagina->getCollection()->pluck('id')->map(fn ($id) => (int) $id)->all(), Carbon::today()->toDateString());

        return [
            ...$pagina->toArray(),
            'data' => $pagina->getCollection()->map(fn ($f) => [
                'cliente' => ['id' => (int) $f->id, 'nombre' => $f->nombre, 'documento' => $f->documento],
                'abonos' => (int) $f->abonos,
                'recuperado' => bcadd((string) $f->recuperado, '0', self::ESCALA),
                'ultimo_abono' => substr((string) $f->ultimo_abono, 0, 10),
                'saldo_actual' => $saldos[(int) $f->id] ?? '0.00',
            ])->values()->all(),
        ];
    }

    /** @return array<string, mixed> */
    private function totalesRecuperados(Builder $q): array
    {
        $filas = $q->toBase()
            ->leftJoin('abono_anulaciones as an', 'an.abono_id', '=', 'abonos_clientes.id')
            ->leftJoin('cuentas_pago as cp', 'cp.id', '=', 'abonos_clientes.cuenta_pago_id')
            ->selectRaw('abonos_clientes.cuenta_pago_id AS cuenta_id, GROUPING(abonos_clientes.cuenta_pago_id) AS es_total')
            ->selectRaw('MAX(cp.nombre) AS cuenta, MAX(cp.tipo) AS tipo')
            ->selectRaw('COALESCE(SUM(CASE WHEN an.id IS NULL THEN abonos_clientes.valor END), 0) AS recuperado')
            ->selectRaw('SUM(CASE WHEN an.id IS NULL THEN 1 ELSE 0 END) AS cantidad')
            ->selectRaw('COUNT(DISTINCT CASE WHEN an.id IS NULL THEN abonos_clientes.cliente_id END) AS clientes')
            ->selectRaw('COALESCE(SUM(CASE WHEN an.id IS NOT NULL THEN abonos_clientes.valor END), 0) AS anulado')
            ->selectRaw('SUM(CASE WHEN an.id IS NOT NULL THEN 1 ELSE 0 END) AS cantidad_anulados')
            ->groupByRaw('abonos_clientes.cuenta_pago_id WITH ROLLUP')
            ->get();

        $total = $filas->firstWhere('es_total', 1);
        $pesos = fn ($v) => bcadd((string) ($v ?? 0), '0', self::ESCALA);

        return [
            'total_recuperado' => $pesos($total?->recuperado),
            'cantidad_abonos' => (int) ($total?->cantidad ?? 0),
            'clientes' => (int) ($total?->clientes ?? 0),
            'total_anulado' => $pesos($total?->anulado),
            'cantidad_anulados' => (int) ($total?->cantidad_anulados ?? 0),
            // S-48: un abono anterior sin cuenta entró en efectivo; se muestra como "Sin cuenta (anterior)".
            'por_cuenta' => $filas->where('es_total', 0)->filter(fn ($f) => (int) $f->cantidad > 0)
                ->map(fn ($f) => [
                    'cuenta_id' => $f->cuenta_id === null ? null : (int) $f->cuenta_id,
                    'cuenta' => $f->cuenta ?? 'Sin cuenta (anterior)',
                    'tipo' => $f->tipo ?? 'efectivo',
                    'total' => $pesos($f->recuperado),
                    'cantidad' => (int) $f->cantidad,
                ])->sort(fn ($a, $b) => bccomp($b['total'], $a['total'], self::ESCALA))->values()->all(),
        ];
    }

    /**
     * S-139 (RF-17, RF-18, RF-29): pagado a proveedores por la fecha del pago, en detalle (una fila por pago), por mes
     * (con el acumulado corrido desde el primer mes del rango) o por proveedor (con su saldo actual por pagar, de la
     * misma cuenta de CarteraService). Un pago anulado NUNCA suma al total pagado (regla 8): `estado` solo decide qué
     * filas se listan; los totales cubren TODO lo filtrado (sin estado) y no dependen de la vista ni de la página.
     * Todo se agrupa en SQL; solo lectura.
     *
     * @param  array<string, mixed>  $filtros  vista, desde, hasta, proveedor_id, cuenta_pago_id, estado, q, orden
     * @return array<string, mixed>
     */
    public function pagosProveedores(array $filtros, int $porPagina): array
    {
        $base = fn () => PagoProveedor::query()
            ->tap(fn (Builder $q) => $this->filtrosComunes($q, 'pagos_proveedores', $filtros))
            ->when($filtros['proveedor_id'] ?? null, fn (Builder $q, $v) => $q->where('pagos_proveedores.proveedor_id', $v))
            ->when($this->texto($filtros), fn (Builder $q, string $like) => $this->buscarPago($q, $like, trim((string) $filtros['q'])));
        $estado = $filtros['estado'] ?? 'vigentes';
        $vista = $filtros['vista'] ?? 'detalle';

        $pagina = match ($vista) {
            'por_mes' => $this->pagadoPorMes($base(), $estado, $filtros['orden'] ?? 'mes_desc', $porPagina, isset($filtros['proveedor_id']) ? (int) $filtros['proveedor_id'] : null),
            'por_proveedor' => $this->pagadoPorProveedor($base(), $estado, $filtros['orden'] ?? 'pagado_desc', $porPagina),
            default => $this->pagadoDetalle(
                $base()
                    ->when($estado === 'vigentes', fn (Builder $w) => $w->whereDoesntHave('anulacion'))
                    ->when($estado === 'anulados', fn (Builder $w) => $w->whereHas('anulacion')),
                $filtros['orden'] ?? 'fecha_desc',
                $porPagina,
            ),
        };

        // S-139: «Por pagar hoy» no depende del período, la búsqueda, la cuenta ni el estado; solo del proveedor elegido.
        return [...$pagina, 'totales' => [...$this->totalesPagados($base()), 'pendiente_actual' => $this->pendienteActual(isset($filtros['proveedor_id']) ? (int) $filtros['proveedor_id'] : null)]];
    }

    /** q: número del documento pagado, referencia, nota, o nombre/NIT del proveedor (la intercalación ignora tildes y mayúsculas). */
    private function buscarPago(Builder $q, string $like, string $texto): void
    {
        $digitos = preg_replace('/\D/', '', $texto);
        $q->where(fn (Builder $w) => $w
            ->where('pagos_proveedores.referencia', 'like', $like)
            ->orWhere('pagos_proveedores.nota', 'like', $like)
            ->orWhereHas('ingreso', fn (Builder $i) => $i->where('numero_documento', 'like', $like))
            ->orWhereHas('proveedor', fn (Builder $p) => $p->where('nombre', 'like', $like)
                ->orWhere('nit', 'like', $like)
                ->when($digitos !== '', fn (Builder $d) => $d->orWhereRaw("REPLACE(REPLACE(REPLACE(nit, '.', ''), '-', ''), ' ', '') like ?", ['%'.$digitos.'%']))));
    }

    /** @return array<string, mixed> */
    private function pagadoDetalle(Builder $q, string $orden, int $porPagina): array
    {
        $asc = $orden === 'fecha_asc';
        $pagina = $q->with(['proveedor:id,nombre,nit', 'ingreso:id,tipo,numero_documento', 'cuenta:id,nombre,tipo', 'usuario:id,name', 'anulacion.usuario:id,name'])
            ->when($orden === 'valor_desc', fn (Builder $o) => $o->orderByDesc('pagos_proveedores.valor'), fn (Builder $o) => $o
                ->orderBy('pagos_proveedores.fecha', $asc ? 'asc' : 'desc'))
            ->orderBy('pagos_proveedores.id', $asc ? 'asc' : 'desc')
            ->paginate($porPagina);

        // S-139: lo que aún falta de cada documento pagado, a hoy; dos consultas para toda la página.
        $pendientes = $this->pendientesPorDocumento($pagina->getCollection()->pluck('proveedor_id')->unique()->values()->all());

        return [
            ...$pagina->toArray(),
            'data' => $pagina->getCollection()->map(fn (PagoProveedor $p) => [
                'id' => $p->id,
                'fecha' => $p->fecha?->toDateString(),
                'proveedor' => $p->proveedor ? ['id' => $p->proveedor->id, 'nombre' => $p->proveedor->nombre, 'nit' => $p->proveedor->nit] : null,
                // Sin documento: pagos anteriores a S-79 (se leen FIFO).
                'documento' => $p->ingreso ? ['ingreso_id' => $p->ingreso->id, 'tipo' => $p->ingreso->tipo, 'numero' => $p->ingreso->numero_documento] : null,
                // null (se muestra «—») si el pago está anulado o es anterior a S-79 (no se dirigió a un documento).
                'pendiente_documento' => $p->anulacion !== null || $p->ingreso_id === null
                    ? null
                    : ($pendientes[$p->proveedor_id][$p->ingreso_id] ?? '0.00'),
                'valor' => bcadd((string) $p->valor, '0', self::ESCALA),
                'cuenta' => $p->cuenta ? ['id' => $p->cuenta->id, 'nombre' => $p->cuenta->nombre, 'tipo' => $p->cuenta->tipo] : null,
                'referencia' => $p->referencia,
                'nota' => $p->nota,
                'usuario' => $p->usuario ? ['id' => $p->usuario->id, 'name' => $p->usuario->name] : null,
                'anulado' => $p->anulacion !== null,
                'anulacion' => $p->anulacion ? [
                    'motivo' => $p->anulacion->motivo,
                    'created_at' => $p->anulacion->created_at,
                    'usuario' => $p->anulacion->usuario ? ['id' => $p->anulacion->usuario->id, 'name' => $p->anulacion->usuario->name] : null,
                ] : null,
            ])->values()->all(),
        ];
    }

    /**
     * Pendiente de cada documento a crédito (a hoy) de los proveedores dados, con el mismo cálculo de cuentas por pagar
     * (CarteraService + Antiguedad); un documento que no aparece ya no debe nada.
     *
     * @param  list<int>  $proveedorIds
     * @return array<int, array<int, string>>  proveedor_id => [ingreso_id => pendiente]
     */
    private function pendientesPorDocumento(array $proveedorIds): array
    {
        if ($proveedorIds === []) {
            return [];
        }
        $corte = Carbon::today(config('app.zona_local', 'America/Bogota'));
        $documentos = $this->cartera->comprasCredito($proveedorIds, $corte);
        $pagado = $this->cartera->pagado($proveedorIds, $corte);

        $salida = [];
        foreach ($proveedorIds as $id) {
            $salida[$id] = collect(Antiguedad::calcular($documentos->get($id, collect()), $pagado[$id] ?? '0', $corte)->documentos)
                ->mapWithKeys(fn ($d) => [(int) $d['id'] => bcadd((string) $d['pendiente'], '0', self::ESCALA)])->all();
        }

        return $salida;
    }

    /**
     * Saldo pendiente actual (lo que se debe a hoy). Un proveedor: su saldo de cuentas por pagar. Todos: el total de
     * «Cuentas por pagar» (`ReporteService::cuentasPorPagar`). No depende del período ni de la cuenta ni de la búsqueda.
     */
    private function pendienteActual(?int $proveedorId): string
    {
        $hoy = Carbon::today(config('app.zona_local', 'America/Bogota'));
        $saldo = $proveedorId !== null
            ? $this->cartera->saldoProveedor(Proveedor::findOrFail($proveedorId), $hoy)->saldo
            : $this->reportes->cuentasPorPagar($hoy)['totales']['saldo'];

        return bcadd((string) $saldo, '0', self::ESCALA);
    }

    /**
     * Saldo pendiente al cierre de cada mes, en UNA consulta agrupada. Es el mismo saldo de cuentas por pagar con corte
     * (cargos − pagos, sin recortar a 0, sumado entre proveedores): suma + las compras a crédito confirmadas (una remisión
     * deja de contar el día que la factura que la cubre se confirma, RF-19), − los pagos por su fecha y + el pago el día que
     * se anula. Acumulado por mes en SQL; cada mes toma el último valor hasta su cierre.
     *
     * @return array<string, string>  AAAA-MM => saldo al último día del mes
     */
    private function pendientesAlCierre(?int $proveedorId): array
    {
        $credito = fn () => DB::table('ingresos as i')
            ->where('i.forma_pago', FormaPago::Credito->value)
            ->where('i.estado', EstadoIngreso::Confirmado->value)
            ->whereNotNull('i.total')
            ->when($proveedorId, fn ($q, $v) => $q->where('i.proveedor_id', $v));
        $pagos = fn () => DB::table('pagos_proveedores as p')->when($proveedorId, fn ($q, $v) => $q->where('p.proveedor_id', $v));

        $eventos = $credito()->selectRaw('DATE(i.confirmado_at) AS dia, i.total AS delta')
            ->unionAll($credito()
                ->join('ingresos as f', 'f.id', '=', 'i.factura_id')
                ->where('f.estado', EstadoIngreso::Confirmado->value)
                ->selectRaw('GREATEST(DATE(f.confirmado_at), DATE(i.confirmado_at)) AS dia, -i.total AS delta'))
            ->unionAll($pagos()->selectRaw('p.fecha AS dia, -p.valor AS delta'))
            ->unionAll($pagos()
                ->join('pago_anulaciones as an', 'an.pago_id', '=', 'p.id')
                ->selectRaw('GREATEST(p.fecha, DATE(an.created_at)) AS dia, p.valor AS delta'));

        $meses = DB::query()->fromSub($eventos, 'e')
            ->selectRaw("DATE_FORMAT(e.dia, '%Y-%m') AS mes, SUM(e.delta) AS neto")
            ->groupByRaw("DATE_FORMAT(e.dia, '%Y-%m')");

        return DB::query()->fromSub($meses, 'm')
            ->select('m.mes')
            ->selectRaw('SUM(m.neto) OVER (ORDER BY m.mes) AS pendiente')
            ->orderBy('m.mes')
            ->get()
            ->mapWithKeys(fn ($f) => [$f->mes => bcadd((string) $f->pendiente, '0', self::ESCALA)])
            ->all();
    }

    /** Saldo al cierre de `$mes`: el del último mes con movimientos hasta él (sin movimientos, no cambia). */
    private function pendienteHasta(array $porMes, string $mes): string
    {
        $valor = '0.00';
        foreach ($porMes as $m => $saldo) {
            if ($m > $mes) {
                break;
            }
            $valor = $saldo;
        }

        return $valor;
    }

    /** Consulta agrupable: pagos con su anulación (una sola, unique) y el estado pedido como filtro de filas. */
    private function pagosConAnulacion(Builder $q, string $estado): \Illuminate\Database\Query\Builder
    {
        return $q->toBase()
            ->leftJoin('pago_anulaciones as an', 'an.pago_id', '=', 'pagos_proveedores.id')
            ->when($estado === 'vigentes', fn ($w) => $w->whereNull('an.id'))
            ->when($estado === 'anulados', fn ($w) => $w->whereNotNull('an.id'));
    }

    /**
     * Una fila por mes (AAAA-MM) agrupada en SQL. `acumulado` = pagado vigente corrido hasta el cierre de ese mes,
     * contando desde el primer mes del rango filtrado (S-139: desde `desde`), calculado en SQL con una ventana antes
     * de paginar, así no depende de la página.
     *
     * @return array<string, mixed>
     */
    private function pagadoPorMes(Builder $q, string $estado, string $orden, int $porPagina, ?int $proveedorId = null): array
    {
        $meses = $this->pagosConAnulacion($q, $estado)
            ->selectRaw("DATE_FORMAT(pagos_proveedores.fecha, '%Y-%m') AS mes")
            ->selectRaw('SUM(CASE WHEN an.id IS NULL THEN 1 ELSE 0 END) AS pagos')
            ->selectRaw('COALESCE(SUM(CASE WHEN an.id IS NULL THEN pagos_proveedores.valor END), 0) AS pagado')
            ->selectRaw('SUM(CASE WHEN an.id IS NOT NULL THEN 1 ELSE 0 END) AS cantidad_anulados')
            ->selectRaw('COALESCE(SUM(CASE WHEN an.id IS NOT NULL THEN pagos_proveedores.valor END), 0) AS anulado')
            ->groupByRaw("DATE_FORMAT(pagos_proveedores.fecha, '%Y-%m')");

        $pagina = DB::query()->fromSub($meses, 'm')
            ->select('m.*')
            ->selectRaw('SUM(m.pagado) OVER (ORDER BY m.mes) AS acumulado')
            ->orderBy('m.mes', $orden === 'mes_asc' ? 'asc' : 'desc')
            ->paginate($porPagina);

        // S-139: saldo pendiente al último día de cada mes, en una sola consulta agrupada (respeta el proveedor elegido).
        $cierres = $this->pendientesAlCierre($proveedorId);

        return [
            ...$pagina->toArray(),
            'data' => $pagina->getCollection()->map(fn ($f) => [
                'mes' => $f->mes,
                'pagos' => (int) $f->pagos,
                'pagado' => bcadd((string) $f->pagado, '0', self::ESCALA),
                'cantidad_anulados' => (int) $f->cantidad_anulados,
                'anulado' => bcadd((string) $f->anulado, '0', self::ESCALA),
                'acumulado' => bcadd((string) $f->acumulado, '0', self::ESCALA),
                'pendiente_cierre' => $this->pendienteHasta($cierres, (string) $f->mes),
            ])->values()->all(),
        ];
    }

    /**
     * Una fila por proveedor (agrupada en SQL) y su saldo pendiente actual (el de cuentas por pagar). Ordenada por lo
     * pagado, por nombre o por saldo pendiente; por saldo se ordena en memoria (un proveedor por fila, pocos cientos).
     */
    private function pagadoPorProveedor(Builder $q, string $estado, string $orden, int $porPagina): array
    {
        $consulta = $this->pagosConAnulacion($q, $estado)
            ->join('proveedores as pr', 'pr.id', '=', 'pagos_proveedores.proveedor_id')
            ->groupBy('pagos_proveedores.proveedor_id', 'pr.nombre', 'pr.nit')
            ->selectRaw('pagos_proveedores.proveedor_id AS id, pr.nombre, pr.nit')
            ->selectRaw('SUM(CASE WHEN an.id IS NULL THEN 1 ELSE 0 END) AS pagos')
            ->selectRaw('COALESCE(SUM(CASE WHEN an.id IS NULL THEN pagos_proveedores.valor END), 0) AS pagado')
            ->selectRaw('COALESCE(SUM(CASE WHEN an.id IS NOT NULL THEN pagos_proveedores.valor END), 0) AS anulado')
            ->selectRaw('MAX(CASE WHEN an.id IS NULL THEN pagos_proveedores.fecha END) AS ultimo_pago');

        $porSaldo = in_array($orden, ['saldo_desc', 'saldo_asc'], true);
        if ($porSaldo) {
            $todas = $consulta->get();
            $saldos = $this->saldosActuales($todas->pluck('id')->map(fn ($id) => (int) $id)->all());
            $filas = $todas->map(fn ($f) => $this->filaProveedor($f, $saldos))
                ->sort(fn ($a, $b) => ($orden === 'saldo_asc' ? 1 : -1) * bccomp($a['pendiente_actual'], $b['pendiente_actual'], self::ESCALA)
                    ?: strcmp($a['proveedor']['nombre'], $b['proveedor']['nombre']))->values();
            $pagina = new \Illuminate\Pagination\LengthAwarePaginator(
                $filas->forPage(\Illuminate\Pagination\Paginator::resolveCurrentPage(), $porPagina)->values(),
                $filas->count(), $porPagina, \Illuminate\Pagination\Paginator::resolveCurrentPage(),
                ['path' => \Illuminate\Pagination\Paginator::resolveCurrentPath()],
            );

            return [...$pagina->toArray(), 'data' => $pagina->getCollection()->all()];
        }

        $pagina = $consulta
            ->when($orden === 'nombre', fn ($o) => $o->orderBy('pr.nombre'), fn ($o) => $o->orderByDesc('pagado'))
            ->orderBy('pagos_proveedores.proveedor_id')
            ->paginate($porPagina);
        $saldos = $this->saldosActuales($pagina->getCollection()->pluck('id')->map(fn ($id) => (int) $id)->all());

        return [
            ...$pagina->toArray(),
            'data' => $pagina->getCollection()->map(fn ($f) => $this->filaProveedor($f, $saldos))->values()->all(),
        ];
    }

    /**
     * Saldo pendiente a hoy de cada proveedor: el mismo cálculo de cuentas por pagar (CarteraService + Antiguedad), en
     * dos consultas para todos los proveedores dados.
     *
     * @param  list<int>  $ids
     * @return array<int, string>
     */
    private function saldosActuales(array $ids): array
    {
        if ($ids === []) {
            return [];
        }
        $corte = Carbon::today(config('app.zona_local', 'America/Bogota'));
        $documentos = $this->cartera->comprasCredito($ids, $corte);
        $pagado = $this->cartera->pagado($ids, $corte);

        return collect($ids)->mapWithKeys(fn ($id) => [$id => bcadd((string) Antiguedad::calcular($documentos->get($id, collect()), $pagado[$id] ?? '0', $corte)->saldo, '0', self::ESCALA)])->all();
    }

    /** @param  array<int, string>  $saldos */
    private function filaProveedor(object $f, array $saldos): array
    {
        return [
            'proveedor' => ['id' => (int) $f->id, 'nombre' => $f->nombre, 'nit' => $f->nit],
            'pagos' => (int) $f->pagos,
            'pagado' => bcadd((string) $f->pagado, '0', self::ESCALA),
            'anulado' => bcadd((string) $f->anulado, '0', self::ESCALA),
            'ultimo_pago' => $f->ultimo_pago ? substr((string) $f->ultimo_pago, 0, 10) : null,
            'pendiente_actual' => $saldos[(int) $f->id] ?? '0.00',
        ];
    }

    /**
     * S-147: totales pagados (no anulados) por la fecha del pago en el rango, los mismos de «Pagado a proveedores» (S-139).
     *
     * @return array<string, mixed>
     */
    public function totalesPagadosEntre(string $desde, string $hasta): array
    {
        return $this->totalesPagados(PagoProveedor::query()->tap(fn (Builder $q) => $this->filtrosComunes($q, 'pagos_proveedores', ['desde' => $desde, 'hasta' => $hasta])));
    }

    /** @return array<string, mixed> */
    private function totalesPagados(Builder $q): array
    {
        $filas = $q->toBase()
            ->leftJoin('pago_anulaciones as an', 'an.pago_id', '=', 'pagos_proveedores.id')
            ->leftJoin('cuentas_pago as cp', 'cp.id', '=', 'pagos_proveedores.cuenta_pago_id')
            ->selectRaw('pagos_proveedores.cuenta_pago_id AS cuenta_id, GROUPING(pagos_proveedores.cuenta_pago_id) AS es_total')
            ->selectRaw('MAX(cp.nombre) AS cuenta, MAX(cp.tipo) AS tipo')
            ->selectRaw('COALESCE(SUM(CASE WHEN an.id IS NULL THEN pagos_proveedores.valor END), 0) AS pagado')
            ->selectRaw('SUM(CASE WHEN an.id IS NULL THEN 1 ELSE 0 END) AS cantidad')
            ->selectRaw('COUNT(DISTINCT CASE WHEN an.id IS NULL THEN pagos_proveedores.proveedor_id END) AS proveedores')
            ->selectRaw('COALESCE(SUM(CASE WHEN an.id IS NOT NULL THEN pagos_proveedores.valor END), 0) AS anulado')
            ->selectRaw('SUM(CASE WHEN an.id IS NOT NULL THEN 1 ELSE 0 END) AS cantidad_anulados')
            ->groupByRaw('pagos_proveedores.cuenta_pago_id WITH ROLLUP')
            ->get();

        $total = $filas->firstWhere('es_total', 1);
        $pesos = fn ($v) => bcadd((string) ($v ?? 0), '0', self::ESCALA);

        return [
            'total_pagado' => $pesos($total?->pagado),
            'cantidad_pagos' => (int) ($total?->cantidad ?? 0),
            'proveedores' => (int) ($total?->proveedores ?? 0),
            'total_anulado' => $pesos($total?->anulado),
            'cantidad_anulados' => (int) ($total?->cantidad_anulados ?? 0),
            // S-48: un pago anterior sin cuenta se muestra como "Sin cuenta (anterior)".
            'por_cuenta' => $filas->where('es_total', 0)->filter(fn ($f) => (int) $f->cantidad > 0)
                ->map(fn ($f) => [
                    'cuenta_id' => $f->cuenta_id === null ? null : (int) $f->cuenta_id,
                    'cuenta' => $f->cuenta ?? 'Sin cuenta (anterior)',
                    'tipo' => $f->tipo ?? 'efectivo',
                    'total' => $pesos($f->pagado),
                    'cantidad' => (int) $f->cantidad,
                ])->sort(fn ($a, $b) => bccomp($b['total'], $a['total'], self::ESCALA))->values()->all(),
        ];
    }

    /** Fecha y cuenta, en la consulta (índice (titular, fecha)). */
    private function filtrosComunes(Builder $q, string $tabla, array $filtros): void
    {
        $q->when($filtros['desde'] ?? null, fn (Builder $w, $v) => $w->where("{$tabla}.fecha", '>=', $v))
            ->when($filtros['hasta'] ?? null, fn (Builder $w, $v) => $w->where("{$tabla}.fecha", '<=', $v))
            ->when($filtros['cuenta_pago_id'] ?? null, fn (Builder $w, $v) => $w->where("{$tabla}.cuenta_pago_id", $v));
    }

    private function texto(array $filtros): ?string
    {
        $q = trim((string) ($filtros['q'] ?? ''));

        return $q === '' ? null : '%'.addcslashes($q, '%_\\').'%';
    }

    /**
     * Página de movimientos (más reciente primero) con el estado pedido, y totales del filtro (fecha,
     * cuenta y texto) en UNA consulta agregada: vigente (total y cantidad) y anulado (aparte).
     *
     * @param  \Closure(): Builder  $base
     * @param  list<string>  $relaciones
     * @param  callable(mixed): array<string, mixed>  $fila
     * @return array<string, mixed>
     */
    private function historial(\Closure $base, string $tabla, string $anulaciones, string $llave, array $filtros, int $porPagina, array $relaciones, callable $fila): array
    {
        $estado = $filtros['estado'] ?? 'vigentes';
        $pagina = $base()
            ->when($estado === 'vigentes', fn (Builder $q) => $q->whereDoesntHave('anulacion'))
            ->when($estado === 'anulados', fn (Builder $q) => $q->whereHas('anulacion'))
            ->with($relaciones)
            ->orderByDesc("{$tabla}.fecha")->orderByDesc("{$tabla}.id")
            ->paginate($porPagina);

        $t = $base()
            ->leftJoin($anulaciones, "{$anulaciones}.{$llave}", '=', "{$tabla}.id")
            ->toBase()
            ->selectRaw("COALESCE(SUM(CASE WHEN {$anulaciones}.id IS NULL THEN {$tabla}.valor END), 0) AS vigente")
            ->selectRaw("SUM(CASE WHEN {$anulaciones}.id IS NULL THEN 1 ELSE 0 END) AS cantidad")
            ->selectRaw("COALESCE(SUM(CASE WHEN {$anulaciones}.id IS NOT NULL THEN {$tabla}.valor END), 0) AS anulado")
            ->selectRaw("SUM(CASE WHEN {$anulaciones}.id IS NOT NULL THEN 1 ELSE 0 END) AS cantidad_anulados")
            ->first();

        return [
            ...$pagina->toArray(),
            'data' => $pagina->getCollection()->map($fila)->values()->all(),
            'totales' => [
                'vigente' => bcadd((string) $t->vigente, '0', self::ESCALA),
                'cantidad' => (int) $t->cantidad,
                'anulado' => bcadd((string) $t->anulado, '0', self::ESCALA),
                'cantidad_anulados' => (int) $t->cantidad_anulados,
            ],
        ];
    }
}
