<?php

namespace App\Services;

use App\Enums\GrupoCaja;
use App\Enums\Rol;
use App\Exceptions\ReglaInventarioException;
use App\Models\CategoriaCaja;
use App\Models\CuentaPago;
use App\Models\MovimientoCaja;
use App\Models\MovimientoCajaAnulacion;
use App\Models\User;
use App\Support\RangoFechas;
use Illuminate\Support\Facades\DB;

/**
 * RF-26 (S-51 a S-53): gastos, gastos fijos, cuotas bancarias, ingresos externos y otros ingresos del
 * mostrador. Inmutables: un error se anula con motivo (movimiento nuevo) y se registra otro.
 *
 * - S-52: vario, fijo, financiero e ingreso_externo solo en una cuenta de tipo efectivo; otro_ingreso
 *   en cualquier cuenta activa.
 * - S-157 (provisional): `ingreso_mostrador` en cualquier cuenta activa, solo con la fecha de hoy y solo desde la vigencia del
 *   cuadre por registro (CajaService::cuadrePorRegistro).
 * - S-157: desde la vigencia, el admin también captura y anula estos movimientos (cambia S-54); antes de ella sigue siendo
 *   solo del mostrador. El «papelito» (`ventas_efectivo_dia`) es un solo movimiento activo por día: cambiarlo anula el anterior.
 * - La fecha es hoy o anterior, y solo si ese día no tiene cierre vigente ni hay un cierre vigente
 *   posterior (S-53).
 */
class MovimientoCajaService
{
    /** S-157: motivo de la anulación automática del papelito anterior al registrar uno nuevo (S-168: no deja evento aparte). */
    public const MOTIVO_CAMBIO_PAPELITO = 'Corrección del total del papelito';

    public function __construct(private readonly CajaService $caja) {}

    /** @param  array{fecha?: ?string, categoria_caja_id: int, concepto?: ?string, valor: string|int|float, cuenta_pago_id: int, referencia?: ?string}  $datos */
    public function registrar(array $datos, User $usuario, bool $esTotalDiario = false): MovimientoCaja
    {
        $fecha = $datos['fecha'] ?? RangoFechas::hoy();
        $this->exigirQuienCaptura($usuario, $fecha);

        $categoria = CategoriaCaja::find($datos['categoria_caja_id']);
        if (! $categoria || ! $categoria->activa) {
            throw new ReglaInventarioException('Elija una categoría activa.', 422, ['campo' => 'categoria_caja_id']);
        }
        if ($categoria->grupo === GrupoCaja::VentasEfectivoDia && ! $esTotalDiario) {
            throw new ReglaInventarioException('El total de ventas en efectivo del día se registra en su propio campo.', 422, ['campo' => 'categoria_caja_id']);
        }

        $cuenta = CuentaPago::find($datos['cuenta_pago_id']);
        if (! $cuenta || ! $cuenta->activa) {
            throw new ReglaInventarioException('Elija una cuenta activa.', 422, ['campo' => 'cuenta_pago_id']);
        }
        if ($categoria->grupo->soloEfectivo() && ! $cuenta->esEfectivo()) {
            throw new ReglaInventarioException(
                "Un {$this->texto($categoria)} solo se registra en efectivo: los pagos por banco no pasan por la caja del mostrador.",
                422,
                ['campo' => 'cuenta_pago_id'],
            );
        }

        if (! is_numeric($datos['valor']) || bccomp((string) $datos['valor'], '0', 2) <= 0) {
            throw new ReglaInventarioException('El valor debe ser mayor que 0.', 422, ['campo' => 'valor']);
        }

        if (in_array($categoria->grupo, [GrupoCaja::IngresoMostrador, GrupoCaja::VentasEfectivoDia], true)) {
            if ($fecha !== RangoFechas::hoy()) {
                throw new ReglaInventarioException('Este registro se hace siempre con la fecha de hoy.', 422, ['campo' => 'fecha']);
            }
            // S-157: el ingreso de mostrador NO admite efectivo: el efectivo se cuenta al cerrar el día. (El papelito va en Efectivo por
            // su propio método.) Los ingresos antiguos en efectivo se conservan tal cual.
            if ($categoria->grupo === GrupoCaja::IngresoMostrador && $cuenta->esEfectivo()) {
                throw new ReglaInventarioException('El efectivo no se registra aquí: se cuenta al cerrar el día.', 422, ['campo' => 'cuenta_pago_id']);
            }
            if (! $this->caja->cuadrePorRegistro($fecha)) {
                $desde = $this->caja->cuadrePorRegistroDesde();
                throw new ReglaInventarioException(
                    $desde === null
                        ? 'Este registro solo se hace con el cuadre por registro, que todavía no está activado. Pídale al administrador que lo active en Configuración.'
                        : "Este registro solo se hace desde el {$desde}, cuando empieza el cuadre por registro.",
                    422,
                    ['campo' => 'categoria_caja_id'],
                );
            }
        }

        return DB::transaction(function () use ($datos, $fecha, $categoria, $cuenta, $usuario, $esTotalDiario) {
            $this->caja->bloquearCaja();
            $this->exigirFechaEditable($fecha, 'registrar movimientos');

            return MovimientoCaja::create([
                'fecha' => $fecha,
                'categoria_caja_id' => $categoria->id,
                'grupo' => $categoria->grupo,
                // S-158: sin concepto (solo posible en un gasto fijo) se guarda el nombre de la categoría: ninguna fila queda sin texto.
                'concepto' => self::textoOpcional($datos['concepto'] ?? null) ?? $categoria->nombre,
                'valor' => $datos['valor'],
                'cuenta_pago_id' => $cuenta->id,
                'referencia' => self::textoOpcional($datos['referencia'] ?? null),
                'es_total_diario' => $esTotalDiario,
                'usuario_id' => $usuario->id,
            ]);
        });
    }

