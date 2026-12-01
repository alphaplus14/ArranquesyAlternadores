<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\CorreccionIngresoRequest;
use App\Http\Requests\IngresoEncabezadoRequest;
use App\Http\Requests\IngresoItemRequest;
use App\Http\Resources\IngresoCorreccionResource;
use App\Http\Resources\IngresoResource;
use App\Http\Resources\UnidadResource;
use App\Models\Ingreso;
use App\Models\IngresoCorreccion;
use App\Models\IngresoItem;
use App\Models\Proveedor;
use App\Models\Unidad;
use App\Services\IngresoService;
use App\Services\ListadoIngresosService;
use App\Support\RangoFechas;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;

/**
 * RF-05: ingreso por remisión: crear borrador, agregar ítems y confirmar.
 * RF-09 / RF-10: descuento y líneas sin IVA. RF-03: al confirmar se crean las unidades.
 * RF-04: la factura de compra se ingresa a mano, igual que la remisión. RF-20: ítems por escaneo.
 * RF-16: forma de pago, vencimiento digitado y total fijado al confirmar.
 * RF-19: ligar remisiones a una factura en borrador, prellenarla y aceptar diferencias.
 */
class IngresoController extends Controller
{
    public function __construct(private readonly IngresoService $servicio) {}

    /** RF-04 / RF-05 (S-91): Compras paginadas en el servidor, más recientes primero. */
    public function index(Request $request, ListadoIngresosService $listado): JsonResponse
    {
        $filtros = $this->filtrosListado($request);

        // S-70: filas por página del usuario (25 por defecto); más de 100 se recorta a 100, no es 422.
        return response()->json($listado->pagina($filtros, min(max((int) $request->query('por_pagina', 25), 1), 100)));
    }

    /** S-91: meses con documentos y su conteo, con los demás filtros (no el mes ni el rango). */
    public function meses(Request $request, ListadoIngresosService $listado): JsonResponse
    {
        return response()->json(['data' => $listado->meses($this->filtrosListado($request))]);
    }

    private function filtrosListado(Request $request): array
    {
        $datos = $request->validate([
            'q' => ['sometimes', 'nullable', 'string', 'min:2', 'max:60'],
            'por_pagina' => ['sometimes', 'integer'],
            'page' => ['sometimes', 'integer', 'min:1'],
            'borradores' => ['sometimes', 'boolean'],
            'corregidos' => ['sometimes', 'boolean'],
            'proveedor_id' => ['sometimes', 'nullable', 'integer'],
            'estado' => ['sometimes', 'nullable', 'in:borrador,confirmado'],
            'tipo' => ['sometimes', 'nullable', 'in:factura,remision'],
            'orden' => ['sometimes', 'nullable', 'in:fecha,editados,creados'],
            'mes' => ['sometimes', 'nullable', 'date_format:Y-m'],
            'desde' => ['sometimes', 'nullable', 'date_format:Y-m-d'],
            'hasta' => ['sometimes', 'nullable', 'date_format:Y-m-d', 'after_or_equal:desde'],
        ]);
        $datos['borradores'] = $request->boolean('borradores');
        $datos['corregidos'] = $request->boolean('corregidos');

        return $datos;
    }

    /** RF-04 / RF-05: 201 si crea el borrador; 200 si el documento ya estaba en borrador y se reabre. */
    public function store(IngresoEncabezadoRequest $request): JsonResponse
    {
        $ingreso = $this->servicio->crearBorrador($request->validated(), $request->user());

        return (new IngresoResource($this->cargar($ingreso)))
            ->response()
            ->setStatusCode($ingreso->wasRecentlyCreated ? 201 : 200);
    }

    public function show(Ingreso $ingreso): IngresoResource
    {
        return new IngresoResource($this->cargar($ingreso));
    }

    public function update(IngresoEncabezadoRequest $request, Ingreso $ingreso): IngresoResource
    {
        $ingreso = $this->servicio->actualizarEncabezado($ingreso, $request->validated());

        return new IngresoResource($this->cargar($ingreso));
    }

