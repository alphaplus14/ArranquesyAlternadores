<?php

namespace App\Http\Requests;

use App\Enums\Rol;
use App\Models\Categoria;
use App\Support\DescripcionReferencia;
use Illuminate\Contracts\Validation\Validator;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\ValidationException;

/**
 * RF-01 / S-24. Nombre único sin importar mayúsculas ni tildes (colación utf8mb4_unicode_ci).
 * Regla 1: el código universal es solo para ciertas categorías y lo decide el admin. Si quien
 * crea es logística, admite_codigo_universal se ignora y queda false (no es un error).
 * S-123: `nombre_producto` (máx. 60; se guarda en mayúscula, recortado y con los espacios repetidos reducidos a uno; vacío =
 * null = sin prefijo) lo fijan el admin y logística al CREAR la categoría; editarlo (la ruta) es solo del admin y queda
 * auditado. Cambiarlo no reescribe las descripciones ya guardadas.
 */
class CategoriaRequest extends FormRequest
{
    private ?Categoria $existente = null;

    protected function prepareForValidation(): void
    {
        if ($this->has('nombre') && is_string($this->input('nombre'))) {
            $this->merge(['nombre' => trim($this->input('nombre'))]);
        }
        if ($this->user()?->rol !== Rol::Admin) {
            $this->merge(['admite_codigo_universal' => false]);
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
            if ($validator->errors()->isNotEmpty() || ! $this->filled('nombre')) {
                return;
            }
            $actual = $this->route('categoria');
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
