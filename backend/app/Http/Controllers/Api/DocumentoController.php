<?php

namespace App\Http\Controllers\Api;

use App\Enums\Rol;
use App\Http\Controllers\Controller;
use App\Http\Resources\DocumentoConsultaResource;
use App\Models\Ingreso;
use App\Models\Venta;
use App\Services\ConsultaDocumentoService;
use Illuminate\Http\Request;

/**
 * S-124: ver una venta a crédito o una compra desde cartera, cuentas por pagar y vencimientos. Solo GET.
 * El contable no recibe ítems (ni precios ni costos por línea): hoy no los ve en ninguna pantalla.
 */
class DocumentoController extends Controller
{
    public function __construct(private readonly ConsultaDocumentoService $documentos) {}

    public function venta(Request $request, Venta $venta): DocumentoConsultaResource
    {
        return new DocumentoConsultaResource($this->documentos->venta($venta, $request->user()->rol !== Rol::Contable));
    }

    public function ingreso(Request $request, Ingreso $ingreso): DocumentoConsultaResource
    {
        return new DocumentoConsultaResource($this->documentos->ingreso($ingreso, $request->user()->rol !== Rol::Contable));
    }
}