    /**
     * RF-20: 201 si crea la línea, 200 si sumó 1 a la existente; 404 con motivo si el código no existe.
     * El cuerpo es el ingreso completo (líneas y totales) para que la pantalla no lo vuelva a pedir.
     * `item_escaneado_id` señala la línea que acaba de leerse.
     */
    public function escanear(Request $request, Ingreso $ingreso): JsonResponse
    {
        $datos = $request->validate([
            'codigo' => ['required', 'string', 'max:120'],
            // S-25: para resolver un "Código ambiguo", la referencia elegida entre las opciones.
            'referencia_id' => ['sometimes', 'nullable', 'integer'],
            // S-107: costo de la línea cuando esta lectura la crea (al crear la referencia desde el ingreso).
            'costo_unitario' => ['sometimes', 'nullable', 'numeric', 'gt:0', 'max:9999999999'],
        ], [
            'costo_unitario.gt' => 'El costo neto debe ser mayor que 0.',
            'costo_unitario.numeric' => 'El costo neto debe ser un número.',
        ]);
        $item = $this->servicio->escanear($ingreso, $datos['codigo'], $datos['referencia_id'] ?? null, isset($datos['costo_unitario']) ? (string) $datos['costo_unitario'] : null);
        $creado = $item->wasRecentlyCreated;
        $cuerpo = (new IngresoResource($this->cargar($ingreso)))->resolve($request);
        $cuerpo['item_escaneado_id'] = $item->id;

        return response()->json($cuerpo, $creado ? 201 : 200);
    }

    public function agregarItem(IngresoItemRequest $request, Ingreso $ingreso): IngresoResource
    {
        $this->servicio->agregarItem($ingreso, $request->validated());

        return new IngresoResource($this->cargar($ingreso));
    }

    public function actualizarItem(IngresoItemRequest $request, Ingreso $ingreso, IngresoItem $item): IngresoResource
    {
        $this->servicio->actualizarItem($ingreso, $item, $request->validated());

        return new IngresoResource($this->cargar($ingreso));
    }

    public function quitarItem(Ingreso $ingreso, IngresoItem $item): IngresoResource
    {
        $this->servicio->quitarItem($ingreso, $item);

        return new IngresoResource($this->cargar($ingreso));
    }

    /** RF-19: aceptar_diferencia y motivo solo hacen falta si la factura cubre menos de lo recibido. */
    public function confirmar(Request $request, Ingreso $ingreso): IngresoResource
    {
        $datos = $request->validate([
            'aceptar_diferencia' => ['sometimes', 'boolean'],
            'motivo' => ['nullable', 'string', 'max:500'],
        ]);

        $ingreso = $this->servicio->confirmar(
            $ingreso,
            $request->user(),
            (bool) ($datos['aceptar_diferencia'] ?? false),
            $datos['motivo'] ?? null,
        );

        return new IngresoResource($this->cargar($ingreso));
    }

    /** RF-19: remisiones confirmadas del proveedor de la factura que aún no tienen factura. */
    public function remisionesDisponibles(Ingreso $ingreso): JsonResponse
    {
        $remisiones = $this->servicio->remisionesDisponibles($ingreso)->map(fn (Ingreso $r) => [
            'id' => $r->id,
            'numero_documento' => $r->numero_documento,
            'fecha' => $r->fecha->toDateString(),
            'forma_pago' => $r->forma_pago,
            'total' => $r->total,
            'unidades' => (int) $r->unidades,
        ]);

        return response()->json(['data' => $remisiones]);
    }

    public function ligarRemisiones(Request $request, Ingreso $ingreso): IngresoResource
    {
        $datos = $request->validate([
            'remision_ids' => ['required', 'array', 'min:1'],
            'remision_ids.*' => ['integer', 'distinct'],
        ]);

        return new IngresoResource($this->cargar($this->servicio->ligarRemisiones($ingreso, $datos['remision_ids'])));
    }

    public function desligarRemision(Ingreso $ingreso, Ingreso $remision): IngresoResource
    {
        return new IngresoResource($this->cargar($this->servicio->desligarRemision($ingreso, $remision)));
    }

    public function prellenar(Ingreso $ingreso): IngresoResource
    {
        return new IngresoResource($this->cargar($this->servicio->prellenar($ingreso)));
    }

