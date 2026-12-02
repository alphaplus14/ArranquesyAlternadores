<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * S-147 (RF-29, RF-30): respuesta del comparativo. Es el arreglo de ComparativoService tal cual, sin envoltura `data`:
 * ya trae las variaciones y las series de los gráficos; el frontend solo las muestra.
 */
class ComparativoResource extends JsonResource
{
    public static $wrap = null;

    /** @return array<string, mixed> */
    public function toArray(Request $request): array
    {
        return $this->resource;
    }
}
