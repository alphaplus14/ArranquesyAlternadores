<?php

namespace App\Services;

use App\Enums\EstadoIngreso;
use App\Enums\EstadoVenta;
use App\Enums\FormaPago;
use App\Enums\TipoIngreso;
use App\Models\Ingreso;
use App\Models\Venta;
use Illuminate\Support\Carbon;

/**
 * S-124 (RF-17, RF-18): un documento de cartera (venta a crédito o compra confirmada) para verlo en una modal. Solo lee:
 * el pendiente sale de los mismos cálculos de la cartera y de las cuentas por pagar.
 */
class ConsultaDocumentoService
{
    public function __construct(private readonly CarteraService $cartera) {}

    /** @return array<string, mixed> */
    public function venta(Venta $venta, bool $conItems): array
    {
        // Solo ventas a crédito cerradas: son las únicas que están en la cartera (S-09).
        abort_unless($venta->forma_pago === FormaPago::Credito && $venta->estado === EstadoVenta::Cerrada, 404);

        $venta->load('cliente', 'usuario:id,name', 'reversos', 'items.reversoItem', 'items.unidad.referencia:id,codigo_referencia,descripcion');

        $vigentes = $venta->items->filter(fn ($i) => $i->reversoItem === null);
        $anulada = $venta->esSoloValor() ? $venta->reversos->isNotEmpty() : $venta->items->isNotEmpty() && $vigentes->isEmpty();

        // La fila de la cartera del cliente (total neto de devoluciones y pendiente).
        $fila = $this->cartera->detalle($venta->cliente, null, ['busqueda' => "#{$venta->id}"])['ventas'][0] ?? null;
        $total = $fila['total'] ?? self::dec($venta->esSoloValor() ? $venta->valor_total : $venta->items->sum('precio_unitario'));
        $pendiente = $anulada ? '0.00' : ($fila['pendiente'] ?? '0.00');
        $vencida = ! $anulada && ($fila['estado'] ?? null) === 'vencida';
        $numero = $venta->factura_contapyme ?: null;

        return [
            'clase' => 'venta',
            'id' => $venta->id,
            'tipo' => $venta->tipo_documento?->value ?? ($numero ? TipoIngreso::Factura->value : null),
            'numero' => $numero,
            'estado' => $anulada ? 'anulada' : ($vencida ? 'vencida' : (bccomp($pendiente, '0', 2) <= 0 ? 'pagada' : 'vigente')),
            'forma_pago' => $venta->forma_pago->value,
            'fecha' => $venta->cerrada_at?->copy()->setTimezone(config('app.zona_local', 'America/Bogota'))->toDateString(),
            'titular' => ['nombre' => $venta->cliente->nombre, 'documento' => $venta->cliente->documento],
            'vence_el' => $venta->vence_el?->toDateString(),
            'usuario' => $venta->usuario?->name,
            'total' => $total,
            'pagado' => $anulada ? '0.00' : bcsub($total, $pendiente, 2),
            'pendiente' => $pendiente,
            'saldo_inicial' => false,
            'corregida' => false,
            'cubierta_por' => null,
            // Una de solo valor no tiene ítems (S-73). Como en la venta, agrupados por referencia y precio (S-153).
            'items' => $conItems && $vigentes->isNotEmpty()
                ? $vigentes->groupBy(fn ($i) => $i->unidad->referencia_id.'|'.$i->precio_unitario)->map(fn ($g) => [
                    'codigo' => $g->first()->unidad->referencia->codigo_referencia,
                    'descripcion' => $g->first()->unidad->referencia->descripcion,
                    'cantidad' => $g->count(),
                    'precio' => self::dec($g->first()->precio_unitario),
                ])->values()->all()
                : null,
        ];
    }

    /** @return array<string, mixed> */
    public function ingreso(Ingreso $ingreso, bool $conItems): array
    {
        abort_unless($ingreso->estado === EstadoIngreso::Confirmado, 404);

        $ingreso->load('proveedor', 'usuario:id,name', 'factura:id,numero_documento,estado', 'items.referencia:id,codigo_referencia,descripcion')
            ->loadExists('correcciones');

        $total = $ingreso->total === null ? null : self::dec($ingreso->total);
        // RF-19: una remisión cubierta no se debe: cuenta la factura.
        $cubierta = $ingreso->factura?->estado === EstadoIngreso::Confirmado ? $ingreso->factura->numero_documento : null;
        $pendientes = collect($this->cartera->saldoProveedor($ingreso->proveedor)->documentos);
        $fila = $ingreso->forma_pago === FormaPago::Credito ? $pendientes->firstWhere('id', $ingreso->id) : null;
        $pendiente = $fila['pendiente'] ?? '0.00';
        $vencida = ($fila['dias_vencido'] ?? 0) > 0;

        return [
            'clase' => 'ingreso',
            'id' => $ingreso->id,
            'tipo' => $ingreso->tipo->value,
            'numero' => $ingreso->numero_documento,
            'estado' => $cubierta !== null ? 'cubierta' : ($vencida ? 'vencida' : ($fila === null ? 'pagada' : 'vigente')),
            'forma_pago' => $ingreso->forma_pago->value,
            'fecha' => $ingreso->fecha?->toDateString(),
            'titular' => ['nombre' => $ingreso->proveedor->nombre, 'documento' => $ingreso->proveedor->nit],
            'vence_el' => $ingreso->vence_el?->toDateString(),
            'usuario' => $ingreso->usuario?->name,
            'total' => $total,
            'pagado' => $cubierta !== null || $total === null ? null : bcsub($total, $pendiente, 2),
            'pendiente' => $pendiente,
            'saldo_inicial' => (bool) $ingreso->saldo_inicial,
            'corregida' => (bool) $ingreso->correcciones_exists,
            'cubierta_por' => $cubierta,
            // Una línea quitada por una corrección queda en cantidad 0 (RF-28): no se muestra.
            'items' => $conItems && $ingreso->items->where('cantidad', '>', 0)->isNotEmpty()
                ? $ingreso->items->where('cantidad', '>', 0)->map(fn ($i) => [
                    'codigo' => $i->referencia->codigo_referencia,
                    'descripcion' => $i->referencia->descripcion,
                    'cantidad' => (int) $i->cantidad,
                    'precio' => $i->costo_unitario === null ? null : self::dec($i->costo_unitario),
                ])->values()->all()
                : null,
        ];
    }

    private static function dec(mixed $valor): string
    {
        return bcadd((string) ($valor ?? '0'), '0', 2);
    }
}