    /** RF-28: vista previa de una corrección, sin escribir nada. */
    public function vistaPreviaCorreccion(CorreccionIngresoRequest $request, Ingreso $ingreso): JsonResponse
    {
        return response()->json($this->servicio->vistaPreviaCorreccion($ingreso, $request->datosCorreccion()));
    }

    /** RF-28 (S-58): corrige un ingreso confirmado. Devuelve la corrección y el ingreso al día. */
    public function corregir(CorreccionIngresoRequest $request, Ingreso $ingreso): JsonResponse
    {
        $correccion = $this->servicio->corregir($ingreso, $request->datosCorreccion(), $request->validated('motivo'), $request->user());

        return response()->json([
            'correccion' => new IngresoCorreccionResource($correccion->load('usuario:id,name')),
            'ingreso' => new IngresoResource($this->cargar($ingreso->refresh())),
        ], 201);
    }

    /** RF-28: lista de correcciones (solo admin, solo consulta), por fecha, proveedor y usuario. */
    public function correcciones(Request $request): AnonymousResourceCollection
    {
        $f = $request->validate([
            'desde' => ['nullable', 'date_format:Y-m-d'],
            'hasta' => ['nullable', 'date_format:Y-m-d'],
            'proveedor_id' => ['nullable', 'integer'],
            'usuario_id' => ['nullable', 'integer'],
            'ingreso_id' => ['nullable', 'integer'],
        ]);

        $pagina = IngresoCorreccion::query()
            ->with('usuario:id,name', 'ingreso:id,tipo,numero_documento,proveedor_id', 'ingreso.proveedor:id,nombre')
            ->when($f['desde'] ?? null, fn ($q, $v) => $q->where('created_at', '>=', RangoFechas::inicio($v)))
            ->when($f['hasta'] ?? null, fn ($q, $v) => $q->where('created_at', '<', RangoFechas::finExclusivo($v)))
            ->when($f['proveedor_id'] ?? null, fn ($q, $v) => $q->whereIn('ingreso_id', Ingreso::query()->where('proveedor_id', $v)->select('id')))
            ->when($f['usuario_id'] ?? null, fn ($q, $v) => $q->where('usuario_id', $v))
            ->when($f['ingreso_id'] ?? null, fn ($q, $v) => $q->where('ingreso_id', $v))
            ->orderByDesc('id')
            ->paginate(min(max((int) $request->query('por_pagina', 25), 1), 100)); // S-70

        return IngresoCorreccionResource::collection($pagina);
    }

    /** RF-03: unidades creadas por el ingreso, para imprimir sus etiquetas. */
    public function unidades(Ingreso $ingreso): AnonymousResourceCollection
    {
        $unidades = Unidad::query()
            ->whereIn('ingreso_item_id', $ingreso->items()->select('id'))
            ->with('referencia:id,codigo_referencia,calidad,descripcion,proveedor_id', 'referencia.proveedor:id,nombre')
            ->orderBy('id')
            ->get(['id', 'referencia_id', 'codigo_barras', 'estado', 'etiqueta_impresa_at']);
        // RF-28: la pantalla de Etiquetas preselecciona las pendientes (sin etiqueta impresa).
        $unidades->each(fn (Unidad $u) => $u->setAttribute('etiqueta_impresa', $u->etiqueta_impresa_at !== null));

        return UnidadResource::collection($unidades);
    }

    private function cargar(Ingreso $ingreso): Ingreso
    {
        return $ingreso->load([
            'proveedor:id,nombre,nit,asesor,plazo_dias', // S-29: asesor en el encabezado
            'usuario:id,name',
            'confirmadoPor:id,name',
            'items' => fn ($q) => $q->orderBy('id'),
            'items.referencia:id,codigo_referencia,descripcion',
            'factura:id,numero_documento,estado', // RF-19
            'remisiones' => fn ($q) => $q->orderBy('fecha')->orderBy('id')->withSum('items as unidades', 'cantidad'),
            'correcciones' => fn ($q) => $q->orderByDesc('id')->with('usuario:id,name'), // RF-28
        ]);
    }
}
