<?php

namespace App\Http\Requests;

use App\Enums\TipoActividad;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

/** S-180: filtros y cursor del historial de actividad. El rol lo decide la ruta (`rol:contable`, que deja pasar al admin); qué eventos ve cada uno, `ActividadService` (S-185). */
class ActividadListaRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    /** @return array<string, array<int, mixed>> */
    public function rules(): array
    {
        return [
            'antes_de' => ['sometimes', 'nullable', 'integer', 'min:1'],
            'por_pagina' => ['sometimes', 'nullable', 'integer', 'min:1', 'max:50'],
            'usuario_id' => ['sometimes', 'nullable', 'integer', 'exists:users,id'],
            'tipo' => ['sometimes', 'nullable', Rule::in(TipoActividad::valores())],
            'desde' => ['sometimes', 'nullable', 'date_format:Y-m-d'],
            'hasta' => ['sometimes', 'nullable', 'date_format:Y-m-d', 'after_or_equal:desde'],
            'solo_importantes' => ['sometimes', 'nullable', 'boolean'],
        ];
    }

    /** @return array<string, string> */
    public function messages(): array
    {
        return ['hasta.after_or_equal' => 'La fecha final no puede ser anterior a la inicial.'];
    }

    /** @return array<string, mixed> */
    public function filtros(): array
    {
        $datos = $this->validated();
        $datos['solo_importantes'] = $this->boolean('solo_importantes');

        return $datos;
    }
}
