<?php

namespace App\Observers\Actividad;

use App\Enums\EstadoVenta;
use App\Enums\TipoActividad;
use App\Models\Cliente;
use App\Models\Venta;
use App\Services\RegistroActividad;
use App\Services\VentaService;
use App\Support\FrasesActividad as F;
use Illuminate\Support\Facades\Auth;

/**
 * S-168: cierre de una venta (RF-06, RF-14) y registro de cartera a crédito de solo valor (S-73). Abrir y escanear no
 * dejan eventos (una operación = un evento; cada escaneo no es una operación del historial). Los descartes (S-46, S-156)
 * los registra VentaService::descartarVacias con un solo evento.
 */
class VentaObserver
{
    public function __construct(private readonly RegistroActividad $registro) {}

    public function created(Venta $venta): void
    {
        if ($venta->estado !== EstadoVenta::Cerrada || ! $venta->esSoloValor()) {
            return;
        }

        $this->registro->registrar(
            TipoActividad::Venta, 'registro',
            "registró la venta a crédito #{$venta->id} de {$this->cliente($venta)} por ".F::pesos($venta->valor_total),
            'ventas', $venta->id,
            detalle: $venta->tipo_documento?->descripcion($venta->factura_contapyme),
            usuarioId: $venta->usuario_id,
        );
    }

    public function updated(Venta $venta): void
    {
        if (! $venta->wasChanged('estado') || $venta->estado !== EstadoVenta::Cerrada) {
            return;
        }

        $totales = app(VentaService::class)->totales($venta->id);
        $productos = $venta->items()->whereDoesntHave('reversoItem')->count();
        $resumen = $venta->esCredito()
            ? "cerró la venta a crédito #{$venta->id} de {$this->cliente($venta)} por ".F::pesos($totales->total)
            : "cerró la venta de contado #{$venta->id} por ".F::pesos($totales->total);

        $this->registro->registrar(
            TipoActividad::Venta, 'cerro', $resumen, 'ventas', $venta->id,
            detalle: F::cantidad($productos, 'producto', 'productos'),
            usuarioId: Auth::id() ?? $venta->usuario_id,
        );
    }

    private function cliente(Venta $venta): string
    {
        return (string) (Cliente::query()->whereKey($venta->cliente_id)->value('nombre') ?? 'un cliente');
    }
}
