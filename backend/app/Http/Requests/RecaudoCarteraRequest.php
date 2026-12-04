<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;

/**
 * S-146 (RF-29, RF-30; abonos de RF-15, S-76, S-105): filtros del informe «Recaudo de cartera». El rol lo decide el
 * middleware `rol:contable` de la ruta (el admin pasa). El controller aplica el mes vigente si faltan las fechas.
 */
class RecaudoCarteraRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    /** @return array<string, array<int, mixed>> */
    public function rules(): array
    {
        return [
            'desde' => ['sometimes', 'nullable', 'date_format:Y-m-d'],
            'hasta' => ['sometimes', 'nullable', 'date_format:Y-m-d', 'after_or_equal:desde'],
            'origen' => ['sometimes', 'in:todos,abono,sas'],
            'cliente_id' => ['sometimes', 'nullable', 'integer', 'exists:clientes,id'],
            'cuenta_pago_id' => ['sometimes', 'nullable', 'integer', 'exists:cuentas_pago,id'],
            'estado' => ['sometimes', 'in:vigentes,anulados,todos'],
            'q' => ['sometimes', 'nullable', 'string', 'max:80'],
            'por_pagina' => ['sometimes', 'integer', 'min:1', 'max:100'],
        ];
    }

    /** @return array<string, string> */
    public function messages(): array
    {
        return ['hasta.after_or_equal' => 'La fecha final no puede ser anterior a la inicial.'];
    }
}
