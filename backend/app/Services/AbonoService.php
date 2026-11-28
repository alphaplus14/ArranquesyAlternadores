<?php

namespace App\Services;

use App\Enums\EstadoVenta;
use App\Enums\FormaPago;
use App\Enums\MedioPago;
use App\Enums\Rol;
use App\Exceptions\ReglaInventarioException;
use App\Models\AbonoAnulacion;
use App\Models\AbonoCliente;
use App\Models\Cliente;
use App\Models\CuentaPago;
use App\Models\User;
use App\Models\Venta;
use App\Support\RangoFechas;
use Illuminate\Support\Facades\DB;

/**
 * RF-15 (S-30): abonos de clientes. Un abono nunca se edita ni se borra; anularlo es un
 * movimiento nuevo con motivo, usuario y fecha (misma lógica de RF-07, regla 8). Los movimientos de
 * dinero no tocan existencias.
 * S-79: todo abono nuevo va dirigido a una venta a crédito cerrada del cliente con pendiente, por no
 * más que ese pendiente (S-32); una venta recibe varios abonos parciales hasta cancelarse. Ya no hay
 * abono general (FIFO) ni saldo a favor nuevo. Los abonos antiguos sin venta se siguen leyendo y
 * sumando (CarteraService aplica su FIFO solo para mostrar).
 */
class AbonoService
{
    public function __construct(
        private readonly CarteraService $cartera,
        private readonly CajaService $caja,
    ) {}

    public function registrar(
        Cliente $cliente,
        string $fecha,
        string|int|float $valor,
        CuentaPago $cuenta,
        ?string $referencia,
        ?string $nota,
        User $usuario,
        ?int $ventaId,
    ): AbonoCliente {
        if (! $cuenta->activa) {
            throw new ReglaInventarioException('La cuenta elegida está inactiva.', 422, ['campo' => 'cuenta_pago_id']);
        }
        // RF-24 (S-48): el medio se deriva del tipo de la cuenta; el usuario ya no lo elige.
        $medio = MedioPago::from($cuenta->tipo->medio());

        if (! $cliente->activo) {
            throw new ReglaInventarioException('El cliente está inactivo: actívelo para registrarle abonos.', 422);
        }

        if (! is_numeric($valor) || bccomp((string) $valor, '0', 2) <= 0) {
            throw new ReglaInventarioException('El valor del abono debe ser mayor que 0.', 422);
        }

        if ($fecha > RangoFechas::hoy()) {
            throw new ReglaInventarioException('La fecha del abono no puede ser futura.', 422);
        }

        if ($ventaId === null) {
            throw new ReglaInventarioException('Elija la factura o remisión a la que se aplica el abono.', 422, ['campo' => 'venta_id']);
        }

        // El bloqueo de la venta serializa dos abonos a la misma venta: el pendiente se recalcula
        // dentro de la transacción y entre los dos no lo superan.
        return DB::transaction(function () use ($cliente, $ventaId, $fecha, $valor, $medio, $cuenta, $referencia, $nota, $usuario) {
            $venta = Venta::query()->lockForUpdate()->find($ventaId);

            if (! $venta || (int) $venta->cliente_id !== (int) $cliente->id) {
                throw new ReglaInventarioException("La venta #{$ventaId} no es de este cliente.", 422, ['campo' => 'venta_id']);
            }
            if ($venta->forma_pago !== FormaPago::Credito) {
                throw new ReglaInventarioException("La venta #{$ventaId} es de contado: no recibe abonos.", 422, ['campo' => 'venta_id']);
            }
            if ($venta->estado !== EstadoVenta::Cerrada) {
                throw new ReglaInventarioException("La venta #{$ventaId} está abierta: ciérrela antes de abonarle.", 422, ['campo' => 'venta_id']);
            }
            if ($fecha < $venta->cerrada_at->copy()->setTimezone(config('app.zona_local', 'America/Bogota'))->toDateString()) {
                throw new ReglaInventarioException("La fecha del abono no puede ser anterior al cierre de la venta #{$ventaId}.", 422, ['campo' => 'fecha']);
            }

            $pendiente = $this->cartera->pendienteDeVenta($cliente, $venta->id) ?? '0.00';
            if (bccomp($pendiente, '0', 2) <= 0) {
                throw new ReglaInventarioException("La venta #{$ventaId} no tiene saldo pendiente.", 422, ['campo' => 'venta_id']);
            }
            if (bccomp((string) $valor, $pendiente, 2) > 0) {
                $tope = number_format((float) $pendiente, 0, ',', '.');
                throw new ReglaInventarioException(
                    "El abono supera lo pendiente de la venta #{$ventaId} (\${$tope}). Registre hasta \${$tope}.",
                    422,
                    ['campo' => 'valor', 'pendiente' => $pendiente],
                );
            }

            return $this->crear($cliente, $venta->id, $fecha, $valor, $medio, $cuenta, $referencia, $nota, $usuario);
        });
    }

