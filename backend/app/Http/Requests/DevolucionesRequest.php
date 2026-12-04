<?php

namespace App\Http\Requests;

use App\Enums\Calidad;
use App\Support\RangoFechas;
use Carbon\Carbon;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

/**
 * S-149 (RF-07, RF-29, RF-30): filtros del informe «Devoluciones». El rol lo decide el middleware de la ruta
 * (`rol:contable`, el admin pasa; en el panel, `rol:admin`). Sin fechas, el mes vigente (días de Bogotá).
 */
class DevolucionesRequest extends FormRequest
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
            'tipo_venta' => ['sometimes', 'nullable', 'in:todas,contado,credito'],
            'motivo' => ['sometimes', 'nullable', 'string', 'max:120'],
            'cliente_id' => ['sometimes', 'nullable', 'integer', 'exists:clientes,id'],
            'categoria_id' => ['sometimes', 'nullable', 'integer', 'exists:categorias,id'],
            'proveedor_id' => ['sometimes', 'nullable', 'integer', 'exists:proveedores,id'],
            'calidad' => ['sometimes', 'nullable', Rule::in(array_column(Calidad::cases(), 'value'))],
            'usuario_id' => ['sometimes', 'nullable', 'integer', 'exists:users,id'],
            'q' => ['sometimes', 'nullable', 'string', 'max:80'],
            'por_pagina' => ['sometimes', 'integer', 'min:1', 'max:100'],
        ];
    }

    /** @return array<string, string> */
    public function messages(): array
    {
        return ['hasta.after_or_equal' => 'La fecha final no puede ser anterior a la inicial.'];
    }

    /** Filtros con el mes vigente por defecto. @return array<string, mixed> */
    public function filtros(): array
    {
        $datos = $this->validated();
        $hoy = Carbon::parse(RangoFechas::hoy());
        $datos['desde'] = $this->filled('desde') ? $datos['desde'] : $hoy->copy()->startOfMonth()->toDateString();
        $datos['hasta'] = $this->filled('hasta') ? $datos['hasta'] : ($this->filled('desde') ? $hoy->toDateString() : $hoy->toDateString());

        return $datos;
    }
}
