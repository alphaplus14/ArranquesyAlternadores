<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/** S-124: documento de solo consulta; la forma la arma ConsultaDocumentoService (igual para venta y compra). */
class DocumentoConsultaResource extends JsonResource
{
    public static $wrap = null;

    public function toArray(Request $request): array
    {
        return $this->resource;
    }
}
