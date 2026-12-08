<?php

namespace App\Observers\Actividad;

use App\Enums\GrupoCaja;
use App\Enums\TipoActividad;
use App\Models\CierreCaja;
use App\Models\CierreReapertura;
use App\Models\CuentaPago;
use App\Models\MovimientoCaja;
use App\Models\MovimientoCajaAnulacion;
use App\Models\RecaudoDocumento;
use App\Models\RecaudoDocumentoAnulacion;
use App\Services\MovimientoCajaService;
use App\Services\RegistroActividad;
use App\Support\FrasesActividad as F;

/**
 * S-168: caja diaria (RF-24 a RF-26, S-76, S-157). Gastos e ingresos, el «papelito», el ingreso de mostrador, los
 * recaudos SAS, el cierre y la reapertura: cada uno es una fila inmutable y deja un evento. Cambiar el papelito anula el
 * anterior solo (MovimientoCajaService::MOTIVO_CAMBIO_PAPELITO): esa anulación automática no deja evento aparte, el
 * papelito nuevo dice el valor anterior.
 */
class CajaObserver
{
    public function __construct(private readonly RegistroActividad $registro) {}

    public function created(MovimientoCaja|MovimientoCajaAnulacion|RecaudoDocumento|RecaudoDocumentoAnulacion|CierreCaja|CierreReapertura $modelo): void
    {
        match (true) {
            $modelo instanceof MovimientoCaja => $this->movimiento($modelo),
            $modelo instanceof MovimientoCajaAnulacion => $this->movimientoAnulado($modelo),
            $modelo instanceof RecaudoDocumento => $this->recaudo($modelo),
            $modelo instanceof RecaudoDocumentoAnulacion => $this->recaudoAnulado($modelo),
            $modelo instanceof CierreCaja => $this->cierre($modelo),
            default => $this->reapertura($modelo),
        };
    }

    private function movimiento(MovimientoCaja $m): void
    {
        $fecha = $m->fecha->toDateString();
        if ($m->es_total_diario) {
            $anterior = MovimientoCaja::query()->where('fecha', $fecha)->where('es_total_diario', true)
                ->where('id', '<', $m->id)->orderByDesc('id')->value('valor');
            $resumen = $anterior === null
                ? 'registró las ventas en efectivo del día (papelito) por '.F::pesos($m->valor)
                : 'cambió las ventas en efectivo del día (papelito) de '.F::pesos($anterior).' a '.F::pesos($m->valor);
            $this->registro->registrar(TipoActividad::Caja, 'registro', $resumen, 'movimientos_caja', $m->id, usuarioId: $m->usuario_id);

            return;
        }

        $cuenta = $m->grupo === GrupoCaja::IngresoMostrador || $m->grupo === GrupoCaja::OtroIngreso
            ? CuentaPago::query()->whereKey($m->cuenta_pago_id)->value('nombre')
            : null;

        $this->registro->registrar(
            TipoActividad::Caja, 'registro',
            "registró {$this->queEs($m)} de ".F::pesos($m->valor).($cuenta ? " en {$cuenta}" : '').$this->concepto($m),
            'movimientos_caja', $m->id,
            detalle: $m->referencia ? "Referencia: {$m->referencia}" : null,
            usuarioId: $m->usuario_id,
        );
    }

    private function movimientoAnulado(MovimientoCajaAnulacion $anulacion): void
    {
        $m = MovimientoCaja::query()->find($anulacion->movimiento_id);
        if (! $m || ($m->es_total_diario && $anulacion->motivo === MovimientoCajaService::MOTIVO_CAMBIO_PAPELITO)) {
            return;
        }

        $que = $m->es_total_diario ? 'las ventas en efectivo del día (papelito)' : $this->queEs($m);

        $this->registro->registrar(
            TipoActividad::Caja, 'anulo',
            "anuló {$que} de ".F::pesos($m->valor).($m->es_total_diario ? '' : $this->concepto($m)).F::motivo($anulacion->motivo),
            'movimientos_caja', $m->id, importante: true, usuarioId: $anulacion->usuario_id,
        );
    }

    private function recaudo(RecaudoDocumento $r): void
    {
        $cuenta = CuentaPago::query()->whereKey($r->cuenta_pago_id)->value('nombre');

        $this->registro->registrar(
            TipoActividad::Caja, 'registro',
            'registró un recaudo de cartera SAS de '.F::pesos($r->valor)." ({$r->tipo_documento->descripcion($r->numero_documento)})".($cuenta ? " en {$cuenta}" : ''),
            'recaudos_documento', $r->id,
            detalle: $r->observacion ? "Observación: {$r->observacion}" : null,
            usuarioId: $r->usuario_id,
        );
    }

    private function recaudoAnulado(RecaudoDocumentoAnulacion $anulacion): void
    {
        $r = RecaudoDocumento::query()->find($anulacion->recaudo_id);
        if (! $r) {
            return;
        }

        $this->registro->registrar(
            TipoActividad::Caja, 'anulo',
            'anuló el recaudo de cartera SAS de '.F::pesos($r->valor)." ({$r->tipo_documento->descripcion($r->numero_documento)})".F::motivo($anulacion->motivo),
            'recaudos_documento', $r->id, importante: true, usuarioId: $anulacion->usuario_id,
        );
    }

    private function cierre(CierreCaja $c): void
    {
        $diferencia = (string) $c->diferencia;
        $cuadre = match (bccomp($diferencia, '0', 2)) {
            0 => 'cuadró exacto',
            1 => 'sobran '.F::pesos($diferencia),
            default => 'faltan '.F::pesos(bcmul($diferencia, '-1', 2)),
        };

        $this->registro->registrar(
            TipoActividad::Caja, 'cerro',
            'cerró la caja del '.F::fecha($c->fecha->toDateString()).': contó '.F::pesos($c->efectivo_contado).", {$cuadre}",
            'cierres_caja', $c->id,
            detalle: $c->observacion ? "Observación: {$c->observacion}" : null,
            usuarioId: $c->usuario_id,
        );
    }

    private function reapertura(CierreReapertura $r): void
    {
        $fecha = CierreCaja::query()->whereKey($r->cierre_id)->value('fecha');

        $this->registro->registrar(
            TipoActividad::Caja, 'reabrio',
            'reabrió la caja del '.F::fecha($fecha ? substr((string) $fecha, 0, 10) : null).F::motivo($r->motivo),
            'cierres_caja', $r->cierre_id, importante: true, usuarioId: $r->usuario_id,
        );
    }

    /** «un gasto», «un gasto fijo», «una cuota bancaria», «un ingreso externo», «otro ingreso», «un ingreso de mostrador». */
    private function queEs(MovimientoCaja $m): string
    {
        return match ($m->grupo) {
            GrupoCaja::Vario => 'un gasto',
            GrupoCaja::Fijo => 'un gasto fijo',
            GrupoCaja::Financiero => 'una cuota bancaria',
            GrupoCaja::IngresoExterno => 'un ingreso externo',
            GrupoCaja::OtroIngreso => 'otro ingreso',
            GrupoCaja::IngresoMostrador => 'un ingreso de mostrador',
            GrupoCaja::VentasEfectivoDia => 'las ventas en efectivo del día (papelito)',
            default => 'un movimiento de caja', // un grupo nuevo no debe tumbar (ni deshacer) el registro de caja
        };
    }

    private function concepto(MovimientoCaja $m): string
    {
        $concepto = trim((string) $m->concepto);

        return $concepto === '' ? '' : ": {$concepto}";
    }
}