    private function crear(
        Cliente $cliente,
        int $ventaId,
        string $fecha,
        string|int|float $valor,
        MedioPago $medio,
        CuentaPago $cuenta,
        ?string $referencia,
        ?string $nota,
        User $usuario,
    ): AbonoCliente {
        // S-53: el abono entra a la caja de hoy (día de registro).
        $this->caja->exigirDiaAbierto('registrar abonos');

        return AbonoCliente::create([
            'cliente_id' => $cliente->id,
            'venta_id' => $ventaId,
            'fecha' => $fecha,
            'valor' => $valor,
            'medio' => $medio,
            'cuenta_pago_id' => $cuenta->id,
            'referencia' => self::textoOpcional($referencia),
            'nota' => self::textoOpcional($nota),
            'usuario_id' => $usuario->id,
        ]);
    }

    /** Solo admin (ruta). No se anula dos veces: 422 (y UNIQUE(abono_id) como última barrera). */
    /**
     * S-104 (ajusta S-30): quién puede anular un abono vigente. El admin, cualquiera; el mostrador,
     * solo los de hoy. La caja abierta se exige aparte (S-53). Único lugar de la regla: la usan
     * anular(), AbonoResource (`puede_anular`) y el estado de cuenta.
     */
    public static function puedeAnular(?User $usuario, string $fechaAbono, bool $anulado): bool
    {
        if ($anulado || $usuario === null) {
            return false;
        }

        return $usuario->rol === Rol::Admin || ($usuario->rol === Rol::Mostrador && $fechaAbono === RangoFechas::hoy());
    }

    public function anular(AbonoCliente $abono, string $motivo, User $usuario): AbonoAnulacion
    {
        $motivo = trim($motivo);
        if (mb_strlen($motivo) < 3 || mb_strlen($motivo) > 500) {
            throw new ReglaInventarioException('Escriba el motivo de la anulación (entre 3 y 500 caracteres).', 422, ['errors' => ['motivo' => ['Escriba el motivo de la anulación (entre 3 y 500 caracteres).']]]);
        }

        return DB::transaction(function () use ($abono, $motivo, $usuario) {
            $abono = AbonoCliente::query()->lockForUpdate()->findOrFail($abono->id);

            if (AbonoAnulacion::where('abono_id', $abono->id)->exists()) {
                throw new ReglaInventarioException('Este abono ya fue anulado.', 422);
            }
            // S-104: el mostrador solo anula los abonos de hoy (no se salta desde la API).
            if (! self::puedeAnular($usuario, $abono->fecha->toDateString(), false)) {
                throw new ReglaInventarioException('Solo el administrador puede anular abonos de días anteriores.', 403);
            }
            // S-53: la anulación resta en la caja de hoy.
            $this->caja->exigirDiaAbierto('anular abonos');

            return AbonoAnulacion::create([
                'abono_id' => $abono->id,
                'motivo' => $motivo,
                'usuario_id' => $usuario->id,
            ]);
        });
    }

    private static function textoOpcional(?string $texto): ?string
    {
        $texto = trim((string) $texto);

        return $texto === '' ? null : $texto;
    }
}
