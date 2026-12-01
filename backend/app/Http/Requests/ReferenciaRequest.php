<?php

namespace App\Http\Requests;

use App\Enums\Calidad;
use App\Models\Categoria;
use App\Models\CodigoUniversal;
use App\Services\StockMinimoService;
use App\Support\DescripcionReferencia;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Validator;

/**
 * RF-01: una referencia de una categoría que no admite código universal no puede tener
 * codigo_universal_id, y el universal debe ser de la misma categoría que la referencia.
 * Se valida sobre los valores efectivos (los enviados o, al editar, los ya guardados).
 *
 * S-25: codigo_fabricante (código de barras o QR del producto) es opcional y único por proveedor.
 * Si la referencia llega vacía y hay código de barras, la referencia es ese mismo código. Los dos
 * se recortan; vacío equivale a no tenerlo.
 *
 * S-124: al CREAR una referencia se exige `costo_inicial` > 0 (costo neto, sin IVA): es la sugerencia para su primera compra.
 * Solo se exceptúa el alta desde un ingreso (el diálogo «Crear referencia» del ingreso y de la corrección RF-28 manda
 * `desde_ingreso`): ahí el costo se escribe en la línea del documento y la referencia queda sin costo inicial. Al editar
 * no se pide ni se cambia: el costo de una referencia existente se actualiza con las compras confirmadas.
 *
 * S-108: al CREAR (todos los caminos de alta: Inventario, el diálogo del ingreso y la corrección RF-28) la descripción
 * final es `prefijo de la categoría + ' ' + lo escrito` (DescripcionReferencia). Al editar no se antepone nada.
 */
class ReferenciaRequest extends FormRequest
{
    private const SIN_DETALLE = 'Agregue el vehículo o el detalle (p. ej. RENAULT 9)';

    /** S-108: al crear, lo escrito dejó solo el prefijo de la categoría. */
    private bool $descripcionSinDetalle = false;

    protected function prepareForValidation(): void
    {
        $limpio = [];
        foreach (['codigo_referencia', 'codigo_fabricante'] as $campo) {
            if ($this->has($campo)) {
                $valor = is_string($this->input($campo)) ? trim($this->input($campo)) : $this->input($campo);
                $limpio[$campo] = $valor === '' ? null : $valor;
            }
        }
        $this->merge($limpio);

        // S-25: sin otra referencia, el código de barras hace de referencia.
        $fabricante = $this->input('codigo_fabricante', $this->route('referencia')?->codigo_fabricante);
        $refVacia = $this->has('codigo_referencia') ? $this->input('codigo_referencia') === null : $this->route('referencia') === null;
        if ($refVacia && is_string($fabricante) && $fabricante !== '') {
            $this->merge(['codigo_referencia' => $fabricante]);
        }

        // S-85: descripcion y codigo_referencia siempre en mayuscula (tambien cuando la referencia
        // sale del codigo de barras), para que la unicidad por proveedor compare ya normalizado.
        // codigo_fabricante no se toca.
        $mayus = [];
        foreach (['codigo_referencia', 'descripcion'] as $campo) {
            $valor = $this->input($campo);
            if (is_string($valor)) {
                $mayus[$campo] = mb_strtoupper(trim($valor));
            }
        }
        $this->merge($mayus);

        // S-108 / S-123: el nombre del producto de la categoría se antepone SOLO al crear (después de S-85; sin duplicarlo).
        if ($this->route('referencia') === null && is_numeric($this->input('categoria_id')) && is_string($this->input('descripcion'))) {
            $categoria = Categoria::find((int) $this->input('categoria_id'));
            if ($categoria !== null) {
                $prefijo = DescripcionReferencia::prefijo($categoria);
                // S-123: una categoría sin nombre del producto no antepone nada (la descripción queda como se escribió).
                if ($prefijo !== '') {
                    $final = DescripcionReferencia::componer($prefijo, $this->input('descripcion'));
                    $this->descripcionSinDetalle = DescripcionReferencia::sinDetalle($prefijo, $final);
                    $this->merge(['descripcion' => $final]);
                }
            }
        }
    }

