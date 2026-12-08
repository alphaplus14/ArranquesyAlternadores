<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;

/** S-168: hasta qué evento vio el admin la actividad (debe existir). */
class ActividadVistaRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    /** @return array<string, array<int, mixed>> */
    public function rules(): array
    {
        return [
            'hasta_id' => ['required', 'integer', 'exists:actividad,id'],
        ];
    }
}