    /**
     * S-157: «Ventas en efectivo del día (papelito)». UN solo movimiento activo por día, siempre en Efectivo y con fecha de hoy. Si
     * ya hay uno con otro valor, se anula solo (motivo automático) y se crea el nuevo; con el mismo valor no hace nada. Nunca se borra.
     *
     * @param  array{valor: string|int|float}  $datos
     */
    public function registrarTotalDiario(array $datos, User $usuario): MovimientoCaja
    {
        $fecha = RangoFechas::hoy();
        $this->exigirQuienCaptura($usuario, $fecha);
        $categoria = CategoriaCaja::query()->where('grupo', GrupoCaja::VentasEfectivoDia->value)->where('activa', true)->orderBy('id')->first();
        $efectivo = CuentaPago::query()->where('tipo', 'efectivo')->where('activa', true)->orderBy('id')->first();
        if (! $categoria || ! $efectivo) {
            throw new ReglaInventarioException('Falta la categoría «Ventas en efectivo del día» o la cuenta Efectivo: pídale al administrador que las active.', 422, ['campo' => 'categoria_caja_id']);
        }
        if (! is_numeric($datos['valor']) || bccomp((string) $datos['valor'], '0', 2) <= 0) {
            throw new ReglaInventarioException('El valor debe ser mayor que 0.', 422, ['campo' => 'valor']);
        }

        return DB::transaction(function () use ($datos, $fecha, $categoria, $efectivo, $usuario) {
            $this->caja->bloquearCaja();
            $this->exigirFechaEditable($fecha, 'registrar movimientos');
            if (! $this->caja->cuadrePorRegistro($fecha)) {
                throw new ReglaInventarioException('Este registro solo existe con el cuadre por registro.', 422, ['campo' => 'categoria_caja_id']);
            }

            $vigente = MovimientoCaja::query()->where('fecha', $fecha)->where('es_total_diario', true)
                ->whereDoesntHave('anulacion')->lockForUpdate()->first();
            if ($vigente && bccomp((string) $vigente->valor, self::dinero($datos['valor']), 2) === 0) {
                return $vigente;
            }
            if ($vigente) {
                MovimientoCajaAnulacion::create(['movimiento_id' => $vigente->id, 'motivo' => self::MOTIVO_CAMBIO_PAPELITO, 'usuario_id' => $usuario->id]);
            }

            return MovimientoCaja::create([
                'fecha' => $fecha,
                'categoria_caja_id' => $categoria->id,
                'grupo' => GrupoCaja::VentasEfectivoDia,
                'concepto' => $categoria->nombre,
                'valor' => $datos['valor'],
                'cuenta_pago_id' => $efectivo->id,
                'es_total_diario' => true,
                'usuario_id' => $usuario->id,
            ]);
        });
    }

    /** S-157 (cambia S-54): el admin captura y anula solo en los días del cuadre por registro; el mostrador, siempre. */
    private function exigirQuienCaptura(User $usuario, string $fecha): void
    {
        if ($usuario->rol === Rol::Admin && ! $this->caja->cuadrePorRegistro($fecha)) {
            abort(403, 'El administrador captura movimientos de caja solo desde la vigencia del cuadre por registro.');
        }
    }

    private static function dinero(string|int|float $v): string
    {
        return CajaService::dinero($v);
    }

