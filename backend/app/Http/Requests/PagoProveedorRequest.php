<?php

namespace App\Http\Requests;

use Illuminate\Validation\Rule;

/**
 * RF-17: pago a un proveedor. S-79: `ingreso_id` obligatorio, todo pago nuevo va a una factura o
 * remisión a crédito elegida (sin FIFO). Las reglas de negocio (proveedor, crédito, pendiente) las
 * valida PagoService con el documento bloqueado.
 */
class PagoProveedorRequest extends MovimientoDineroRequest
{
    public function rules(): array
    {
        return [
            ...parent::rules(),
            // S-110: solo se paga desde las cuentas activas habilitadas (Efectivo, Bancolombia, Caja Social).
            'cuenta_pago_id' => ['required', 'integer', Rule::exists('cuentas_pago', 'id')->where('activa', true)->where('paga_proveedores', true)],
            'ingreso_id' => ['required', 'integer'],
        ];
    }

    public function messages(): array
    {
        return [
            ...parent::messages(),
            'cuenta_pago_id.exists' => 'Esa cuenta no se usa para pagar a proveedores. Elija una de la lista.',
            'ingreso_id.required' => 'Elija la factura que va a pagar.',
        ];
    }
}
