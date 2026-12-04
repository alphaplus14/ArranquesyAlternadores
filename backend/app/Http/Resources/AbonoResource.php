<?php

namespace App\Http\Resources;

use App\Models\AbonoCliente;
use App\Services\AbonoService;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * RF-15: un abono, con su anulación si la tiene (sigue visible, no cuenta en el saldo).
 *
 * @mixin AbonoCliente
 */
class AbonoResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'cliente_id' => $this->cliente_id,
            // S-32 / S-79: la venta a la que va el abono; null solo en abonos generales anteriores a S-79 (se leen FIFO).
            'venta_id' => $this->venta_id,
            'aplicado_a' => $this->aplicadoA(),
            // S-140: recibo al que pertenece la fila (null en abonos anteriores) y si es su saldo a favor.
            'recibo_id' => $this->recibo_id,
            'saldo_a_favor' => (bool) $this->saldo_a_favor,
            'fecha' => $this->fecha?->toDateString(),
            'valor' => $this->valor,
            'medio' => $this->medio,
            // RF-24 (S-48): cuenta (null en registros anteriores).
            'cuenta' => $this->whenLoaded('cuenta', fn () => $this->cuenta ? ['id' => $this->cuenta->id, 'nombre' => $this->cuenta->nombre, 'tipo' => $this->cuenta->tipo] : null),
            'referencia' => $this->referencia,
            'nota' => $this->nota,
            'created_at' => $this->created_at,
            // S-105: nombre del cliente cuando el abono se lista fuera de su cartera (Caja del día).
            'cliente' => $this->whenLoaded('cliente', fn () => $this->cliente ? ['id' => $this->cliente->id, 'nombre' => $this->cliente->nombre] : null),
            'usuario' => $this->whenLoaded('usuario', fn () => ['id' => $this->usuario->id, 'name' => $this->usuario->name]),
            'anulado' => $this->relationLoaded('anulacion') ? $this->anulacion !== null : null,
            // S-104: solo informativo (la regla la aplica AbonoService::anular). Sin consultas: usa la anulación cargada.
            'puede_anular' => AbonoService::puedeAnular($request->user(), (string) $this->fecha?->toDateString(), $this->relationLoaded('anulacion') && $this->anulacion !== null),
            'anulacion' => $this->whenLoaded('anulacion', fn () => $this->anulacion ? [
                'id' => $this->anulacion->id,
                'motivo' => $this->anulacion->motivo,
                'created_at' => $this->anulacion->created_at,
                'usuario' => $this->anulacion->relationLoaded('usuario')
                    ? ['id' => $this->anulacion->usuario->id, 'name' => $this->anulacion->usuario->name]
                    : null,
            ] : null),
        ];
    }
}
