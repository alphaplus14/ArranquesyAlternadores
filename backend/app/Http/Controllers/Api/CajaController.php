<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Resources\AbonoResource;
use App\Http\Resources\CierreCajaResource;
use App\Http\Resources\MovimientoCajaResource;
use App\Http\Resources\MovimientoEmpleadoResource;
use App\Http\Resources\RecaudoDocumentoResource;
use App\Models\AbonoCliente;
use App\Models\CierreCaja;
use App\Models\MovimientoCaja;
use App\Models\MovimientoEmpleado;
use App\Models\RecaudoDocumento;
use App\Services\CajaService;
use App\Services\CierreCajaService;
use App\Support\RangoFechas;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;

/**
 * RF-25 (S-49 a S-54): día de caja, apertura, cierre, reapertura y cuadre mensual. Solo en pantalla.
 * Roles (rutas): consultar el día y cerrar (S-157 cambia S-54: el admin también registra el cierre), mostrador y admin;
 * reabrir y el mes, solo admin. Logística 403. Sin rutas DELETE.
 */
class CajaController extends Controller
{
    public function __construct(
        private readonly CajaService $caja,
        private readonly CierreCajaService $cierres,
    ) {}

    /** S-122: días anteriores a hoy con movimientos y sin cierre vigente. Solo lectura; nada se bloquea por ellos. */
    public function diasPendientes(): JsonResponse
    {
        return response()->json(['data' => $this->caja->diasPendientes()]);
    }

    /** Resumen del día + movimientos + cierre vigente (y los reabiertos), y ventas abiertas que impiden cerrar. */
    public function dia(string $fecha): JsonResponse
    {
        $this->validarFecha($fecha);

        $movimientos = MovimientoCaja::query()
            ->where('fecha', $fecha)
            ->with('categoria:id,nombre', 'cuenta:id,nombre,tipo', 'usuario:id,name', 'anulacion.usuario:id,name')
            ->orderBy('id')
            ->get();
        // S-76: recaudos de documentos del día, con los demás movimientos.
        $recaudos = RecaudoDocumento::query()
            ->where('fecha', $fecha)
            ->with('cuenta:id,nombre,tipo', 'usuario:id,name', 'anulacion.usuario:id,name')
            ->orderBy('id')
            ->get();
        // S-105: abonos de clientes registrados ese día (su día de caja es el de registro, como en
        // CajaService), anulados incluidos. Solo para listarlos: el cuadre ya los cuenta en `recaudo`.
        $abonos = AbonoCliente::query()
            ->where('created_at', '>=', RangoFechas::inicio($fecha))->where('created_at', '<', RangoFechas::finExclusivo($fecha))
            ->with('cliente:id,nombre', 'cuenta:id,nombre,tipo', 'usuario:id,name', 'venta:id,factura_contapyme', 'anulacion.usuario:id,name')
            ->orderBy('id')
            ->get();
        // S-140: un recibo repartido en varias facturas es UNA entrada de caja (por su valor total).
        $entradas = $this->entradasDeAbonos($abonos);
        $abonosVigentes = $entradas->filter(fn (array $e) => ! $e['anulado']);
        // RF-27: préstamos y abonos de empleados del día (también por nómina), sin la apertura (no toca
        // la caja). Solo nombre del empleado: nunca su saldo (S-57).
        $empleados = MovimientoEmpleado::query()
            ->where('fecha', $fecha)->where('apertura', false)
            ->with('empleado:id,nombre', 'cuenta:id,nombre', 'usuario:id,name', 'anulacion.usuario:id,name')
            ->orderBy('id')
            ->get();
        $cierres = CierreCaja::query()
            ->where('fecha', $fecha)
            ->with('usuario:id,name', 'reapertura.usuario:id,name')
            ->orderByDesc('id')
            ->get();
        $vigente = $cierres->first(fn (CierreCaja $c) => $c->reapertura === null);
        $resumen = $this->caja->resumenDia($fecha, request()->user()?->rol);

        return response()->json([
            'fecha' => $fecha,
            'hoy' => RangoFechas::hoy(),
            'resumen' => $resumen,
            'movimientos' => MovimientoCajaResource::collection($movimientos),
            'recaudos' => RecaudoDocumentoResource::collection($recaudos),
            'abonos' => $entradas->values(),
            // S-105: cantidad y total de los abonos vigentes (para «Recaudos (N)» de Movimientos); solo informativo.
            'abonos_totales' => [
                'cantidad' => $abonosVigentes->count(),
                'total' => CajaService::dinero($abonosVigentes->reduce(fn (string $s, array $e) => bcadd($s, (string) $e['valor'], 2), '0')),
            ],
            'movimientos_empleado' => MovimientoEmpleadoResource::collection($empleados),
            'cierre' => $vigente ? new CierreCajaResource($vigente) : null,
            'cierres_reabiertos' => CierreCajaResource::collection($cierres->filter(fn (CierreCaja $c) => $c->reapertura !== null)->values()),
            'ventas_abiertas' => $vigente ? [] : $this->cierres->ventasAbiertas($fecha)->map(fn ($v) => [
                'id' => $v->id,
                'forma_pago' => $v->forma_pago,
                'items_count' => $v->items_count,
                'usuario' => $v->usuario?->name,
            ])->values(),
        ]);
    }

