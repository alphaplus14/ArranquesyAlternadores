<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;

/**
 * S-124: filtros y página de los documentos con saldo (GET /clientes/{id}/saldo y /proveedores/{id}/saldo).
 * Sin `por_pagina` la respuesta trae la lista completa, como siempre.
 */
class SaldoDocumentosRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true; // el rol lo controla el middleware de la ruta
    }

    public function rules(): array
    {
        return [
            'estado' => ['nullable', 'in:todas,vencidas,por_vencer'],
            'q' => ['nullable', 'string', 'max:80'],
            'page' => ['nullable', 'integer', 'min:1'],
            'por_pagina' => ['nullable', 'integer', 'min:1', 'max:100'],
        ];
    }
}
