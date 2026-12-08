<?php

namespace App\Services;

use App\Enums\EstadoVenta;
use App\Enums\FormaPago;
use App\Enums\MedioPago;
use App\Enums\Rol;
use App\Exceptions\ReglaInventarioException;
use App\Models\AbonoAnulacion;
use App\Models\AbonoCliente;
use App\Models\AplicacionSaldoFavor;
use App\Models\Cliente;
use App\Models\CuentaPago;
use App\Models\ReciboAbono;
use App\Models\ReciboAnulacion;
use App\Models\User;
use App\Models\Venta;
use App\Support\RangoFechas;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/**
 * RF-15 (S-30): abonos de clientes. Un abono nunca se edita ni se borra; anularlo es un
 * movimiento nuevo con motivo, usuario y fecha (misma lógica de RF-07, regla 8). Los movimientos de
 * dinero no tocan existencias.
 * S-79: todo abono nuevo va dirigido a una venta a crédito cerrada del cliente con pendiente, por no
 * más que ese pendiente (S-32); una venta recibe varios abonos parciales hasta cancelarse. Ya no hay
 * abono general (FIFO) ni saldo a favor nuevo. Los abonos antiguos sin venta se siguen leyendo y
 * sumando (CarteraService aplica su FIFO solo para mostrar).
 * S-140 (ajusta S-79, S-104, S-105): el recibo de abono. Un pago del cliente se reparte en varias
 * aplicaciones a facturas o remisiones (una fila de `abonos_clientes` cada una, con `recibo_id`); lo que
 * sobra queda como saldo a favor (fila con `saldo_a_favor`, sin venta), que luego se aplica a una factura
 * sin mover la caja. Todo el recibo se anula completo, nunca por partes.
 */
