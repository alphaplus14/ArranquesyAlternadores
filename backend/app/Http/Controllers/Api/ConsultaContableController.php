<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\RecaudoCarteraRequest;
use App\Models\Cliente;
use App\Models\Proveedor;
use App\Services\ConsultaContableService;
use App\Services\RecaudoCarteraService;
use App\Http\Requests\SaldoDocumentosRequest;
use App\Support\PaginaDocumentos;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * S-89 (RF-17, RF-18, RF-29): consultas del módulo contable, solo lectura y solo en pantalla.
 * Grupo `rol:contable` (el admin pasa); mostrador y logística, 403. Sin rutas de escritura.
 */
class ConsultaContableController extends Controller
{
    public function __construct(private readonly ConsultaContableService $consultas, private readonly RecaudoCarteraService $recaudos) {}

    /** S-97: cartera recuperada (abonos de clientes del período), en detalle o por cliente. */
    public function carteraRecuperada(Request $request): JsonResponse
    {
        $datos = $request->validate([
            'vista' => ['sometimes', 'in:detalle,por_cliente'],
            'desde' => ['sometimes', 'nullable', 'date_format:Y-m-d'],
            'hasta' => ['sometimes', 'nullable', 'date_format:Y-m-d', 'after_or_equal:desde'],
            'cliente_id' => ['sometimes', 'nullable', 'integer', 'exists:clientes,id'],
            'cuenta_pago_id' => ['sometimes', 'nullable', 'integer', 'exists:cuentas_pago,id'],
            'estado' => ['sometimes', 'in:vigentes,anulados,todos'],
            'tipo_aplicacion' => ['sometimes', 'in:todos,a_factura,general'],
            'q' => ['sometimes', 'nullable', 'string', 'max:80'],
            'orden' => ['sometimes', 'in:fecha_desc,valor_desc,nombre'],
            'por_pagina' => ['sometimes', 'integer', 'min:1', 'max:100'],
        ]);
        // Por defecto, el mes en curso.
        $datos['desde'] ??= now()->startOfMonth()->toDateString();
        $datos['hasta'] ??= now()->toDateString();

        return response()->json($this->consultas->carteraRecuperada($datos, (int) ($datos['por_pagina'] ?? 50)));
    }

    /**
     * S-139: pagado a proveedores (RF-17, RF-18, RF-29), solo lectura. Por defecto: el año en curso en `por_mes` y el mes
     * en curso en las demás vistas (días de Bogotá). `desde`/`hasta` enviados vacíos = sin límite («todo»).
     */
    public function pagosProveedores(Request $request): JsonResponse
    {
        $datos = $request->validate([
            'vista' => ['sometimes', 'in:detalle,por_mes,por_proveedor'],
            'desde' => ['sometimes', 'nullable', 'date_format:Y-m-d'],
            'hasta' => ['sometimes', 'nullable', 'date_format:Y-m-d', 'after_or_equal:desde'],
            'proveedor_id' => ['sometimes', 'nullable', 'integer', 'exists:proveedores,id'],
            'cuenta_pago_id' => ['sometimes', 'nullable', 'integer', 'exists:cuentas_pago,id'],
            'estado' => ['sometimes', 'in:vigentes,anulados,todos'],
            'q' => ['sometimes', 'nullable', 'string', 'max:80'],
            'orden' => ['sometimes', 'in:fecha_desc,fecha_asc,valor_desc,mes_desc,mes_asc,pagado_desc,nombre,saldo_desc,saldo_asc'],
            'por_pagina' => ['sometimes', 'integer', 'min:1', 'max:100'],
        ], ['hasta.after_or_equal' => 'La fecha final no puede ser anterior a la inicial.']);

        $hoy = now(config('app.zona_local', 'America/Bogota'));
        $inicio = ($datos['vista'] ?? 'detalle') === 'por_mes' ? $hoy->copy()->startOfYear() : $hoy->copy()->startOfMonth();
        if (! $request->has('desde')) {
            $datos['desde'] = $inicio->toDateString();
        }
        if (! $request->has('hasta')) {
            $datos['hasta'] = $hoy->toDateString();
        }

        return response()->json($this->consultas->pagosProveedores($datos, (int) ($datos['por_pagina'] ?? 50)));
    }

    /**
     * S-146: recaudo de cartera (abonos reales de clientes y anotaciones «Recaudo de cartera SAS»), solo lectura.
     * Por defecto, el mes vigente (días de Bogotá); `desde`/`hasta` enviados vacíos = sin límite.
     */
    public function recaudoCartera(RecaudoCarteraRequest $request): JsonResponse
    {
        $datos = $request->validated();
        $hoy = now(config('app.zona_local', 'America/Bogota'));
        if (! $request->has('desde')) {
            $datos['desde'] = $hoy->copy()->startOfMonth()->toDateString();
        }
        if (! $request->has('hasta')) {
            $datos['hasta'] = $hoy->toDateString();
        }

        return response()->json($this->recaudos->consultar($datos, (int) ($datos['por_pagina'] ?? 50)));
    }

    /** Historial de pagos de un proveedor (vigentes por defecto; anulados o todos). */
    public function pagosProveedor(Request $request, Proveedor $proveedor): JsonResponse
    {
        return response()->json($this->consultas->historialPagos($proveedor, $this->filtros($request), $request, $this->porPagina($request)));
    }

    /** Historial de abonos de un cliente (vigentes por defecto; anulados o todos). */
    public function abonosCliente(Request $request, Cliente $cliente): JsonResponse
    {
        return response()->json($this->consultas->historialAbonos($cliente, $this->filtros($request), $request, $this->porPagina($request)));
    }

    /** Saldo, vencido, antigüedad y ventas con pendiente del cliente: mismo contrato que el del proveedor. */
    public function saldoCliente(SaldoDocumentosRequest $request, Cliente $cliente): JsonResponse
    {
        $saldo = $this->consultas->saldoCliente($cliente);

        // S-124: con `por_pagina`, `documentos` es la página filtrada.
        return response()->json($request->filled('por_pagina')
            ? [...$saldo, ...PaginaDocumentos::de($saldo['documentos'], $request->validated(), $request->integer('por_pagina'), $request->integer('page', 1))]
            : $saldo);
    }

    /** @return array{desde: ?string, hasta: ?string, estado: string, cuenta_pago_id: ?int, q: ?string} */
    private function filtros(Request $request): array
    {
        $d = $request->validate([
            'desde' => ['nullable', 'date_format:Y-m-d'],
            'hasta' => ['nullable', 'date_format:Y-m-d', 'after_or_equal:desde'],
            'estado' => ['nullable', 'in:vigentes,anulados,todos'],
            'cuenta_pago_id' => ['nullable', 'integer', 'exists:cuentas_pago,id'],
            'q' => ['nullable', 'string', 'max:80'],
            'page' => ['nullable', 'integer', 'min:1'],
            'por_pagina' => ['nullable', 'integer', 'min:1', 'max:100'],
        ], ['hasta.after_or_equal' => 'La fecha final no puede ser anterior a la inicial.']);

        return [
            'desde' => $d['desde'] ?? null,
            'hasta' => $d['hasta'] ?? null,
            'estado' => $d['estado'] ?? 'vigentes',
            'cuenta_pago_id' => isset($d['cuenta_pago_id']) ? (int) $d['cuenta_pago_id'] : null,
            'q' => $d['q'] ?? null,
        ];
    }

    private function porPagina(Request $request): int
    {
        return (int) ($request->query('por_pagina', 50));
    }
}
