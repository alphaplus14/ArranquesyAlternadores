<?php

namespace App\Observers\Actividad;

use App\Enums\FormaAbonoEmpleado;
use App\Enums\TipoActividad;
use App\Enums\TipoMovimientoEmpleado;
use App\Models\Empleado;
use App\Models\MovimientoEmpleado;
use App\Models\MovimientoEmpleadoAnulacion;
use App\Services\RegistroActividad;
use App\Support\FrasesActividad as F;

/**
 * S-180: cuenta de empleados (RF-27): préstamo, abono y anulación. El préstamo de apertura nace con el empleado y no deja
 * evento propio (EmpleadoService::crear registra uno solo, con el saldo de apertura).
 */
class EmpleadoObserver
{
    public function __construct(private readonly RegistroActividad $registro) {}

    public function created(MovimientoEmpleado|MovimientoEmpleadoAnulacion $modelo): void
    {
        $modelo instanceof MovimientoEmpleado ? $this->movimiento($modelo) : $this->anulado($modelo);
    }

    private function movimiento(MovimientoEmpleado $m): void
    {
        if ($m->apertura) {
            return;
        }
        $nombre = $this->empleado($m->empleado_id);
        $resumen = $m->tipo === TipoMovimientoEmpleado::Prestamo
            ? "registró un préstamo a {$nombre} por ".F::pesos($m->valor)
            : "registró un abono de {$nombre} por ".F::pesos($m->valor).($m->forma === FormaAbonoEmpleado::Nomina ? ' (descontado de la nómina)' : ' (por caja)');

        $this->registro->registrar(
            TipoActividad::Empleados, 'registro', $resumen, 'empleados', $m->empleado_id,
            detalle: $m->nota ? "Nota: {$m->nota}" : null,
            usuarioId: $m->usuario_id,
        );
    }

    private function anulado(MovimientoEmpleadoAnulacion $anulacion): void
    {
        $m = MovimientoEmpleado::query()->find($anulacion->movimiento_id);
        if (! $m) {
            return;
        }
        $que = $m->apertura ? 'el saldo de apertura' : ($m->tipo === TipoMovimientoEmpleado::Prestamo ? 'el préstamo' : 'el abono');

        $this->registro->registrar(
            TipoActividad::Empleados, 'anulo',
            "anuló {$que} de {$this->empleado($m->empleado_id)} por ".F::pesos($m->valor).F::motivo($anulacion->motivo),
            'empleados', $m->empleado_id, importante: true, usuarioId: $anulacion->usuario_id,
        );
    }

    private function empleado(?int $id): string
    {
        return (string) (Empleado::query()->whereKey($id)->value('nombre') ?? 'un empleado');
    }
}