    public function rules(): array
    {
        $referencia = $this->route('referencia');
        $requerido = $referencia ? 'sometimes' : 'required';
        $proveedorId = $this->input('proveedor_id', $referencia?->proveedor_id);

        return [
            'codigo_referencia' => [$requerido, 'string', 'max:80',
                Rule::unique('referencias')->where('proveedor_id', $proveedorId)->ignore($referencia?->id),
            ],
            'codigo_fabricante' => ['sometimes', 'nullable', 'string', 'max:120',
                Rule::unique('referencias')->where('proveedor_id', $proveedorId)->ignore($referencia?->id),
            ],
            'proveedor_id' => [$requerido, 'integer', 'exists:proveedores,id'],
            'categoria_id' => [$requerido, 'integer', 'exists:categorias,id'],
            'codigo_universal_id' => ['nullable', 'integer', 'exists:codigos_universales,id'],
            'calidad' => ['sometimes', 'nullable', Rule::enum(Calidad::class)], // S-23: fino | generico
            // S-23: el sistema no maneja marcas; un cliente viejo que la mande recibe 422.
            'marca_id' => ['prohibited'],
            'descripcion' => [$requerido, 'string', 'max:255'],
            'precio_venta' => [$requerido, 'numeric', 'gt:0', 'max:9999999999'], // RF-14: ningún precio puede ser 0
            // S-124: costo neto inicial (> 0) al crear; el alta desde un ingreso no lo pide. No se edita aquí.
            'desde_ingreso' => ['sometimes', 'boolean'],
            'costo_inicial' => $referencia ? ['prohibited'] : [Rule::requiredIf(! $this->boolean('desde_ingreso')), 'nullable', 'numeric', 'gt:0', 'max:9999999999'],
            'iva_venta_porcentaje' => ['sometimes', 'numeric', Rule::in([0, 19])], // RF-14 / S-15
            // RF-22: null = usa el general; 0 = no maneja mínimo.
            'stock_minimo' => ['sometimes', 'nullable', 'integer', 'min:0', 'max:'.StockMinimoService::MAXIMO],
        ];
    }

    public function messages(): array
    {
        return [
            'marca_id.prohibited' => 'El sistema no maneja marcas: la referencia se distingue por código, proveedor y calidad (S-23).',
            'codigo_referencia.required' => 'Escriba la referencia del proveedor o el código de barras del producto.',
            'descripcion.required' => self::SIN_DETALLE,
            'codigo_referencia.unique' => 'Este proveedor ya tiene una referencia con ese código.',
            'codigo_fabricante.unique' => 'Este proveedor ya tiene otra referencia con ese código de barras.',
            'costo_inicial.required' => 'Escriba el costo neto de la referencia (mayor que 0).',
            'costo_inicial.gt' => 'El costo neto debe ser mayor que 0.',
            'costo_inicial.numeric' => 'El costo neto debe ser un número.',
            'costo_inicial.prohibited' => 'El costo de una referencia existente se actualiza con sus compras confirmadas.',
            'stock_minimo.integer' => 'El stock mínimo debe ser un número entero.',
            'stock_minimo.min' => 'El stock mínimo no puede ser negativo.',
            'stock_minimo.max' => 'El stock mínimo no puede pasar de '.StockMinimoService::MAXIMO.'.',
        ];
    }

    public function after(): array
    {
        return [function (Validator $validator) {
            // S-108: solo el prefijo (sin vehículo ni detalle) no es una descripción.
            if ($this->descripcionSinDetalle) {
                $validator->errors()->add('descripcion', self::SIN_DETALLE);
            }

            if ($validator->errors()->isNotEmpty()) {
                return;
            }

            $referencia = $this->route('referencia');
            $universalId = $this->has('codigo_universal_id')
                ? $this->input('codigo_universal_id')
                : $referencia?->codigo_universal_id;

            if ($universalId === null) {
                return;
            }

            // RF-22: el mínimo de una referencia de un universal se define en el universal.
            if ($this->input('stock_minimo') !== null) {
                $codigo = CodigoUniversal::whereKey($universalId)->value('codigo');
                $validator->errors()->add('stock_minimo', "Esta referencia pertenece al universal {$codigo}: el stock mínimo se define en el universal.");

                return;
            }

            $categoria = Categoria::find($this->input('categoria_id', $referencia?->categoria_id));

            if (! $categoria->admite_codigo_universal) {
                $validator->errors()->add('codigo_universal_id', "La categoría {$categoria->nombre} no admite código universal (RF-01).");

                return;
            }

            if (CodigoUniversal::whereKey($universalId)->value('categoria_id') !== $categoria->id) {
                $validator->errors()->add('codigo_universal_id', 'El código universal pertenece a otra categoría.');
            }
        }];
    }
}
