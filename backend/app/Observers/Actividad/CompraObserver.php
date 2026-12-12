<?php

namespace App\Observers\Actividad;

use App\Enums\EstadoIngreso;
use App\Enums\FormaPago;
use App\Enums\TipoActividad;
use App\Enums\TipoIngreso;
use App\Models\Ingreso;
use App\Models\IngresoCorreccion;
use App\Models\IngresoItem;
use App\Models\Proveedor;
use App\Services\RegistroActividad;
use App\Support\FrasesActividad as F;
use Illuminate\Support\Facades\Auth;

/**
 * S-180: compras. Solo cuentan el ingreso confirmado (RF-04, RF-05, RF-20) y su corrección (RF-28): los borradores no
 * dejan eventos. Confirmar crea muchas unidades y movimientos, pero el ingreso cambia de estado una sola vez: un evento.
 */
class CompraObserver
{
    public function __construct(private readonly RegistroActividad $registro) {}

    public function updated(Ingreso $ingreso): void
    {
        if (! $ingreso->wasChanged('estado') || $ingreso->estado !== EstadoIngreso::Confirmado) {
            return;
        }

        $unidades = (int) IngresoItem::query()->where('ingreso_id', $ingreso->id)->sum('cantidad');
        $credito = $ingreso->forma_pago === FormaPago::Credito;

        $this->registro->registrar(
            TipoActividad::Compras, 'confirmo',
            "confirmó la {$this->documento($ingreso)} de {$this->proveedor($ingreso->proveedor_id)} por ".F::pesos($ingreso->total),
            'ingresos', $ingreso->id,
            detalle: F::cantidad($unidades, 'unidad', 'unidades').($credito ? ' · A crédito' : ' · De contado'),
            usuarioId: $ingreso->confirmado_por ?? Auth::id(),
        );
    }

    /** Un borrador nuevo no deja evento; la corrección de un confirmado (RF-28), sí. */
    public function created(Ingreso|IngresoCorreccion $correccion): void
    {
        if ($correccion instanceof Ingreso) {
            return;
        }
        $ingreso = Ingreso::query()->find($correccion->ingreso_id, ['id', 'tipo', 'numero_documento', 'proveedor_id']);
        if (! $ingreso) {
            return;
        }

        $total = bccomp((string) $correccion->total_anterior, (string) $correccion->total_nuevo, 2) === 0
            ? ''
            : ': total de '.F::pesos($correccion->total_anterior).' a '.F::pesos($correccion->total_nuevo);
        $unidades = array_filter([
            $correccion->unidades_creadas > 0 ? F::cantidad($correccion->unidades_creadas, 'unidad nueva', 'unidades nuevas') : null,
            $correccion->unidades_retiradas > 0 ? F::cantidad($correccion->unidades_retiradas, 'unidad retirada', 'unidades retiradas') : null,
        ]);

        $this->registro->registrar(
            TipoActividad::Compras, 'corrigio',
            "corrigió la {$this->documento($ingreso)} de {$this->proveedor($ingreso->proveedor_id)} ya confirmada{$total}".F::motivo($correccion->motivo),
            'ingresos', $ingreso->id, importante: true,
            detalle: $unidades === [] ? null : implode(' · ', $unidades),
            usuarioId: $correccion->usuario_id,
        );
    }

    private function documento(Ingreso $ingreso): string
    {
        return ($ingreso->tipo === TipoIngreso::Factura ? 'factura ' : 'remisión ').$ingreso->numero_documento;
    }

    private function proveedor(?int $id): string
    {
        return (string) (Proveedor::query()->whereKey($id)->value('nombre') ?? 'un proveedor');
    }
}
