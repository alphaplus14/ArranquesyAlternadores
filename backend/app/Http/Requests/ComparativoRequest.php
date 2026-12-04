<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Support\Carbon;
use Illuminate\Validation\Validator;

/**
 * S-147 (RF-29, RF-30): parámetros del «Comparativo» del contable. El rol lo decide el middleware `rol:contable`
 * (el admin pasa). `periodo` y un `comparar` en formato Y-m no pueden ser meses futuros ni el mismo mes.
 */
class ComparativoRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    /** @return array<string, array<int, mixed>> */
    public function rules(): array
    {
        return [
            'periodo' => ['sometimes', 'nullable', 'date_format:Y-m'],
            'comparar' => ['sometimes', 'nullable', 'regex:/^(mes_anterior|anio_anterior|\d{4}-(0[1-9]|1[0-2]))$/'],
            'alcance' => ['sometimes', 'nullable', 'in:hasta_hoy,mes_completo'],
        ];
    }

    public function withValidator(Validator $validador): void
    {
        $validador->after(function (Validator $v) {
            $actual = Carbon::today()->format('Y-m');
            $a = $this->periodo();
            $b = $this->comparar();
            if ($a > $actual) {
                $v->errors()->add('periodo', 'El período no puede ser un mes futuro.');
            }
            if (preg_match('/^\d{4}-\d{2}$/', $b) && $b > $actual) {
                $v->errors()->add('comparar', 'El mes de comparación no puede ser futuro.');
            }
            if ($b === $a) {
                $v->errors()->add('comparar', 'Elija un mes distinto del período.');
            }
        });
    }

    public function periodo(): string
    {
        return $this->input('periodo') ?: Carbon::today()->format('Y-m');
    }

    public function comparar(): string
    {
        return $this->input('comparar') ?: 'mes_anterior';
    }

    public function alcance(): ?string
    {
        return $this->input('alcance') ?: null;
    }

    /** @return array<string, string> */
    public function messages(): array
    {
        return ['comparar.regex' => 'Elija con qué comparar: «Mes anterior», «Mismo mes del año anterior» o un mes.'];
    }
}
