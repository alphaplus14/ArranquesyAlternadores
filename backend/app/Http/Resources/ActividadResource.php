<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/** S-168: un evento del historial de actividad (EventoActividad en el frontend). */
class ActividadResource extends JsonResource
{
    /** @return array<string, mixed> */
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'creado_en' => $this->created_at?->toIso8601String(),
            'usuario' => $this->usuario ? [
                'id' => $this->usuario->id,
                'nombre' => $this->usuario->name,
                'rol' => $this->usuario->rol?->value,
            ] : null,
            'tipo' => $this->tipo->value,
            'accion' => $this->accion,
            'resumen' => $this->resumen,
            'detalle' => $this->detalle,
            'tabla' => $this->tabla,
            'registro_id' => $this->registro_id,
            'importante' => $this->importante,
        ];
    }
}
