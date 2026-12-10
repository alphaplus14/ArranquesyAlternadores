<?php

namespace App\Observers\Actividad;

use App\Enums\TipoActividad;
use App\Enums\TipoIngreso;
use App\Models\CuentaPago;
use App\Models\Ingreso;
use App\Models\PagoAnulacion;
use App\Models\PagoProveedor;
use App\Models\Proveedor;
use App\Services\RegistroActividad;
use App\Support\FrasesActividad as F;

/** S-180: pagos a proveedores (RF-17) y su anulación. Una fila cada uno: un evento cada uno. */
class PagoObserver
{
    public function __construct(private readonly RegistroActividad $registro) {}

    public function created(PagoProveedor|PagoAnulacion $modelo): void
    {
        $modelo instanceof PagoProveedor ? $this->pago($modelo) : $this->anulado($modelo);
    }

    private function pago(PagoProveedor $pago): void
    {
        $cuenta = CuentaPago::query()->whereKey($pago->cuenta_pago_id)->value('nombre');
        $documento = $this->documento($pago->ingreso_id);

        $this->registro->registrar(
            TipoActividad::Proveedores, 'registro',
            "registró un pago a {$this->proveedor($pago->proveedor_id)} por ".F::pesos($pago->valor)
                .($documento ? " ({$documento})" : '').($cuenta ? " desde {$cuenta}" : ''),
            'proveedores', $pago->proveedor_id,
            detalle: $pago->nota ? "Nota: {$pago->nota}" : null,
            usuarioId: $pago->usuario_id,
        );
    }

    private function anulado(PagoAnulacion $anulacion): void
    {
        $pago = PagoProveedor::query()->find($anulacion->pago_id, ['id', 'proveedor_id', 'ingreso_id', 'valor']);
        if (! $pago) {
            return;
        }
        $documento = $this->documento($pago->ingreso_id);

        $this->registro->registrar(
            TipoActividad::Proveedores, 'anulo',
            "anuló el pago a {$this->proveedor($pago->proveedor_id)} por ".F::pesos($pago->valor)
                .($documento ? " ({$documento})" : '').F::motivo($anulacion->motivo),
            'proveedores', $pago->proveedor_id, importante: true, usuarioId: $anulacion->usuario_id,
        );
    }

    private function proveedor(?int $id): string
    {
        return (string) (Proveedor::query()->whereKey($id)->value('nombre') ?? 'un proveedor');
    }

    private function documento(?int $ingresoId): ?string
    {
        $ingreso = $ingresoId ? Ingreso::query()->find($ingresoId, ['id', 'tipo', 'numero_documento']) : null;

        return $ingreso ? ($ingreso->tipo === TipoIngreso::Factura ? 'factura ' : 'remisión ').$ingreso->numero_documento : null;
    }
}
