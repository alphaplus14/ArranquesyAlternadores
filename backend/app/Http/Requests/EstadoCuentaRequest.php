<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;

/**
 * RF-18 y S-124: período y página del estado de cuenta (GET /clientes/{id}/estado-cuenta).
 * Sin `por_pagina` la respuesta trae todos los movimientos del período, como siempre.
 */
class EstadoCuentaRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true; // el rol lo controla el middleware de la ruta
    }

    public function rules(): array
    {
        return [
            'desde' => ['nullable', 'date_format:Y-m-d'],
            'hasta' => ['nullable', 'date_format:Y-m-d', 'after_or_equal:desde'],
            'page' => ['nullable', 'integer', 'min:1'],
            'por_pagina' => ['nullable', 'integer', 'min:1', 'max:100'],
        ];
    }
}