    /**
     * S-157: «Ingreso rápido» del mostrador: valor, cuenta (cualquier activa) y nota opcional; fecha de hoy. Usa la categoría
     * activa del grupo `ingreso_mostrador` y deja la nota como concepto (o el nombre de la categoría si no hay).
     *
     * @param  array{valor: string|int|float, cuenta_pago_id: int, nota?: ?string}  $datos
     */
    public function registrarIngresoMostrador(array $datos, User $usuario): MovimientoCaja
    {
        $categoria = CategoriaCaja::query()->where('grupo', GrupoCaja::IngresoMostrador->value)->where('activa', true)->orderBy('id')->first();
        if (! $categoria) {
            throw new ReglaInventarioException('No hay una categoría activa de «Ingreso de mostrador»: pídale al administrador que la active.', 422, ['campo' => 'categoria_caja_id']);
        }
        $nota = self::textoOpcional($datos['nota'] ?? null);

        return $this->registrar([
            'categoria_caja_id' => $categoria->id,
            'concepto' => $nota ?? $categoria->nombre,
            'valor' => $datos['valor'],
            'cuenta_pago_id' => $datos['cuenta_pago_id'],
        ], $usuario);
    }

    /**
     * S-157: cuentas que NO son efectivo, de la más a la menos usada en ingresos de mostrador (últimos 30 días, sin anulados). Sin datos o
     * con empate, el orden fijo Bancolombia, Caja Social, Datáfono, Llave Evelin y luego las demás. Una consulta agrupada; sin migración.
     *
     * @return list<int>
     */
    public function cuentasMasUsadas(): array
    {
        $desde = now(config('app.zona_local', 'America/Bogota'))->subDays(30)->toDateString();
        $usos = DB::table('movimientos_caja as m')
            ->leftJoin('movimiento_caja_anulaciones as x', 'x.movimiento_id', '=', 'm.id')
            ->where('m.grupo', GrupoCaja::IngresoMostrador->value)->where('m.fecha', '>=', $desde)->whereNull('x.id')
            ->groupBy('m.cuenta_pago_id')->selectRaw('m.cuenta_pago_id as cuenta, COUNT(*) as n')->pluck('n', 'cuenta');
        $fijo = ['bancolombia', 'caja social', 'datáfono', 'llave evelin'];
        $pos = fn ($c) => ($i = array_search(mb_strtolower($c->nombre), $fijo, true)) === false ? 99 : $i;
        $cuentas = CuentaPago::query()->where('activa', true)->where('tipo', '!=', 'efectivo')->orderBy('id')->get();

        return $cuentas->sort(fn ($a, $b) => [($usos[$b->id] ?? 0), $pos($a), $a->id] <=> [($usos[$a->id] ?? 0), $pos($b), $b->id])
            ->pluck('id')->map(fn ($id) => (int) $id)->values()->all();
    }

    /** S-53: solo mientras el día del movimiento no esté cerrado; una sola vez. */
    public function anular(MovimientoCaja $movimiento, string $motivo, User $usuario): MovimientoCajaAnulacion
    {
        return DB::transaction(function () use ($movimiento, $motivo, $usuario) {
            $this->caja->bloquearCaja();
            $movimiento = MovimientoCaja::query()->lockForUpdate()->findOrFail($movimiento->id);
            $this->exigirQuienCaptura($usuario, $movimiento->fecha->toDateString());

            if (MovimientoCajaAnulacion::where('movimiento_id', $movimiento->id)->exists()) {
                throw new ReglaInventarioException('Este movimiento ya fue anulado.', 422);
            }
            $this->exigirFechaEditable($movimiento->fecha->toDateString(), 'anular sus movimientos');

            return MovimientoCajaAnulacion::create([
                'movimiento_id' => $movimiento->id,
                'motivo' => trim($motivo),
                'usuario_id' => $usuario->id,
            ]);
        });
    }

    /** Hoy o antes, sin cierre vigente ese día ni después. */
    public function exigirFechaEditable(string $fecha, string $accion): void
    {
        if ($fecha > RangoFechas::hoy()) {
            throw new ReglaInventarioException('La fecha no puede ser futura.', 422, ['campo' => 'fecha']);
        }

        if ($this->caja->cierreVigente($fecha)) {
            throw new ReglaInventarioException("El día {$fecha} ya tiene cierre de caja: no se puede {$accion}. Pídale al administrador que lo reabra.", 422, ['campo' => 'fecha']);
        }

        $posterior = $this->caja->ultimoCierreVigente();
        if ($posterior && $posterior->fecha->toDateString() > $fecha) {
            throw new ReglaInventarioException(
                "Ya se cerró la caja del {$posterior->fecha->toDateString()}, posterior al {$fecha}: no se puede {$accion} en un día anterior a un cierre.",
                422,
                ['campo' => 'fecha'],
            );
        }
    }

    private function texto(CategoriaCaja $categoria): string
    {
        return mb_strtolower($categoria->grupo->nombre());
    }

    private static function textoOpcional(?string $texto): ?string
    {
        $texto = trim((string) $texto);

        return $texto === '' ? null : $texto;
    }
}