class AbonoService
{
    public function __construct(
        private readonly CarteraService $cartera,
        private readonly CajaService $caja,
        private readonly EventosActividad $actividad,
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

            // S-140: la fila de un recibo no se anula sola; el recibo se anula completo.
            if ($abono->recibo_id !== null) {
                throw new ReglaInventarioException('Este abono es parte de un recibo: anule el recibo completo.', 422, ['campo' => 'abono_id']);
            }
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

    /**
     * S-140: registra un recibo. `$aplicaciones` = [['venta_id' => int, 'valor' => numérico], ...]. El
     * excedente (valor − aplicado) lo calcula el servidor y queda como saldo a favor; nunca lo manda el
     * cliente. La fecha es siempre hoy (S-105) y entra UNA vez a la caja por el valor total.
     *
     * @param  list<array{venta_id: int|string, valor: string|int|float}>  $aplicaciones
     */
    public function registrarRecibo(
        Cliente $cliente,
        string|int|float $valor,
        CuentaPago $cuenta,
        ?string $referencia,
        ?string $nota,
        array $aplicaciones,
        User $usuario,
    ): ReciboAbono {
        if (! $cuenta->activa) {
            throw new ReglaInventarioException('La cuenta elegida está inactiva.', 422, ['campo' => 'cuenta_pago_id']);
        }
        if (! $cliente->activo) {
            throw new ReglaInventarioException('El cliente está inactivo: actívelo para registrarle abonos.', 422);
        }
        if (! is_numeric($valor) || bccomp((string) $valor, '0', 2) <= 0) {
            throw new ReglaInventarioException('El valor recibido debe ser mayor que 0.', 422, ['campo' => 'valor']);
        }
        $valor = bcadd((string) $valor, '0', 2);
        $lineas = $this->normalizarAplicaciones($aplicaciones);
        $aplicado = array_reduce($lineas, fn (string $s, string $v) => bcadd($s, $v, 2), '0');
        if (bccomp($aplicado, $valor, 2) > 0) {
            throw new ReglaInventarioException('Lo aplicado a las facturas supera lo recibido.', 422, ['campo' => 'aplicaciones']);
        }
        $medio = MedioPago::from($cuenta->tipo->medio());
        $hoy = RangoFechas::hoy();

        return DB::transaction(function () use ($cliente, $valor, $cuenta, $referencia, $nota, $lineas, $aplicado, $medio, $hoy, $usuario) {
            // S-53: el recibo entra a la caja de hoy.
            $this->caja->exigirDiaAbierto('registrar abonos');
            $this->validarAplicaciones($cliente, $lineas);

            $recibo = ReciboAbono::create([
                'cliente_id' => $cliente->id,
                'fecha' => $hoy,
                'valor' => $valor,
                'cuenta_pago_id' => $cuenta->id,
                'referencia' => self::textoOpcional($referencia),
                'nota' => self::textoOpcional($nota),
                'usuario_id' => $usuario->id,
            ]);

            $fila = fn (?int $ventaId, string $v, bool $favor) => AbonoCliente::create([
                'cliente_id' => $cliente->id,
                'venta_id' => $ventaId,
                'recibo_id' => $recibo->id,
                'saldo_a_favor' => $favor,
                'fecha' => $hoy,
                'valor' => $v,
                'medio' => $medio,
                'cuenta_pago_id' => $cuenta->id,
                'referencia' => $recibo->referencia,
                'nota' => $recibo->nota,
                'usuario_id' => $usuario->id,
            ]);
            foreach ($lineas as $ventaId => $v) {
                $fila((int) $ventaId, $v, false);
            }
            $excedente = bcsub($valor, $aplicado, 2);
            if (bccomp($excedente, '0', 2) > 0) {
                $fila(null, $excedente, true);
            }
            $this->actividad->reciboRegistrado($recibo, count($lineas), $excedente); // S-168: el recibo es un solo evento

            return $recibo;
        });
    }

    /**
     * S-140: reparto sugerido sin escribir. «antiguas» = de la factura más antigua a la más nueva;
     * «nuevas» = al revés (por cierre y luego id). Cada factura recibe hasta su pendiente; lo que
     * sobra es saldo a favor.
     *
     * @return array{modo: string, valor: string, aplicado: string, saldo_a_favor: string, aplicaciones: list<array{venta_id: int, valor: string, pendiente: string}>}
     */
    public function propuesta(Cliente $cliente, string $modo, string|int|float $valor): array
    {
        if (! in_array($modo, ['antiguas', 'nuevas'], true)) {
            throw new ReglaInventarioException('Elija cómo distribuir el abono: «Más antiguas primero» o «Más nuevas primero».', 422, ['campo' => 'modo']);
        }
        if (! is_numeric($valor) || bccomp((string) $valor, '0', 2) <= 0) {
            throw new ReglaInventarioException('El valor recibido debe ser mayor que 0.', 422, ['campo' => 'valor']);
        }
        $valor = bcadd((string) $valor, '0', 2);
        $ventas = $this->cartera->ventasConSaldo($cliente);
        if ($modo === 'nuevas') {
            $ventas = $ventas->reverse();
        }

        $resto = $valor;
        $filas = [];
        foreach ($ventas as $v) {
            if (bccomp($resto, '0', 2) <= 0) {
                break;
            }
            $aplica = bccomp($resto, $v['pendiente'], 2) >= 0 ? $v['pendiente'] : $resto;
            $filas[] = ['venta_id' => $v['id'], 'valor' => $aplica, 'pendiente' => $v['pendiente']];
            $resto = bcsub($resto, $aplica, 2);
        }

        return [
            'modo' => $modo,
            'valor' => $valor,
            'aplicado' => bcsub($valor, $resto, 2),
            'saldo_a_favor' => $resto,
            'aplicaciones' => $filas,
        ];
    }

    /**
     * S-140: anula el recibo COMPLETO (motivo obligatorio, movimiento nuevo, nada se borra): una
     * anulación del recibo y una por cada una de sus filas, así las aplicaciones, el saldo a favor y la
     * caja se revierten por los mismos caminos que un abono anulado. No se anula si parte de su saldo a
     * favor ya se aplicó a otra factura.
     */
    public function anularRecibo(ReciboAbono $recibo, string $motivo, User $usuario): ReciboAnulacion
    {
        $motivo = trim($motivo);
        if (mb_strlen($motivo) < 3 || mb_strlen($motivo) > 500) {
            throw new ReglaInventarioException('Escriba el motivo de la anulación (entre 3 y 500 caracteres).', 422, ['errors' => ['motivo' => ['Escriba el motivo de la anulación (entre 3 y 500 caracteres).']]]);
        }

        return DB::transaction(function () use ($recibo, $motivo, $usuario) {
            $recibo = ReciboAbono::query()->lockForUpdate()->findOrFail($recibo->id);

            if (ReciboAnulacion::where('recibo_id', $recibo->id)->exists()) {
                throw new ReglaInventarioException('Este recibo ya fue anulado.', 422);
            }
            // S-104 (se conserva): el mostrador solo anula los de hoy; los anteriores, el admin.
            if (! self::puedeAnular($usuario, $recibo->fecha->toDateString(), false)) {
                throw new ReglaInventarioException('Solo el administrador puede anular recibos de días anteriores.', 403);
            }
            // S-53: la anulación resta en la caja de hoy.
            $this->caja->exigirDiaAbierto('anular abonos');

            $filas = AbonoCliente::query()->where('recibo_id', $recibo->id)->orderBy('id')->lockForUpdate()->get();
            $favorIds = $filas->where('saldo_a_favor', true)->pluck('id');
            if ($favorIds->isNotEmpty() && AplicacionSaldoFavor::whereIn('abono_id', $favorIds)->exists()) {
                throw new ReglaInventarioException('No se puede anular: parte del saldo a favor de este recibo ya se aplicó a otra factura.', 422, ['campo' => 'recibo_id']);
            }

            $anulacion = ReciboAnulacion::create(['recibo_id' => $recibo->id, 'motivo' => $motivo, 'usuario_id' => $usuario->id]);
            foreach ($filas as $fila) {
                AbonoAnulacion::create(['abono_id' => $fila->id, 'motivo' => $motivo, 'usuario_id' => $usuario->id]);
            }

            return $anulacion;
        });
    }

    /**
     * S-140: aplica saldo a favor ya recibido a facturas o remisiones. No toca la caja ni la cuenta de
     * pago (el dinero entró con su recibo). Sale de los recibos más antiguos primero.
     *
     * @param  list<array{venta_id: int|string, valor: string|int|float}>  $aplicaciones
     * @return Collection<int, AplicacionSaldoFavor>
     */
    public function aplicarSaldoAFavor(Cliente $cliente, array $aplicaciones, User $usuario): Collection
    {
        $lineas = $this->normalizarAplicaciones($aplicaciones);
        if ($lineas === []) {
            throw new ReglaInventarioException('Elija al menos una factura o remisión.', 422, ['campo' => 'aplicaciones']);
        }
        $total = array_reduce($lineas, fn (string $s, string $v) => bcadd($s, $v, 2), '0');
        $hoy = RangoFechas::hoy();

        return DB::transaction(function () use ($cliente, $lineas, $total, $hoy, $usuario) {
            // El bloqueo del cliente serializa dos aplicaciones del mismo saldo.
            Cliente::query()->lockForUpdate()->findOrFail($cliente->id);

            $filas = AbonoCliente::query()
                ->where('cliente_id', $cliente->id)->where('saldo_a_favor', true)
                ->whereDoesntHave('anulacion')
                ->orderBy('id')->lockForUpdate()->get();
            $usado = AplicacionSaldoFavor::query()->whereIn('abono_id', $filas->pluck('id'))
                ->groupBy('abono_id')->selectRaw('abono_id, SUM(valor) as v')->pluck('v', 'abono_id');
            $libres = $filas->mapWithKeys(fn (AbonoCliente $f) => [$f->id => bcsub((string) $f->valor, (string) ($usado[$f->id] ?? '0'), 2)])->all();
            $disponible = array_reduce($libres, fn (string $s, string $v) => bcadd($s, $v, 2), '0');

            if (bccomp($total, $disponible, 2) > 0) {
                $tope = number_format((float) $disponible, 0, ',', '.');
                throw new ReglaInventarioException("Lo aplicado supera el saldo a favor disponible (\${$tope}).", 422, ['campo' => 'aplicaciones', 'disponible' => $disponible]);
            }
            $this->validarAplicaciones($cliente, $lineas);

            // Reparte cada aplicación entre los recibos con saldo, del más antiguo al más nuevo.
            $creadas = collect();
            foreach ($lineas as $ventaId => $v) {
                $falta = $v;
                foreach ($libres as $abonoId => $libre) {
                    if (bccomp($falta, '0', 2) <= 0) {
                        break;
                    }
                    if (bccomp($libre, '0', 2) <= 0) {
                        continue;
                    }
                    $toma = bccomp($falta, $libre, 2) >= 0 ? $libre : $falta;
                    $creadas->push(AplicacionSaldoFavor::create([
                        'cliente_id' => $cliente->id, 'abono_id' => $abonoId, 'venta_id' => (int) $ventaId,
                        'valor' => $toma, 'fecha' => $hoy, 'usuario_id' => $usuario->id,
                    ]));
                    $libres[$abonoId] = bcsub($libre, $toma, 2);
                    $falta = bcsub($falta, $toma, 2);
                }
            }
            $this->actividad->saldoAFavorAplicado($cliente, count($lineas), $total, $usuario); // S-168

            return $creadas;
        });
    }

    /**
     * Valida y agrupa las aplicaciones: cada venta una sola vez y cada valor > 0 con hasta 2 decimales.
     *
     * @param  list<array{venta_id: int|string, valor: string|int|float}>  $aplicaciones
     * @return array<int, string> venta_id => valor
     */
    private function normalizarAplicaciones(array $aplicaciones): array
    {
        $lineas = [];
        foreach ($aplicaciones as $a) {
            $ventaId = (int) ($a['venta_id'] ?? 0);
            $v = $a['valor'] ?? null;
            if ($ventaId <= 0) {
                throw new ReglaInventarioException('Elija la factura o remisión de cada aplicación.', 422, ['campo' => 'aplicaciones']);
            }
            if (isset($lineas[$ventaId])) {
                throw new ReglaInventarioException("La venta #{$ventaId} está repetida en el reparto.", 422, ['campo' => 'aplicaciones']);
            }
            if (! is_numeric($v) || bccomp((string) $v, '0', 2) <= 0 || bccomp((string) $v, bcadd((string) $v, '0', 2), 6) !== 0) {
                throw new ReglaInventarioException("El valor aplicado a la venta #{$ventaId} debe ser mayor que 0 (hasta 2 decimales).", 422, ['campo' => 'aplicaciones']);
            }
            $lineas[$ventaId] = bcadd((string) $v, '0', 2);
        }
        ksort($lineas);

        return $lineas;
    }

    /**
     * Bloquea las ventas en orden de id y comprueba que cada una es una venta a crédito cerrada del
     * cliente y que lo aplicado no supera su pendiente. Dentro de la transacción.
     *
     * @param  array<int, string>  $lineas  venta_id => valor (ya ordenado por id)
     */
    private function validarAplicaciones(Cliente $cliente, array $lineas): void
    {
        if ($lineas === []) {
            return;
        }
        $ventas = Venta::query()->whereIn('id', array_keys($lineas))->orderBy('id')->lockForUpdate()->get()->keyBy('id');

        foreach ($lineas as $ventaId => $v) {
            $venta = $ventas->get($ventaId);
            if (! $venta || (int) $venta->cliente_id !== (int) $cliente->id) {
                throw new ReglaInventarioException("La venta #{$ventaId} no es de este cliente.", 422, ['campo' => 'aplicaciones']);
            }
            if ($venta->forma_pago !== FormaPago::Credito) {
                throw new ReglaInventarioException("La venta #{$ventaId} es de contado: no recibe abonos.", 422, ['campo' => 'aplicaciones']);
            }
            if ($venta->estado !== EstadoVenta::Cerrada) {
                throw new ReglaInventarioException("La venta #{$ventaId} está abierta: ciérrela antes de abonarle.", 422, ['campo' => 'aplicaciones']);
            }
            $pendiente = $this->cartera->pendienteDeVenta($cliente, $ventaId) ?? '0.00';
            if (bccomp($v, $pendiente, 2) > 0) {
                $tope = number_format((float) $pendiente, 0, ',', '.');
                throw new ReglaInventarioException(
                    "Lo aplicado supera lo pendiente de la venta #{$ventaId} (\${$tope}).",
                    422,
                    ['campo' => 'aplicaciones', 'venta_id' => $ventaId, 'pendiente' => $pendiente],
                );
            }
        }
    }

    private static function textoOpcional(?string $texto): ?string
    {
        $texto = trim((string) $texto);

        return $texto === '' ? null : $texto;
    }
}
