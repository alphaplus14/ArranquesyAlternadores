<?php

namespace App\Observers\Actividad;

use App\Enums\TipoActividad;
use App\Models\AbonoAnulacion;
use App\Models\AbonoCliente;
use App\Models\Cliente;
use App\Models\CuentaPago;
use App\Models\ReciboAbono;
use App\Models\ReciboAnulacion;
use App\Services\RegistroActividad;
use App\Support\FrasesActividad as F;

/**
 * S-180: abonos de clientes (RF-15). El abono suelto (sin recibo) y su anulación; la anulación de un recibo completo
 * (S-140) es una fila de recibo_anulaciones: un evento. Las filas de un recibo (aplicaciones y saldo a favor) no dejan
 * evento propio: el recibo lo registra AbonoService con uno solo.
 */
class CarteraObserver
{
    public function __construct(private readonly RegistroActividad $registro) {}

    public function created(AbonoCliente|AbonoAnulacion|ReciboAnulacion $modelo): void
    {
        match (true) {
            $modelo instanceof AbonoCliente => $this->abono($modelo),
            $modelo instanceof AbonoAnulacion => $this->abonoAnulado($modelo),
            default => $this->reciboAnulado($modelo),
        };
    }

    private function abono(AbonoCliente $abono): void
    {
        if ($abono->recibo_id !== null) {
            return;
        }
        $cuenta = CuentaPago::query()->whereKey($abono->cuenta_pago_id)->value('nombre');

        $this->registro->registrar(
            TipoActividad::Cartera, 'registro',
            "registró un abono de {$this->cliente($abono->cliente_id)} por ".F::pesos($abono->valor)
                .($abono->venta_id ? " a la venta #{$abono->venta_id}" : '').($cuenta ? " en {$cuenta}" : ''),
            'clientes', $abono->cliente_id, usuarioId: $abono->usuario_id,
        );
    }

    private function abonoAnulado(AbonoAnulacion $anulacion): void
    {
        $abono = AbonoCliente::query()->find($anulacion->abono_id, ['id', 'cliente_id', 'recibo_id', 'valor']);
        if (! $abono || $abono->recibo_id !== null) {
            return; // Fila de un recibo: la anulación del recibo ya deja su evento.
        }

        $this->registro->registrar(
            TipoActividad::Cartera, 'anulo',
            "anuló el abono de {$this->cliente($abono->cliente_id)} por ".F::pesos($abono->valor).F::motivo($anulacion->motivo),
            'clientes', $abono->cliente_id, importante: true, usuarioId: $anulacion->usuario_id,
        );
    }

    private function reciboAnulado(ReciboAnulacion $anulacion): void
    {
        $recibo = ReciboAbono::query()->find($anulacion->recibo_id, ['id', 'cliente_id', 'valor']);
        if (! $recibo) {
            return;
        }

        $this->registro->registrar(
            TipoActividad::Cartera, 'anulo',
            "anuló el recibo #{$recibo->id} de {$this->cliente($recibo->cliente_id)} por ".F::pesos($recibo->valor).F::motivo($anulacion->motivo),
            'clientes', $recibo->cliente_id, importante: true, usuarioId: $anulacion->usuario_id,
        );
    }

    private function cliente(?int $id): string
    {
        return (string) (Cliente::query()->whereKey($id)->value('nombre') ?? 'un cliente');
    }
}
