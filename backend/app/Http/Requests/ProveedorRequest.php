<?php

namespace App\Http\Requests;

use App\Models\Proveedor;
use App\Support\DigitoVerificacion;
use Illuminate\Contracts\Validation\Validator;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\ValidationException;

/**
 * S-24 / RF-16 / S-29. El nombre es único sin importar mayúsculas ni tildes (lo resuelve la
 * colación utf8mb4_unicode_ci de la columna). El NIT es único comparando su forma sin puntos,
 * guiones ni espacios, pero se guarda como lo digitó el usuario (recortado). Si el nombre o el NIT
 * ya son de otro proveedor, el 422 trae proveedor_existente_id y su nombre para ofrecer "Usar ese
 * proveedor".
 *
 * S-29: el NIT es obligatorio al crear. Al editar, un NIT ya guardado no se puede borrar (solo
 * cambiar); un proveedor antiguo sin NIT puede editarse sin enviarlo. Solo dígitos, puntos, guion y
 * espacios, hasta 30. El asesor es opcional.
 *
 * RF-04 / RF-20: el NIT (sin contar el DV) tiene de 5 a 15 dígitos; el DV lo calcula el modelo. Un DV
 * pegado con guion final de un dígito ("900123456-8") se separa solo y, si no coincide con el calculado,
 * 422 en `nit`: «El dígito de verificación no coincide: debería ser N.» Un NIT que ya estaba guardado y
 * se reenvía igual no se vuelve a validar (un dato antiguo no bloquea editar el resto del proveedor).
 */
class ProveedorRequest extends FormRequest
{
    public const FORMATO_NIT = DigitoVerificacion::FORMATO;

    private ?Proveedor $existente = null;

    protected function prepareForValidation(): void
    {
        $limpio = [];
        foreach (['nombre', 'nit', 'asesor'] as $campo) {
            if ($this->has($campo) && is_string($this->input($campo))) {
                $limpio[$campo] = trim($this->input($campo)) === '' ? null : trim($this->input($campo));
            }
        }
        $this->merge($limpio);
    }

    public function rules(): array
    {
        $actual = $this->route('proveedor');
        $requerido = $actual ? 'sometimes' : 'required';

        // Crear: obligatorio. Editar: si ya tenía NIT, no se puede vaciar; si no tenía, puede omitirse.
        $nit = match (true) {
            $actual === null => ['required'],
            $actual->nit !== null => ['sometimes', 'required'],
            default => ['sometimes', 'nullable'],
        };

        return [
            'nombre' => [$requerido, 'string', 'max:150'],
            'nit' => [...$nit, 'string', 'max:30', 'regex:'.self::FORMATO_NIT],
            'asesor' => ['sometimes', 'nullable', 'string', 'max:120'],
            // RF-16: solo prellena el vencimiento de sus compras a crédito.
            'plazo_dias' => ['nullable', 'integer', 'min:0', 'max:365'],
        ];
    }

    public function messages(): array
    {
        return [
            'nit.required' => $this->route('proveedor')
                ? 'El NIT no se puede dejar vacío: cámbielo si está mal.'
                : 'Escriba el NIT del proveedor.',
            'nit.regex' => 'El NIT solo puede tener números, puntos, guion y espacios (ej.: 900123456-7).',
            'nit.max' => 'El NIT no puede tener más de 30 caracteres.',
            'asesor.max' => 'El nombre del asesor no puede tener más de 120 caracteres.',
        ];
    }

    public function after(): array
    {
        return [function (Validator $validator) {
            $actual = $this->route('proveedor');
            $otros = fn () => Proveedor::query()->when($actual, fn ($q) => $q->whereKeyNot($actual->id));

            // Cada duplicado se revisa si su propio campo no falló, para ofrecer "Usar ese
            // proveedor" aunque falte otro dato (por ejemplo, nombre repetido sin NIT).
            if (! $validator->errors()->has('nombre') && $this->filled('nombre')
                && ($mismo = $otros()->where('nombre', $this->input('nombre'))->first(['id', 'nombre']))) {
                $this->existente = $mismo;
                $validator->errors()->add('nombre', "Ya existe el proveedor {$mismo->nombre}.");

                return;
            }

            $nit = $validator->errors()->has('nit') ? '' : Proveedor::normalizarNit($this->input('nit'));
            if ($nit !== '' && ! $this->validarDigitoVerificacion($validator, $actual)) {
                return;
            }
            if ($nit !== '') {
                // El mismo NIT con o sin su DV es el mismo proveedor ("900123456" = "900123456-8").
                $candidatos = [$nit];
                $base = DigitoVerificacion::separar($this->input('nit'))['base'];
                if (DigitoVerificacion::baseValida($base)) {
                    $candidatos = array_unique([...$candidatos, $base, $base.DigitoVerificacion::calcular($base)]);
                }
                $mismo = $otros()->whereNotNull('nit')
                    ->whereRaw("LOWER(REPLACE(REPLACE(REPLACE(nit, '.', ''), '-', ''), ' ', '')) IN (".implode(',', array_fill(0, count($candidatos), '?')).')', array_values($candidatos))
                    ->first(['id', 'nombre']);
                if ($mismo) {
                    $this->existente = $mismo;
                    $validator->errors()->add('nit', "Ese NIT ya es del proveedor {$mismo->nombre}.");
                }
            }
        }];
    }

    /** RF-04 / RF-20: base de 5 a 15 dígitos y DV pegado correcto. Devuelve false si agregó un error. */
    private function validarDigitoVerificacion(Validator $validator, ?Proveedor $actual): bool
    {
        $texto = (string) $this->input('nit');
        if ($actual && $actual->nit !== null && trim($actual->nit) === $texto) {
            return true;
        }

        ['base' => $base, 'dv' => $pegado] = DigitoVerificacion::separar($texto);
        if (! DigitoVerificacion::baseValida($base)) {
            $validator->errors()->add('nit', 'El NIT debe tener entre 5 y 15 dígitos, sin contar el dígito de verificación.');

            return false;
        }
        $calculado = DigitoVerificacion::calcular($base);
        if ($pegado !== null && $pegado !== $calculado) {
            $validator->errors()->add('nit', "El dígito de verificación no coincide: debería ser {$calculado}.");

            return false;
        }

        return true;
    }

    protected function failedValidation(Validator $validator): void
    {
        $cuerpo = ['message' => $validator->errors()->first(), 'errors' => $validator->errors()];
        if ($this->existente) {
            $cuerpo['proveedor_existente_id'] = $this->existente->id;
            $cuerpo['proveedor_existente'] = $this->existente->nombre;
        }

        throw new ValidationException($validator, response()->json($cuerpo, 422));
    }
}
