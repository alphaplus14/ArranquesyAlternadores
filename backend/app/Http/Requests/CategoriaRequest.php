<?php

namespace App\Http\Requests;

use App\Models\CodigoUniversal;
use App\Models\Referencia;
use App\Models\Categoria;
use App\Support\DescripcionReferencia;
use Illuminate\Contracts\Validation\Validator;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\ValidationException;

/**
 * RF-01 / S-24. Nombre único sin importar mayúsculas ni tildes (colación utf8mb4_unicode_ci).
 * Regla 1: el código universal es solo para ciertas categorías. S-138: admin y logística lo activan o desactivan
 * al crear y al editar (nace en false si no se envía); no se puede desactivar si la categoría tiene códigos
 * universales o referencias con `codigo_universal_id` (422 en `admite_codigo_universal`).
 * S-123: `nombre_producto` (máx. 60; se guarda en mayúscula, recortado y con los espacios repetidos reducidos a uno; vacío =
 * null = sin prefijo) lo fijan el admin y logística (S-138: también al editar) y queda auditado. Cambiarlo no reescribe las descripciones ya guardadas.
 */
class CategoriaRequest extends FormRequest
{
    private ?Categoria $existente = null;

    protected function prepareForValidation(): void
    {
        if ($this->has('nombre') && is_string($this->input('nombre'))) {
            $this->merge(['nombre' => trim($this->input('nombre'))]);
        }
        if ($this->has('nombre_producto')) {
            $this->merge(['nombre_producto' => DescripcionReferencia::normalizarNombreProducto($this->input('nombre_producto'))]);
        }
    }

    public function rules(): array
    {
        $requerido = $this->route('categoria') ? 'sometimes' : 'required';

        return [
            'nombre' => [$requerido, 'string', 'max:100'],
            'admite_codigo_universal' => ['sometimes', 'boolean'],
            'nombre_producto' => ['sometimes', 'nullable', 'string', 'max:60'],
        ];
    }

    public function after(): array
    {
        return [function (Validator $validator) {
            if ($validator->errors()->isNotEmpty()) {
                return;
            }
            $actual = $this->route('categoria');
            if ($actual && $this->has('admite_codigo_universal') && ! $this->boolean('admite_codigo_universal') && $actual->admite_codigo_universal) {
                $tiene = CodigoUniversal::where('categoria_id', $actual->id)->exists()
                    || Referencia::where('categoria_id', $actual->id)->whereNotNull('codigo_universal_id')->exists();
                if ($tiene) {
                    $validator->errors()->add('admite_codigo_universal', 'No se puede quitar el código universal: la categoría ya tiene códigos universales o referencias con código universal.');

                    return;
                }
            }
            if (! $this->filled('nombre')) {
                return;
            }
            $mismo = Categoria::query()
                ->when($actual, fn ($q) => $q->whereKeyNot($actual->id))
                ->where('nombre', $this->input('nombre'))
                ->first(['id', 'nombre']);
            if ($mismo) {
                $this->existente = $mismo;
                $validator->errors()->add('nombre', "Ya existe la categoría {$mismo->nombre}.");
            }
        }];
    }

    protected function failedValidation(Validator $validator): void
    {
        $cuerpo = ['message' => $validator->errors()->first(), 'errors' => $validator->errors()];
        if ($this->existente) {
            $cuerpo['categoria_existente_id'] = $this->existente->id;
            $cuerpo['categoria_existente'] = $this->existente->nombre;
        }

        throw new ValidationException($validator, response()->json($cuerpo, 422));
    }
}
