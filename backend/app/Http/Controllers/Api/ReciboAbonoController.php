<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Cliente;
use App\Models\CuentaPago;
use App\Models\ReciboAbono;
use App\Services\AbonoService;
use App\Services\CarteraService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/**
 * RF-15 (S-140, ajusta S-79): recibos de abono de un cliente. Un pago repartido en varias facturas o
 * remisiones, con excedente como saldo a favor. Mostrador y admin; no hay rutas para editar ni borrar.
 * El excedente lo calcula el servidor; el cliente nunca lo manda.
 */
class ReciboAbonoController extends Controller
{
    public function __construct(
        private readonly AbonoService $abonos,
        private readonly CarteraService $cartera,
    ) {}

    public function store(Request $request, Cliente $cliente): JsonResponse
    {
        $datos = $request->validate([
            'valor' => ['required', 'numeric', 'decimal:0,2', 'gt:0', 'max:999999999999'],
            'cuenta_pago_id' => ['required', 'integer', Rule::exists('cuentas_pago', 'id')->where('activa', true)],
            'referencia' => ['nullable', 'string', 'max:60'],
            'nota' => ['nullable', 'string', 'max:255'],
            'aplicaciones' => ['present', 'array', 'max:200'],
            'aplicaciones.*.venta_id' => ['required', 'integer'],
            'aplicaciones.*.valor' => ['required', 'numeric', 'decimal:0,2', 'gt:0', 'max:999999999999'],
        ], [
            'valor.gt' => 'El valor recibido debe ser mayor que 0.',
            'valor.decimal' => 'El valor admite hasta 2 decimales.',
            'cuenta_pago_id.required' => 'Elija la cuenta donde entra el abono.',
            'cuenta_pago_id.exists' => 'Elija una cuenta activa de la lista.',
        ]);

        $recibo = $this->abonos->registrarRecibo(
            $cliente,
            $datos['valor'],
            CuentaPago::findOrFail($datos['cuenta_pago_id']),
            $datos['referencia'] ?? null,
            $datos['nota'] ?? null,
            $datos['aplicaciones'],
            $request->user(),
        );

        return response()->json([
            'recibo' => $this->recibo($recibo),
            'resumen' => $this->cartera->resumenDe($cliente),
        ], 201);
    }

    /** S-140: reparto sugerido (sin escribir). `modo` = antiguas | nuevas. */
    public function propuesta(Request $request, Cliente $cliente): JsonResponse
    {
        $datos = $request->validate([
            'modo' => ['required', Rule::in(['antiguas', 'nuevas'])],
            'valor' => ['required', 'numeric', 'decimal:0,2', 'gt:0', 'max:999999999999'],
        ]);

        return response()->json($this->abonos->propuesta($cliente, $datos['modo'], $datos['valor']));
    }

    /** S-140: anula el recibo completo (motivo obligatorio). El mostrador, solo los de hoy. */
    public function anular(Request $request, ReciboAbono $recibo): JsonResponse
    {
        $datos = $request->validate(['motivo' => ['required', 'string', 'min:3', 'max:500']]);

        $this->abonos->anularRecibo($recibo, $datos['motivo'], $request->user());

        return response()->json([
            'recibo' => $this->recibo($recibo->refresh()),
            'resumen' => $this->cartera->resumenDe($recibo->cliente()->firstOrFail()),
        ], 201);
    }

    /** S-140: aplica saldo a favor a facturas o remisiones (sin movimiento de caja). */
    public function aplicarSaldoAFavor(Request $request, Cliente $cliente): JsonResponse
    {
        $datos = $request->validate([
            'aplicaciones' => ['required', 'array', 'min:1', 'max:200'],
            'aplicaciones.*.venta_id' => ['required', 'integer'],
            'aplicaciones.*.valor' => ['required', 'numeric', 'decimal:0,2', 'gt:0', 'max:999999999999'],
        ], ['aplicaciones.required' => 'Elija al menos una factura o remisión.', 'aplicaciones.min' => 'Elija al menos una factura o remisión.']);

        $this->abonos->aplicarSaldoAFavor($cliente, $datos['aplicaciones'], $request->user());

        return response()->json(['resumen' => $this->cartera->resumenDe($cliente)], 201);
    }

    /** @return array<string, mixed> */
    private function recibo(ReciboAbono $recibo): array
    {
        $recibo->load('usuario:id,name', 'cuenta:id,nombre,tipo', 'anulacion.usuario:id,name', 'aplicaciones');

        return [
            'id' => $recibo->id,
            'cliente_id' => $recibo->cliente_id,
            'fecha' => $recibo->fecha->toDateString(),
            'valor' => $recibo->valor,
            'cuenta' => $recibo->cuenta ? ['id' => $recibo->cuenta->id, 'nombre' => $recibo->cuenta->nombre, 'tipo' => $recibo->cuenta->tipo] : null,
            'referencia' => $recibo->referencia,
            'nota' => $recibo->nota,
            'usuario' => $recibo->usuario ? ['id' => $recibo->usuario->id, 'name' => $recibo->usuario->name] : null,
            'anulado' => $recibo->anulacion !== null,
            'aplicaciones' => $recibo->aplicaciones->map(fn ($a) => [
                'id' => $a->id,
                'venta_id' => $a->venta_id,
                'valor' => $a->valor,
                'saldo_a_favor' => (bool) $a->saldo_a_favor,
            ])->values(),
        ];
    }
}
