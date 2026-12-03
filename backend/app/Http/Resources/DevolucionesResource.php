<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * S-149 (RF-07, RF-29, RF-30): respuesta del informe «Devoluciones». Es el arreglo de DevolucionesService tal cual
 * (tabla paginada, totales, resumen, bloques y opciones), sin envoltura `data` adicional.
 */
class DevolucionesResource extends JsonResource
{
    public static $wrap = null;

    /** @return array<string, mixed> */
    public function toArray(Request $request): array
    {
        return $this->resource;
    }
}