    /**
     * S-140: las filas de abonos del día como entradas de caja. Las que pertenecen a un recibo se
     * funden en una sola (valor total, `recibo_id`, nº de documentos); los abonos sueltos quedan igual.
     *
     * @param  \Illuminate\Support\Collection<int, AbonoCliente>  $abonos
     * @return \Illuminate\Support\Collection<int, array<string, mixed>>
     */
    private function entradasDeAbonos($abonos)
    {
        $peticion = request();
        $entradas = collect();
        foreach ($abonos->groupBy(fn (AbonoCliente $a) => $a->recibo_id ?? 'solo-'.$a->id) as $grupo) {
            $primero = $grupo->first();
            $entrada = (new AbonoResource($primero))->resolve($peticion);
            if ($primero->recibo_id !== null) {
                $documentos = $grupo->where('saldo_a_favor', false)->count();
                $favor = $grupo->contains('saldo_a_favor', true);
                $entrada['valor'] = $grupo->reduce(fn (string $s, AbonoCliente $a) => bcadd($s, (string) $a->valor, 2), '0');
                $entrada['venta_id'] = null;
                $entrada['aplicado_a'] = "Recibo #{$primero->recibo_id} · {$documentos} ".($documentos === 1 ? 'documento' : 'documentos').($favor ? ' + saldo a favor' : '');
            }
            $entradas->push($entrada);
        }

        return $entradas->sortBy('id');
    }

    public function cerrar(Request $request): JsonResponse
    {
        $datos = $request->validate([
            'fecha' => ['required', 'date_format:Y-m-d'],
            'efectivo_contado' => ['required', 'numeric', 'min:0', 'max:999999999999', 'decimal:0,2'],
            'observacion' => ['nullable', 'string', 'max:255'],
        ], [
            'fecha.required' => 'Indique el día que va a cerrar.',
            'efectivo_contado.required' => 'Escriba el efectivo contado.',
            'efectivo_contado.numeric' => 'El efectivo contado debe ser un número.',
            'efectivo_contado.min' => 'El efectivo contado no puede ser negativo.',
            'observacion.max' => 'La observación admite máximo 255 caracteres.',
        ]);

        $cierre = $this->cierres->cerrar($datos['fecha'], (string) $datos['efectivo_contado'], $datos['observacion'] ?? null, $request->user());
        $cuerpo = (new CierreCajaResource($cierre->load('usuario:id,name', 'reapertura')))->resolve($request);

        // S-157: en un día por registro la respuesta trae también el cuadre del día (saldo, arqueo, ventas reales), el comparativo informativo y lo «Aparte».
        if ($this->caja->cuadrePorRegistro($datos['fecha'])) {
            $r = $this->caja->resumenDia($datos['fecha'], $request->user()->rol);
            $cuerpo += array_intersect_key($r, array_flip(['cuadre_dia', 'comparativo_ventas', 'ventas_abiertas_con_items', 'aparte']));
        }

        return response()->json($cuerpo, 201);
    }

    /** S-53 / S-54: la única escritura del admin en caja. */
    public function reabrir(Request $request, CierreCaja $cierre): JsonResponse
    {
        $datos = $request->validate(['motivo' => ['required', 'string', 'min:3', 'max:500']], [
            'motivo.required' => 'Escriba el motivo de la reapertura.',
            'motivo.min' => 'El motivo debe tener al menos 3 caracteres.',
        ]);

        $this->cierres->reabrir($cierre, $datos['motivo'], $request->user());

        return (new CierreCajaResource($cierre->refresh()->load('usuario:id,name', 'reapertura.usuario:id,name')))->response()->setStatusCode(201);
    }

    public function mes(string $mes): JsonResponse
    {
        Validator::make(['mes' => $mes], ['mes' => ['required', 'date_format:Y-m']], [
            'mes.date_format' => 'El mes va en formato aaaa-mm.',
        ])->validate();

        if ($mes > substr(RangoFechas::hoy(), 0, 7)) {
            return response()->json(['message' => 'El mes no puede ser futuro.', 'errors' => ['mes' => ['El mes no puede ser futuro.']]], 422);
        }

        return response()->json($this->caja->resumenMes($mes));
    }

    private function validarFecha(string $fecha): void
    {
        Validator::make(['fecha' => $fecha], ['fecha' => ['required', 'date_format:Y-m-d', 'before_or_equal:'.RangoFechas::hoy()]], [
            'fecha.date_format' => 'La fecha va en formato aaaa-mm-dd.',
            'fecha.before_or_equal' => 'La fecha no puede ser futura.',
        ])->validate();
    }
}
