<?php

namespace App\Http\Controllers\Api;

use App\Enums\TipoCuentaPago;
use App\Http\Controllers\Controller;
use App\Models\CuentaPago;
use App\Services\CuentaPagoService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/**
 * RF-24 (S-48): cuentas de pago. GET para admin y mostrador (solo activas; el admin puede pedir
 * también las inactivas para gestionarlas). Crear, editar y desactivar: solo admin. No hay DELETE.
 * Cada cambio queda en la auditoría (Auditable, RF-11).
 */
class CuentaPagoController extends Controller
{
    public function __construct(private readonly CuentaPagoService $cuentas) {}

    public function index(Request $request): JsonResponse
    {
        // S-110: ?para=pago_proveedor devuelve solo las cuentas activas habilitadas para pagar a proveedores.
        $request->validate(['para' => ['sometimes', Rule::in(['pago_proveedor'])]], ['para.in' => 'Ese filtro de cuentas no es válido.']);

        return response()->json([
            'data' => $this->cuentas->catalogo(
                $request->user()->rol,
                $request->boolean('incluir_inactivas'),
                $request->query('para') === 'pago_proveedor',
            ),
        ]);
    }

    public function store(Request $request): JsonResponse
    {
        $datos = $this->validar($request);

        return response()->json($this->cuentas->crear($datos)->aCatalogo(), 201);
    }

    public function update(Request $request, CuentaPago $cuenta): JsonResponse
    {
        $datos = $this->validar($request, $cuenta);

        return response()->json($this->cuentas->actualizar($cuenta, $datos)->aCatalogo());
    }

    private function validar(Request $request, ?CuentaPago $cuenta = null): array
    {
        $parcial = $cuenta !== null ? 'sometimes' : 'required';
        $datos = $request->validate([
            'nombre' => [$parcial, 'string', 'min:2', 'max:60', Rule::unique('cuentas_pago', 'nombre')->ignore($cuenta?->id)],
            'tipo' => [$parcial, Rule::in(TipoCuentaPago::valores())],
            'activa' => ['sometimes', 'boolean'],
            // S-110: solo en efectivo o banco; otro tipo responde 422 en el servicio.
            'paga_proveedores' => ['sometimes', 'boolean'],
            // S-88: opcional. Solo una billetera lo conserva; otro tipo responde 422 en el servicio.
            'propietario_id' => ['sometimes', 'nullable', 'integer', Rule::exists('propietarios', 'id')->where('activo', true)],
        ], [
            'nombre.required' => 'Escriba el nombre de la cuenta.',
            'nombre.unique' => 'Ya existe una cuenta con ese nombre.',
            'tipo.in' => 'Elija el tipo: efectivo, banco, datáfono o billetera.',
        ]);
        if (isset($datos['nombre'])) {
            $datos['nombre'] = trim($datos['nombre']);
        }

        return $datos;
    }
}
