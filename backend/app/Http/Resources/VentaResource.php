<?php

namespace App\Http\Resources;

use App\Models\Venta;
use App\Support\TotalesVenta;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/** @mixin Venta  RF-06 / RF-07: la venta se muestra completa, con ítems reversados incluidos. */
class VentaResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'estado' => $this->estado,
            'forma_pago' => $this->forma_pago,
            'cliente' => $this->whenLoaded('cliente', fn () => $this->cliente ? [
                'id' => $this->cliente->id,
                'nombre' => $this->cliente->nombre,
                'documento' => $this->cliente->documento,
                'plazo_dias' => $this->cliente->plazo_dias,
            ] : null),
            'factura_contapyme' => $this->factura_contapyme,
            // S-73: venta a crédito de solo valor (sin ítems): documento y valor total con IVA.
            'solo_valor' => $this->esSoloValor(),
            'tipo_documento' => $this->tipo_documento,
            'documento' => $this->tipo_documento?->descripcion($this->factura_contapyme),
            'valor_total' => $this->valor_total,
            'anulada' => $this->esSoloValor() && $this->relationLoaded('reversos') && $this->reversos->isNotEmpty(),
            'usuario' => $this->whenLoaded('usuario', fn () => ['id' => $this->usuario->id, 'name' => $this->usuario->name]),
            'created_at' => $this->created_at,
            'cerrada_at' => $this->cerrada_at,
            'descartada_at' => $this->descartada_at, // S-46: solo en ventas descartadas por el sistema
            'vence_el' => $this->vence_el?->toDateString(),
            'items' => VentaItemResource::collection($this->whenLoaded('items')),
            // S-33 / S-15: precios con IVA incluido. Total = suma de los ítems vigentes; base e IVA
            // incluido se extraen (TotalesVenta, único lugar del cálculo). Usa los ítems ya cargados.
            'totales' => $this->whenLoaded('items', fn () => TotalesVenta::desglosar($this->items->map(fn ($item) => [
                'precio' => $item->precio_unitario,
                'iva' => $item->iva_porcentaje,
                'vigente' => $item->reversoItem === null,
            ]))->aArreglo()),
            // RF-24 (S-48): forma de pago de la venta de contado (vacía en crédito y en las anteriores).
            'pagos' => $this->whenLoaded('pagos', fn () => $this->pagos->map(fn ($p) => [
                'id' => $p->id,
                'cuenta' => $p->cuenta ? ['id' => $p->cuenta->id, 'nombre' => $p->cuenta->nombre, 'tipo' => $p->cuenta->tipo] : null,
                'valor' => $p->valor,
                'referencia' => $p->referencia,
            ])),
            'reversos' => $this->whenLoaded('reversos', fn () => $this->reversos->map(fn ($r) => [
                'id' => $r->id,
                'tipo' => $r->tipo,
                'motivo' => $r->motivo,
                'es_correccion_captura' => (bool) $r->es_correccion_captura, // S-152
                'valor' => $r->valor, // S-73: monto anulado de un registro de solo valor
                'created_at' => $r->created_at,
                'usuario' => ['id' => $r->usuario->id, 'name' => $r->usuario->name],
                'venta_item_ids' => $r->items->pluck('venta_item_id'),
            ])),
        ];
    }
}
