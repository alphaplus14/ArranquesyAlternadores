<?php

namespace App\Services;

use App\Enums\EstadoVenta;
use App\Enums\GrupoCaja;
use App\Enums\Rol;
use App\Enums\TipoCuentaPago;
use App\Exceptions\ReglaInventarioException;
use App\Models\CierreCaja;
use App\Models\Configuracion;
use App\Models\CuentaPago;
use App\Models\Venta;
use App\Support\RangoFechas;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/**
 * RF-25 (S-49 a S-51, S-53): cálculo de la caja diaria y del cuadre mensual, configuración (meta),
 * apertura (la base, S-143) y la regla "día cerrado". Las escrituras de movimientos y cierres
 * están en MovimientoCajaService y CierreCajaService.
 *
 * Días en hora de Bogotá (RangoFechas). Cada origen es UNA consulta agrupada por día y cuenta, para
 * cualquier rango (un día o un mes): ventas pagadas, ventas al cierre (crédito y contado sin detalle),
 * devoluciones, recaudo de cartera, pagos a proveedores, movimientos de caja y préstamos y abonos de
 * empleados (RF-27).
 *
 * Fórmulas (S-49, S-51):
 * - total_ingreso_dia = ventas de contado + ventas a crédito + otros ingresos − devoluciones de contado
 *   (S-149). El recaudo de cartera y los ingresos externos no cuentan para la meta.
 * - efectivo_neto_dia = ventas en efectivo + recaudo en efectivo + otros ingresos en efectivo +
 *   ingresos externos + abonos de empleados en efectivo − devoluciones de contado − pagos a
 *   proveedores en efectivo − egresos − préstamos a empleados (RF-27, S-55: ni la apertura ni el
 *   abono por nómina cuentan; no son venta ni cuentan para la meta).
 * - efectivo_esperado = apertura del día + efectivo_neto_dia. S-143: la apertura es SIEMPRE la base fija
 *   (Configuración, hoy $ 135.000), sin arrastre del cierre anterior; lo que llega durante el día desde la
 *   Caja General es ingreso externo (RF-26), así no se cuenta dos veces. No hay saldo encadenado entre días.
 * - diferencia (arqueo) = efectivo_contado (todo el cajón) − efectivo_esperado; faltante_meta = meta − total.
 */
class CajaService
{
    private const SIN_CUENTA = 'sin_cuenta';

    /* ───────────────────────── Configuración ───────────────────────── */

    public function metaVentaDiaria(): string
    {
        $valor = Configuracion::where('clave', Configuracion::META_VENTA_DIARIA)->value('valor');

        return self::dinero($valor ?? config('caja.meta_venta_diaria'));
    }

    /** Solo admin (ruta). Auditable (RF-11) guarda el valor anterior. */
    public function fijarMetaVentaDiaria(int $valor): string
    {
        Configuracion::firstOrCreate(
            ['clave' => Configuracion::META_VENTA_DIARIA],
            ['valor' => (string) config('caja.meta_venta_diaria')],
        )->update(['valor' => (string) $valor]);

        return self::dinero($valor);
    }

    /** S-98: base fija de caja vigente (la de Configuración o la de config/caja.php). */
    public function baseCaja(): string
    {
        $valor = Configuracion::where('clave', Configuracion::BASE_CAJA)->value('valor');

        return self::dinero($valor ?? config('caja.base'));
    }

    /** S-98: solo admin (ruta). Auditable (RF-11) guarda el valor anterior. No reescribe cierres. */
    public function fijarBaseCaja(int $valor): string
    {
        Configuracion::firstOrCreate(
            ['clave' => Configuracion::BASE_CAJA],
            ['valor' => (string) config('caja.base')],
        )->update(['valor' => (string) $valor]);

        return self::dinero($valor);
    }

    /* ───────── Vigencia del cuadre por registro (S-157, provisional) ───────── */

    /** Fecha desde la cual rige el cuadre por registro (null = desactivado). */
    public function cuadrePorRegistroDesde(): ?string
    {
        $valor = Configuracion::where('clave', Configuracion::CUADRE_POR_REGISTRO_DESDE)->value('valor');

        return $valor === null || $valor === '' ? null : Carbon::parse($valor)->toDateString();
    }

    /** ¿Ese día (hoy por defecto, día de Bogotá) se cuadra por registro? Día >= vigencia. */
    public function cuadrePorRegistro(?string $fecha = null): bool
    {
        $desde = $this->cuadrePorRegistroDesde();

        return $desde !== null && ($fecha ?? RangoFechas::hoy()) >= $desde;
    }

    /** RF-24 a RF-26 (S-164): fecha desde la cual la meta es «ventas reales» sin recaudos (config o, sin fila, el valor por defecto). */
    public function metaSinRecaudosDesde(): string
    {
        $valor = Configuracion::where('clave', Configuracion::META_SIN_RECAUDOS_DESDE)->value('valor');

        return Carbon::parse($valor ?: config('caja.meta_sin_recaudos_desde', '2026-12-05'))->toDateString();
    }

    /** ¿Ese día usa la meta sin recaudos? Solo si es día por registro y no es anterior a la vigencia (S-164). */
    public function metaSinRecaudos(string $fecha): bool
    {
        return $this->cuadrePorRegistro($fecha) && $fecha >= $this->metaSinRecaudosDesde();
    }

    /**
     * Solo admin (ruta). Auditable (RF-11): queda el valor anterior. La fecha no puede ser pasada, y una vigencia que ya
     * rige (<= hoy) no se cambia ni se quita: movería días ya calculados y cerrados. Una futura sí se puede mover o quitar.
     */
    public function fijarCuadrePorRegistroDesde(?string $fecha): ?string
    {
        $hoy = RangoFechas::hoy();
        $actual = $this->cuadrePorRegistroDesde();

        if ($actual === $fecha) {
            return $actual;
        }
        if ($actual !== null && $actual <= $hoy) {
            throw new ReglaInventarioException(
                "El cuadre por registro rige desde el {$actual} y ya no se puede cambiar ni desactivar: movería días ya calculados y cerrados.",
                422,
                ['campo' => 'desde'],
            );
        }
        if ($fecha !== null && $fecha < $hoy) {
            throw new ReglaInventarioException('La vigencia no puede ser anterior a hoy: los días pasados se calculan como siempre.', 422, ['campo' => 'desde']);
        }

        Configuracion::firstOrCreate(['clave' => Configuracion::CUADRE_POR_REGISTRO_DESDE], ['valor' => null])->update(['valor' => $fecha]);

        return $fecha;
    }

    /**
     * S-143 (ajusta S-98): el movimiento que se acaba de registrar deja el efectivo esperado del día por
     * debajo de 0 (ya incluye la base, así que no alcanzaría ni con ella). Solo informa; no bloquea.
     */
    public function usaBase(string $fecha): bool
    {
        // RF-25: con el cuadre por registro el sistema no sabe cuánto efectivo hay en el cajón (las ventas en efectivo no se
        // registran y se cuenta al cerrar): no hay «efectivo esperado» que avisar. El aviso es solo del modo anterior.
        if ($this->cuadrePorRegistro($fecha)) {
            return false;
        }

        $esperado = $this->resumenDia($fecha)['efectivo_esperado'];

        return $esperado !== null && bccomp($esperado, '0', 2) < 0;
    }

    /* ──────────────── Apertura fija = la base (S-143; reemplaza el arrastre de S-84 y S-98) ──────────────── */

    /**
     * S-143: la apertura de un día es SIEMPRE la base de caja (Configuración, hoy $ 135.000); ya no
     * depende de ningún cierre anterior ni de un cambio manual. Un día con cierre vigente conserva la
     * apertura que se guardó al cerrarlo (no se reescribe la historia; null en los cierres anteriores a
     * la apertura diaria). Las filas viejas de `aperturas_caja` quedan como histórico y no se leen.
     *
     * @return array{valor: string, origen: string}|null `origen`: `base` (día sin cerrar) | `cierre` (lo guardado)
     */
    public function aperturaDelDia(string $fecha): ?array
    {
        $cierre = $this->cierreVigente($fecha);
        if ($cierre === null) {
            return ['valor' => $this->baseCaja(), 'origen' => 'base'];
        }

        return $cierre->apertura === null ? null : ['valor' => self::dinero($cierre->apertura), 'origen' => 'cierre'];
    }

    /* ───────────────────── Días pendientes de cierre (S-122) ───────────────────── */

    /**
     * S-122: días ANTERIORES a hoy (día de Bogotá) con al menos un movimiento de caja y sin cierre vigente. Solo
     * informa: ninguna operación se rechaza por tenerlos. Cuenta lo que mueve la caja (ventas de contado
     * y sus devoluciones, abonos, pagos a proveedores, recaudos de documentos, movimientos de caja,
     * préstamos y abonos de empleados; S-143: la apertura ya no es un movimiento, es siempre la base) y,
     * por cada día, cuántos son. Un
     * día sin ninguno no cuenta (un domingo cerrado, por ejemplo); un cierre reabierto y sin volver a
     * cerrar sí cuenta, salvo un domingo sin movimientos. Un día cerrado en su momento no vuelve a salir.
     *
     * Ventana: desde el primer cierre que existe (antes de él la caja no se llevaba aquí) y como máximo
     * `caja.dias_alerta` días hacia atrás. Una consulta agrupada por origen sobre rangos de fecha
     * indexados; sin el cálculo completo de `agregados`. Sin ningún cierre aún, no hay días pendientes.
     * `requiere_reabrir`: ya hay un cierre vigente posterior, así que el administrador debe reabrir antes
     * (S-53: no se cierra un día anterior a un cierre).
     *
     * @return list<array{fecha: string, movimientos: int, requiere_reabrir: bool}>
     */
    public function diasPendientes(): array
    {
        $primero = DB::table('cierres_caja')->min('fecha');
        if ($primero === null) {
            return [];
        }
        $hoy = RangoFechas::hoy();
        $tope = Carbon::parse($hoy)->subDays((int) config('caja.dias_alerta', 62))->toDateString();
        $desde = max($tope, Carbon::parse($primero)->toDateString());
        $hasta = Carbon::parse($hoy)->subDay()->toDateString();
        if ($desde > $hasta) {
            return [];
        }
        $ini = RangoFechas::inicio($desde);
        $fin = RangoFechas::finExclusivo($hasta);

        /** @var array<string, int> $conteo día => movimientos */
        $conteo = [];
        $sumar = function ($filas) use (&$conteo) {
            foreach ($filas as $f) {
                $conteo[(string) $f->dia] = ($conteo[(string) $f->dia] ?? 0) + (int) $f->n;
            }
        };
        $porRegistro = fn (string $tabla) => DB::table($tabla.' as m')
            ->where('m.created_at', '>=', $ini)->where('m.created_at', '<', $fin)
            ->selectRaw($this->dia('m.created_at').' as dia, COUNT(*) as n')->groupBy('dia')->get();

        // Ventas de contado cerradas y devoluciones de esas ventas ya cerradas.
        $sumar(DB::table('ventas as v')->where('v.estado', 'cerrada')->where('v.forma_pago', 'contado')
            ->where('v.cerrada_at', '>=', $ini)->where('v.cerrada_at', '<', $fin)
            ->selectRaw($this->dia('v.cerrada_at').' as dia, COUNT(*) as n')->groupBy('dia')->get());
        $sumar(DB::table('reversos as r')->join('ventas as v', 'v.id', '=', 'r.venta_id')
            ->where('r.created_at', '>=', $ini)->where('r.created_at', '<', $fin)
            ->where('v.forma_pago', 'contado')->where('v.estado', 'cerrada')->whereColumn('r.created_at', '>=', 'v.cerrada_at')
            ->where('r.es_correccion_captura', false) // S-152
            ->selectRaw($this->dia('r.created_at').' as dia, COUNT(*) as n')->groupBy('dia')->get());
        // Abonos y pagos a proveedores, con sus anulaciones (el día en que se anulan).
        foreach (['abonos_clientes', 'abono_anulaciones', 'pagos_proveedores', 'pago_anulaciones'] as $tabla) {
            $sumar($porRegistro($tabla));
        }
        // Recaudos de documentos y movimientos de caja no anulados, por su fecha.
        $sumar(DB::table('recaudos_documento as m')->leftJoin('recaudo_documento_anulaciones as x', 'x.recaudo_id', '=', 'm.id')
            ->whereBetween('m.fecha', [$desde, $hasta])->whereNull('x.id')
            ->selectRaw('m.fecha as dia, COUNT(*) as n')->groupBy('m.fecha')->get());
        $sumar(DB::table('movimientos_caja as m')->leftJoin('movimiento_caja_anulaciones as x', 'x.movimiento_id', '=', 'm.id')
            ->whereBetween('m.fecha', [$desde, $hasta])->whereNull('x.id')
            ->selectRaw('m.fecha as dia, COUNT(*) as n')->groupBy('m.fecha')->get());
        // Empleados (RF-27): préstamos y abonos (sin la apertura de la cuenta) y sus anulaciones.
        $sumar(DB::table('movimientos_empleado as m')->whereBetween('m.fecha', [$desde, $hasta])->where('m.apertura', false)
            ->selectRaw('m.fecha as dia, COUNT(*) as n')->groupBy('m.fecha')->get());
        $sumar(DB::table('movimiento_empleado_anulaciones as x')->join('movimientos_empleado as m', 'm.id', '=', 'x.movimiento_id')
            ->where('x.created_at', '>=', $ini)->where('x.created_at', '<', $fin)->where('m.apertura', false)
            ->selectRaw($this->dia('x.created_at').' as dia, COUNT(*) as n')->groupBy('dia')->get());

        // Días con un cierre vigente (sin reapertura) y días cuyo cierre se reabrió y no se volvió a cerrar.
        $cerrados = DB::table('cierres_caja as c')->whereBetween('c.fecha', [$desde, $hasta])
            ->whereNotExists(fn ($s) => $s->from('cierre_reaperturas as r')->whereColumn('r.cierre_id', 'c.id')->selectRaw('1'))
            ->pluck('c.fecha')->map(fn ($f) => Carbon::parse($f)->toDateString())->flip();
        $reabiertos = DB::table('cierres_caja as c')->join('cierre_reaperturas as r', 'r.cierre_id', '=', 'c.id')
            ->whereBetween('c.fecha', [$desde, $hasta])->distinct()->pluck('c.fecha')
            ->map(fn ($f) => Carbon::parse($f)->toDateString());

        $ultimo = $this->ultimoCierreVigente()?->fecha->toDateString();
        $dias = collect(array_keys($conteo))->merge($reabiertos)->unique()->sort()->values();
        $pendientes = [];
        foreach ($dias as $dia) {
            $movimientos = $conteo[$dia] ?? 0;
            if ($cerrados->has($dia) || ($movimientos === 0 && Carbon::parse($dia)->isSunday())) {
                continue;
            }
            $pendientes[] = ['fecha' => $dia, 'movimientos' => $movimientos, 'requiere_reabrir' => $ultimo !== null && $dia < $ultimo];
        }

        return $pendientes;
    }

    /* ───────────────────────── Día cerrado (S-53) ───────────────────────── */

    public function cierreVigente(string $fecha): ?CierreCaja
    {
        return CierreCaja::vigentes()->where('fecha', $fecha)->with('usuario:id,name')->orderByDesc('id')->first();
    }

    public function ultimoCierreVigente(?string $antesDe = null): ?CierreCaja
    {
        return CierreCaja::vigentes()
            ->when($antesDe, fn ($q) => $q->where('fecha', '<', $antesDe))
            ->orderByDesc('fecha')->orderByDesc('id')
            ->first();
    }

    /**
     * S-53: lo que mueve dinero HOY (cerrar una venta, una devolución de contado, un abono, un pago o
     * su anulación) no entra si la caja de hoy ya está cerrada: cambiaría un día ya cuadrado. Se llama
     * dentro de la transacción del caso de uso; el bloqueo compartido espera a un cierre en curso.
     */
    public function exigirDiaAbierto(string $accion): void
    {
        DB::table('secuencias')->where('nombre', 'caja')->sharedLock()->first();
        $hoy = RangoFechas::hoy();

        if (CierreCaja::vigentes()->where('fecha', $hoy)->exists()) {
            throw new ReglaInventarioException(
                "La caja de hoy ({$hoy}) ya está cerrada: no se puede {$accion}. Pídale al administrador que la reabra.",
                422,
                ['caja_cerrada' => $hoy],
            );
        }
    }

    /** Bloqueo exclusivo de la caja: cierres, reaperturas, movimientos y aperturas se serializan. */
    public function bloquearCaja(): void
    {
        DB::table('secuencias')->insertOrIgnore(['nombre' => 'caja', 'valor' => 0]);
        DB::table('secuencias')->where('nombre', 'caja')->lockForUpdate()->first();
    }

    /* ───────────────────────── Resumen del día (RF-25) ───────────────────────── */

    /**
     * Resumen calculado en vivo de un día: por cuenta, totales, efectivo neto, apertura (S-143: la base;
     * la guardada si el día está cerrado), efectivo esperado (null solo en un cierre anterior a la apertura
     * diaria, que no la guardó) y meta.
     *
     * @return array<string, mixed>
     */
    public function resumenDia(string $fecha, ?Rol $para = null): array
    {
        // S-88: los saldos de billeteras solo se calculan para quien los ve (admin y contable). Sin rol (usaBase,
        // cierre del día) y para el mostrador no se calculan: ahorra la consulta del saldo anterior en cada
        // movimiento y dentro del cierre, que corre con la fila secuencias.caja bloqueada.
        $conSaldos = $para !== null && $para !== Rol::Mostrador;
        $resumen = $this->calcularResumenDia($fecha, $conSaldos);

        // S-88: el mostrador no recibe dueños ni saldos de billeteras.
        return $para === Rol::Mostrador ? $this->sinDuenosNiSaldos($resumen) : $resumen;
    }

    /** @return array<string, mixed> */
    private function calcularResumenDia(string $fecha, bool $conSaldos = true): array
    {
        $cuentas = $this->cuentas();
        $agregados = $this->agregados($fecha, $fecha, $cuentas);
        $apertura = $this->aperturaDelDia($fecha);
        $r = $this->componer($fecha, $agregados[$fecha] ?? $this->vacio(), $cuentas, $this->metaVentaDiaria(), $this->cuadrePorRegistro($fecha));
        $cierre = $this->cierreVigente($fecha);
        if ($r['cuadre_por_registro']) {
            $r = $this->conMetaPorRegistro($r, $apertura['valor'] ?? $this->baseCaja(), $cierre ? self::dinero($cierre->efectivo_contado) : null, $this->metaSinRecaudos($fecha));
        }
        if ($conSaldos) {
            $r = $this->conSaldosBilletera($r, $cuentas, $this->saldosBilleteraAntesDe($fecha, $cuentas));
        }

        // S-75: totales de la pestaña Movimientos, de los mismos agregados que el efectivo esperado
        // (sin anulados). Gastos = vario + fijo + financiero (= egresos.total); ingresos = otros
        // ingresos + ingresos externos, de todas las cuentas. Ventas, recaudo, pagos a proveedores y
        // préstamos a empleados no son movimientos de caja y no entran.
        $delDia = $agregados[$fecha] ?? $this->vacio();
        $conteos = $delDia['conteos'];
        $esperado = $apertura ? bcadd($apertura['valor'], $r['efectivo_neto_dia'], 2) : null;
        $cantidad = fn (array $grupos) => array_sum(array_map(fn (GrupoCaja $g) => $conteos[$g->value], $grupos));

        return $r + $this->cierrePorRegistro($fecha, $r, $apertura, $cierre) + [
            'totales_movimientos' => [
                'gastos' => [
                    'cantidad' => $cantidad([GrupoCaja::Vario, GrupoCaja::Fijo, GrupoCaja::Financiero]),
                    'total' => $r['egresos']['total'],
                ],
                'ingresos' => [
                    'cantidad' => $cantidad([GrupoCaja::OtroIngreso, GrupoCaja::IngresoExterno, GrupoCaja::IngresoMostrador, GrupoCaja::VentasEfectivoDia]),
                    'total' => bcadd(bcadd(bcadd($r['otros_ingresos'], $r['ingresos_externos'], 2), $r['ingresos_mostrador'], 2), $r['ventas_papelito'], 2),
                ],
                // S-76: recaudos de documentos (también dentro de recaudo_cartera); ni gasto ni ingreso.
                'recaudos' => [
                    'cantidad' => $delDia['conteo_recaudos'],
                    'total' => $delDia['recaudos_documento'],
                ],
                // RF-27: préstamos y abonos de empleados del día; ni gasto ni ingreso. Mismos agregados
                // que el detalle del efectivo: préstamos = "Préstamos a empleados" (siempre de Efectivo);
                // abonos por caja de todas las cuentas (la parte en Efectivo es "Abonos de empleados en
                // efectivo"); abonos por nómina aparte (no mueven la caja).
                'empleados' => [
                    'prestamos' => ['cantidad' => $delDia['conteo_empleados']['prestamos'], 'total' => $r['prestamos_empleados']],
                    'abonos_caja' => ['cantidad' => $delDia['conteo_empleados']['abonos_caja'], 'total' => $r['abonos_empleados']],
                    'abonos_nomina' => ['cantidad' => $delDia['conteo_empleados']['abonos_nomina'], 'total' => $delDia['abonos_nomina']],
                ],
            ],
            'apertura' => $apertura,
            'cuadre_por_registro' => $r['cuadre_por_registro'],
            'cuadre_por_registro_desde' => $this->cuadrePorRegistroDesde(),
            // S-164: ¿la meta de ese día es «ventas reales» sin recaudos? (la pantalla elige textos y filas según esto).
            'meta_sin_recaudos' => $this->metaSinRecaudos($fecha),
            'meta_sin_recaudos_desde' => $this->metaSinRecaudosDesde(),
            'efectivo_esperado' => $esperado,
            // S-143: la base ya está dentro de la apertura, así que en el cajón debe haber el esperado. Solo un
            // cierre de S-98 (cuya base se guardó aparte, fuera del esperado) la suma: así se leyó entonces.
            'efectivo_en_cajon_esperado' => $esperado === null ? null : bcadd($esperado, $cierre ? self::dinero($cierre->base) : '0', 2),
        ];
    }

    /**
     * S-157 (provisional): solo en los días por registro. Todo calculado aquí:
     * - `cuadre_dia` (réplica del Excel): saldo en caja (papelito + efectivo externo − gastos), esperado (base + saldo), arqueo
     *   (contado − esperado; null sin cierre) y ventas reales (papelito + otras cuentas + crédito).
     * - `comparativo_ventas`: SOLO informativo y nunca bloquea: ventas escaneadas (contado + crédito) frente a las ventas reales.
     * - `ventas_abiertas_con_items`: aviso (S-122), sin bloquear, de ventas abiertas con ítems vigentes; 0 con el día cerrado.
     * En un día anterior a la vigencia no agrega nada: la respuesta es la de siempre.
     *
     * @param  array<string, mixed>  $r
     * @param  array{valor: string, origen: string}|null  $apertura
     * @return array<string, mixed>
     */
    private function cierrePorRegistro(string $fecha, array $r, ?array $apertura, ?CierreCaja $cierre): array
    {
        if (! $r['cuadre_por_registro']) {
            return [];
        }

        $e = $r['efectivo'];
        $base = $apertura['valor'] ?? $this->baseCaja();
        $contado = $cierre ? self::dinero($cierre->efectivo_contado) : null;
        $sinRecaudos = $this->metaSinRecaudos($fecha);
        $mostradorOtras = bcsub($r['ingresos_mostrador'], $e['ingresos_mostrador'], 2);
        $otrosOtras = bcsub($r['otros_ingresos'], $e['otros_ingresos_en_papelito'], 2);
        // Una sola fórmula para el cuadre y para la meta (formulaDelDia). S-162/S-163 (días anteriores a la vigencia de S-164): el
        // recaudo por cuentas distintas de efectivo es venta por cuentas y el de efectivo va DENTRO de las ventas en efectivo.
        // S-164: el recaudo (efectivo y por cuentas) no suma a nada; el de efectivo se RESTA del contado.
        $f = $this->formulaDelDia($r, $base, $contado, $sinRecaudos);
        $recaudosOtras = $sinRecaudos ? '0.00' : $r['aparte']['recaudos_cartera']['otras_cuentas'];
        $porOtrasCuentas = $f['por_cuentas'];
        $empleados = bcsub($e['abonos_empleados'], $e['prestamos_empleados'], 2);
        // Saldo en caja = papelito + ingresos de mostrador en efectivo + efectivo externo − gastos (+/− empleados, por validar).
        // Es el efectivo neto del día: esperado = base + saldo.
        $saldo = $e['neto'];
        $esperado = bcadd($base, $saldo, 2);
        // Ventas reales (papelito) = papelito + ingresos de mostrador (efectivo y otras cuentas) + otros ingresos por otras cuentas + crédito.
        $ventasReales = bcadd(bcadd(bcadd($e['ventas_papelito'], $e['ingresos_mostrador'], 2), $porOtrasCuentas, 2), $r['ventas_credito'], 2);
        $escaneadas = bcadd($r['ventas_contado'], $r['ventas_credito'], 2);

        // Sin contado: null. La devolución de contado no se ajusta. Pagos a proveedores: fuera (van como ingreso externo +
        // gasto «PROVEEDOR»). Si las ventas en efectivo salen negativas se muestran tal cual (no se cortan a 0).
        $recaudosEfectivo = $r['aparte']['recaudos_cartera']['efectivo']; // S-164: se resta; antes, informativo (ya iba dentro)
        $ventasEfectivoCalculadas = $f['efectivo'];
        $ventasRealesCalculadas = $f['reales'];

        return [
            'cuadre_dia' => [
                'meta_sin_recaudos' => $sinRecaudos,
                'recaudos_efectivo' => $recaudosEfectivo,
                'abonos_empleados_efectivo' => $e['abonos_empleados'],
                'prestamos_empleados_efectivo' => $e['prestamos_empleados'],
                'ventas_efectivo_calculadas' => $ventasEfectivoCalculadas,
                'ventas_reales_calculadas' => $ventasRealesCalculadas,
                'base' => $base,
                'papelito' => $e['ventas_papelito'],
                'ingresos_mostrador_efectivo' => $e['ingresos_mostrador'],
                'ingresos_externos' => $e['ingresos_externos'],
                'gastos' => $r['egresos']['total'],
                'empleados_neto' => $empleados,
                'saldo_en_caja' => $saldo,
                'efectivo_esperado' => $esperado,
                'efectivo_contado' => $contado,
                'arqueo' => $contado === null ? null : bcsub($contado, $esperado, 2),
                'ventas_reales' => [
                    'papelito' => $e['ventas_papelito'],
                    'ingresos_mostrador_efectivo' => $e['ingresos_mostrador'],
                    'otras_cuentas' => ['ingresos_mostrador' => $mostradorOtras, 'otros_ingresos' => $otrosOtras, 'recaudos' => $recaudosOtras, 'total' => $porOtrasCuentas],
                    'credito' => $r['ventas_credito'],
                    'total' => $ventasReales,
                ],
            ],
            'comparativo_ventas' => [
                'ventas_escaneadas' => $escaneadas,
                'ventas_reales' => $ventasReales,
                'diferencia' => bcsub($escaneadas, $ventasReales, 2),
            ],
            'ventas_abiertas_con_items' => $cierre ? 0 : $this->ventasAbiertasConItems($fecha),
        ];
    }

    /**
     * S-163 (provisional; CAMBIA S-51): en los días por registro la meta se basa en el DINERO RECIBIDO, no en las ventas
     * descargadas. Total ingreso del día = ventas en efectivo (calculadas con el contado; ya incluyen los recaudos en efectivo)
     * + ingresos registrados por cuenta + recaudos por cuentas distintas de efectivo (= ventas reales − ventas a crédito).
     * Quedan fuera las ventas escaneadas (contado y crédito), Caja General, los movimientos de empleados y los gastos. Sin contado
     * (día abierto) el total es solo la parte por cuentas, `efectivo_pendiente` es true y el faltante es null (no hay cifra
     * honesta). Faltante = meta − total, mínimo 0. `recaudos_dia` es informativo: ya está dentro del total.
     *
     * @param  array<string, mixed>  $r
     * @return array<string, mixed>
     */
    private function conMetaPorRegistro(array $r, string $base, ?string $contado, bool $sinRecaudos = false): array
    {
        $f = $this->formulaDelDia($r, $base, $contado, $sinRecaudos);
        $pendiente = $contado === null;
        $total = $f['total'];
        $faltante = bccomp($r['meta_venta_diaria'], $total, 2) > 0 ? bcsub($r['meta_venta_diaria'], $total, 2) : '0.00';

        return [
            'total_ingreso_dia' => $total,
            'faltante_meta' => $pendiente ? null : $faltante,
            'efectivo_pendiente' => $pendiente,
            'recaudos_dia' => $r['recaudo_cartera'],
        ] + $r;
    }

    /**
     * ÚNICA fórmula del cuadre y de la meta por registro (la usan el resumen del día, el cierre y el mes del admin).
     * Antes de la vigencia (S-162, S-163): ventas en efectivo = contado − base − Caja General − abonos de empleados en efectivo +
     * gastos + préstamos a empleados (los recaudos NO se restan); por cuentas = ingresos por cuenta + recaudos por cuentas
     * distintas de efectivo; meta (total) = efectivo + por cuentas, sin el crédito.
     * Desde la vigencia (S-164, RF-24 a RF-26): ventas en efectivo = lo anterior − recaudos en efectivo vigentes (SAS, Henry y
     * abonos de clientes; sin anulados); por cuentas = solo lo registrado en «Registrar ingreso» por cuentas distintas de efectivo;
     * ventas reales = efectivo + por cuentas + crédito, y ES la meta (total). Sin contado, `efectivo` y `reales` son null y el total
     * es la parte ya conocida (por cuentas, más el crédito desde S-164). Un efectivo negativo no se corta: se muestra tal cual.
     *
     * @param  array<string, mixed>  $r
     * @return array{efectivo: ?string, por_cuentas: string, reales: ?string, total: string}
     */
    private function formulaDelDia(array $r, string $base, ?string $contado, bool $sinRecaudos): array
    {
        $e = $r['efectivo'];
        $recaudos = $r['aparte']['recaudos_cartera'];
        $porCuentas = bcadd(bcsub($r['ingresos_mostrador'], $e['ingresos_mostrador'], 2), bcsub($r['otros_ingresos'], $e['otros_ingresos_en_papelito'], 2), 2);
        if (! $sinRecaudos) {
            $porCuentas = bcadd($porCuentas, $recaudos['otras_cuentas'], 2);
        }

        $efectivo = null;
        if ($contado !== null) {
            $efectivo = bcadd(bcadd(bcsub(bcsub(bcsub($contado, $base, 2), $e['ingresos_externos'], 2), $e['abonos_empleados'], 2), $r['egresos']['total'], 2), $e['prestamos_empleados'], 2);
            if ($sinRecaudos) {
                $efectivo = bcsub($efectivo, $recaudos['efectivo'], 2);
            }
        }

        $reales = $efectivo === null ? null : bcadd(bcadd($efectivo, $porCuentas, 2), $r['ventas_credito'], 2);
        if ($sinRecaudos) {
            $total = $reales ?? bcadd($porCuentas, $r['ventas_credito'], 2);
        } else {
            $total = $efectivo === null ? $porCuentas : bcadd($efectivo, $porCuentas, 2);
        }

        return ['efectivo' => $efectivo, 'por_cuentas' => $porCuentas, 'reales' => $reales, 'total' => $total];
    }

    /** Ventas abiertas con al menos un ítem vigente, creadas hasta ese día (de cualquier mostrador). */
    public function ventasAbiertasConItems(string $fecha): int
    {
        return Venta::query()
            ->where('estado', EstadoVenta::Abierta->value)
            ->where('created_at', '<', RangoFechas::finExclusivo($fecha))
            ->whereHas('items', fn ($q) => $q->whereDoesntHave('reversoItem'))
            ->count();
    }

    /* ───────────────────────── Cuadre mensual (RF-25) ───────────────────────── */

    /**
     * Una fila por día del mes (hasta hoy) al estilo de la planilla, con fila de totales. Los días con
     * cierre vigente usan lo guardado (apertura, efectivo esperado y contado, diferencia, observación);
     * los demás se calculan en vivo y se marcan "sin cerrar". `neto_acumulado_mes` es informativo: la
     * suma del efectivo neto desde el primer día del mes, empezando en 0. No hay saldo encadenado.
     *
     * @return array<string, mixed>
     */
    public function resumenMes(string $mes): array
    {
        $primero = Carbon::createFromFormat('Y-m-d', $mes.'-01')->startOfDay();
        $ultimo = $primero->copy()->endOfMonth();
        $hasta = min($ultimo->toDateString(), RangoFechas::hoy());
        $desde = $primero->toDateString();

        $cuentas = $this->cuentas();
        $meta = $this->metaVentaDiaria();
        $filas = [];
        $acumulado = '0.00';
        $billeteras = [];

        if ($desde <= $hasta) {
            $agregados = $this->agregados($desde, $hasta, $cuentas);
            // S-88: el saldo al empezar el mes es el neto acumulado de las billeteras hasta el día anterior.
            $saldoBilletera = $this->saldosBilleteraAntesDe($desde, $cuentas);
            $netoMes = array_fill_keys(array_keys($saldoBilletera), '0.00');
            $cierres = CierreCaja::vigentes()->whereBetween('fecha', [$desde, $hasta])->get()->keyBy(fn (CierreCaja $c) => $c->fecha->toDateString());
            // S-143: la apertura de un día sin cerrar es la base vigente (sin arrastre ni cambios a mano).
            $baseVigente = $this->baseCaja();
            $vigencia = $this->cuadrePorRegistroDesde(); // S-157: una lectura para todo el mes
            $vigenciaMeta = $this->metaSinRecaudosDesde(); // S-164: igual, una sola lectura

            for ($d = $primero->copy(); $d->toDateString() <= $hasta; $d->addDay()) {
                $dia = $d->toDateString();
                $r = $this->componer($dia, $agregados[$dia] ?? $this->vacio(), $cuentas, $meta, $vigencia !== null && $dia >= $vigencia);
                $cierre = $cierres[$dia] ?? null;
                if ($r['cuadre_por_registro']) { // S-163: la meta se basa en el dinero recibido; sin contado del cierre, solo la parte por cuentas
                    $r = $this->conMetaPorRegistro($r, $cierre && $cierre->apertura !== null ? self::dinero($cierre->apertura) : $baseVigente, $cierre ? self::dinero($cierre->efectivo_contado) : null, $dia >= $vigenciaMeta);
                }
                $acumulado = bcadd($acumulado, $r['efectivo_neto_dia'], 2);

                // Cerrado: lo guardado (un cierre anterior a la apertura diaria no tiene apertura).
                // Sin cerrar (S-143): la base vigente.
                if ($cierre) {
                    $apertura = $cierre->apertura !== null ? self::dinero($cierre->apertura) : null;
                    $esperado = self::dinero($cierre->efectivo_esperado);
                } else {
                    $apertura = $baseVigente;
                    $esperado = bcadd($apertura, $r['efectivo_neto_dia'], 2);
                }

                $porTipo = array_fill_keys(TipoCuentaPago::valores(), '0.00');
                foreach ($r['cuentas'] as $c) {
                    $tipo = $c['tipo'] ?? TipoCuentaPago::Efectivo->value;
                    $porTipo[$tipo] = bcadd($porTipo[$tipo], $c['ventas'], 2);
                }

                foreach ($r['cuentas'] as $c) {
                    if (($c['tipo'] ?? null) !== TipoCuentaPago::Billetera->value || $c['cuenta_pago_id'] === null) {
                        continue;
                    }
                    $id = $c['cuenta_pago_id'];
                    $netoMes[$id] = bcadd($netoMes[$id] ?? '0.00', $c['neto'], 2);
                    $saldoBilletera[$id] = bcadd($saldoBilletera[$id] ?? '0.00', $c['neto'], 2);
                }

                $filas[] = [
                    'fecha' => $dia,
                    'apertura' => $apertura,
                    'ventas_efectivo' => $porTipo['efectivo'],
                    'ventas_banco' => $porTipo['banco'],
                    'ventas_datafono' => $porTipo['datafono'],
                    'ventas_billetera' => $porTipo['billetera'],
                    'ventas_credito' => $r['ventas_credito'],
                    'otros_ingresos' => $r['otros_ingresos'],
                    'ingresos_mostrador' => $r['ingresos_mostrador'], // S-157: no suma al total del día
                    'total_ingreso_dia' => $r['total_ingreso_dia'],
                    'efectivo_pendiente' => $r['efectivo_pendiente'] ?? false, // S-163: sin contado del cierre la meta es parcial
                    'egresos' => $r['egresos']['total'],
                    'efectivo_neto_dia' => $r['efectivo_neto_dia'],
                    'efectivo_esperado' => $esperado,
                    'efectivo_contado' => $cierre ? self::dinero($cierre->efectivo_contado) : null,
                    // S-98 (solo cierres anteriores a S-143): la base se guardó aparte; los cierres nuevos guardan 0
                    // porque la base ya está en la apertura. Un día sin cerrar no tiene base aparte (null).
                    'base' => $cierre ? self::dinero($cierre->base) : null,
                    'efectivo_para_cuadre' => $cierre ? $cierre->paraCuadre() : null,
                    'diferencia' => $cierre ? self::dinero($cierre->diferencia) : null,
                    'neto_acumulado_mes' => $acumulado,
                    'meta' => $meta,
                    'faltante_meta' => $r['faltante_meta'],
                    'observacion' => $cierre?->observacion,
                    'cerrado' => $cierre !== null,
                ];
            }
            $anteriorMes = [];
            foreach ($saldoBilletera as $id => $fin) {
                $anteriorMes[$id] = bcsub($fin, $netoMes[$id] ?? '0.00', 2);
            }
            $billeteras = $this->agruparBilleteras($cuentas, $netoMes, $saldoBilletera, $anteriorMes);
        }

        $sumar = fn (string $col) => array_reduce($filas, fn ($t, $f) => $f[$col] === null ? $t : bcadd($t, $f[$col], 2), '0.00');
        $columnas = ['ventas_efectivo', 'ventas_banco', 'ventas_datafono', 'ventas_billetera', 'ventas_credito', 'otros_ingresos', 'ingresos_mostrador',
            'total_ingreso_dia', 'egresos', 'efectivo_neto_dia', 'meta', 'faltante_meta', 'diferencia'];

        return [
            'mes' => $mes,
            'meta_venta_diaria' => $meta,
            'dias' => $filas,
            'billeteras' => $billeteras,
            'totales' => array_combine($columnas, array_map($sumar, $columnas)) + [
                'neto_acumulado_mes' => $acumulado,
                'dias_cerrados' => count(array_filter($filas, fn ($f) => $f['cerrado'])),
                'dias_sin_cerrar' => count(array_filter($filas, fn ($f) => ! $f['cerrado'])),
            ],
        ];
    }

    /* ───────────────────────── Cálculo ───────────────────────── */

    /** Todas las cuentas (también inactivas: tienen historia), por id. */
    public function cuentas(): Collection
    {
        return CuentaPago::query()->with('propietario:id,nombre')->orderBy('id')->get(['id', 'nombre', 'tipo', 'activa', 'propietario_id'])->keyBy('id');
    }

    /**
     * Sumas por día y cuenta de cada origen, para [desde, hasta] (días de Bogotá). Siete consultas
     * agrupadas, sin importar cuántos días.
     *
     * @return array<string, array<string, mixed>>
     */
    public function agregados(string $desde, string $hasta, Collection $cuentas): array
    {
        $ini = RangoFechas::inicio($desde);
        $fin = RangoFechas::finExclusivo($hasta);
        $efectivoId = $cuentas->first(fn (CuentaPago $c) => $c->tipo === TipoCuentaPago::Efectivo)?->id;
        $out = [];
        $poner = function (string $dia, string $clave, $sub, string $valor) use (&$out) {
            $out[$dia] ??= $this->vacio();
            if ($sub === null) {
                $out[$dia][$clave] = bcadd($out[$dia][$clave], $valor, 2);
            } else {
                $out[$dia][$clave][$sub] = bcadd($out[$dia][$clave][$sub] ?? '0', $valor, 2);
            }
        };

        // 1. Ventas de contado pagadas, por cuenta (S-48).
        $q = DB::table('venta_pagos as vp')
            ->join('ventas as v', 'v.id', '=', 'vp.venta_id')
            ->where('v.estado', 'cerrada')->where('v.cerrada_at', '>=', $ini)->where('v.cerrada_at', '<', $fin)
            ->selectRaw($this->dia('v.cerrada_at').' as dia, vp.cuenta_pago_id as cuenta, SUM(vp.valor) as valor')
            ->groupBy('dia', 'cuenta');
        foreach ($q->get() as $f) {
            $poner($f->dia, 'ventas', (int) $f->cuenta, (string) $f->valor);
        }

        // 2. Ventas al cierre (ítems no reversados antes del cierre): crédito y contado sin detalle.
        $q = DB::table('ventas as v')
            ->join('venta_items as vi', 'vi.venta_id', '=', 'v.id')
            ->leftJoin('reverso_items as ri', 'ri.venta_item_id', '=', 'vi.id')
            ->leftJoin('reversos as r', fn ($j) => $j->on('r.id', '=', 'ri.reverso_id')->on('r.created_at', '<', 'v.cerrada_at'))
            ->where('v.estado', 'cerrada')->where('v.cerrada_at', '>=', $ini)->where('v.cerrada_at', '<', $fin)
            ->whereNull('r.id')
            ->where(fn ($w) => $w->where('v.forma_pago', 'credito')
                ->orWhereNotExists(fn ($s) => $s->from('venta_pagos as vp')->whereColumn('vp.venta_id', 'v.id')->selectRaw('1')))
            ->selectRaw($this->dia('v.cerrada_at').' as dia, v.forma_pago, COALESCE(SUM(vi.precio_unitario), 0) as valor')
            ->groupBy('dia', 'v.forma_pago');
        foreach ($q->get() as $f) {
            $poner($f->dia, $f->forma_pago === 'credito' ? 'ventas_credito' : 'ventas_sin_detalle', null, (string) $f->valor);
        }

        // 2b. S-73: ventas a crédito de solo valor (sin ítems): crédito del día de su registro, como las
        // demás a crédito. Cuentan para la meta y no entran a ninguna cuenta de pago; una anulación
        // posterior no resta del día (igual que el reverso de una venta a crédito ya cerrada).
        $q = DB::table('ventas as v')
            ->where('v.estado', 'cerrada')->where('v.cerrada_at', '>=', $ini)->where('v.cerrada_at', '<', $fin)
            ->where('v.forma_pago', 'credito')
            ->whereNotNull('v.valor_total')
            ->where('v.saldo_cargado', false) // S-169: un saldo cargado no es crédito del día
            ->selectRaw($this->dia('v.cerrada_at').' as dia, SUM(v.valor_total) as valor')
            ->groupBy('dia');
        foreach ($q->get() as $f) {
            $poner($f->dia, 'ventas_credito', null, (string) $f->valor);
        }

        // 3. Devoluciones de ventas de contado ya cerradas (S-50): salen del efectivo.
        $q = DB::table('reversos as r')
            ->join('ventas as v', 'v.id', '=', 'r.venta_id')
            ->join('reverso_items as ri', 'ri.reverso_id', '=', 'r.id')
            ->join('venta_items as vi', 'vi.id', '=', 'ri.venta_item_id')
            ->where('r.created_at', '>=', $ini)->where('r.created_at', '<', $fin)
            ->where('v.forma_pago', 'contado')->where('v.estado', 'cerrada')
            ->whereColumn('r.created_at', '>=', 'v.cerrada_at')
            ->where('r.es_correccion_captura', false) // S-152: no mueve efectivo
            ->selectRaw($this->dia('r.created_at').' as dia, COALESCE(SUM(vi.precio_unitario), 0) as valor')
            ->groupBy('dia');
        foreach ($q->get() as $f) {
            $poner($f->dia, 'devoluciones', null, (string) $f->valor);
        }

        // 4 y 5. Recaudo de cartera y pagos a proveedores, por cuenta y día de registro; una anulación
        // resta el día en que se anula. Sin cuenta (registros viejos): Efectivo si su medio lo era.
        foreach ([['abonos_clientes', 'abono_anulaciones', 'abono_id', 'recaudo'], ['pagos_proveedores', 'pago_anulaciones', 'pago_id', 'pagos_proveedores']] as [$tabla, $anul, $fk, $clave]) {
            $altas = DB::table($tabla.' as m')
                ->where('m.created_at', '>=', $ini)->where('m.created_at', '<', $fin)
                ->selectRaw($this->dia('m.created_at').' as dia, m.cuenta_pago_id as cuenta, m.medio, SUM(m.valor) as valor')
                ->groupBy('dia', 'cuenta', 'm.medio');
            $bajas = DB::table($anul.' as x')
                ->join($tabla.' as m', 'm.id', '=', 'x.'.$fk)
                ->where('x.created_at', '>=', $ini)->where('x.created_at', '<', $fin)
                ->selectRaw($this->dia('x.created_at').' as dia, m.cuenta_pago_id as cuenta, m.medio, -SUM(m.valor) as valor')
                ->groupBy('dia', 'cuenta', 'm.medio');
            foreach ($altas->unionAll($bajas)->get() as $f) {
                $cuenta = $f->cuenta !== null ? (int) $f->cuenta : ($f->medio === 'efectivo' && $efectivoId ? $efectivoId : self::SIN_CUENTA);
                $poner($f->dia, $clave, $cuenta, (string) $f->valor);
            }
        }

        // 5b. S-76: recaudo de documentos de Contapyme (no son ventas a crédito del sistema), no anulados,
        // por su día de caja y cuenta. Van con el recaudo de cartera: suman al neto de su cuenta y, en
        // efectivo, al esperado; no a la meta. La anulación solo se permite con el día abierto, así que
        // basta excluir los anulados de su propio día. El conteo sale de la misma consulta.
        $q = DB::table('recaudos_documento as r')
            ->leftJoin('recaudo_documento_anulaciones as x', 'x.recaudo_id', '=', 'r.id')
            ->whereBetween('r.fecha', [$desde, $hasta])->whereNull('x.id')
            ->selectRaw('r.fecha as dia, r.cuenta_pago_id as cuenta, SUM(r.valor) as valor, COUNT(*) as cantidad')
            ->groupBy('r.fecha', 'r.cuenta_pago_id');
        foreach ($q->get() as $f) {
            $dia = (string) $f->dia;
            $poner($dia, 'recaudo', (int) $f->cuenta, (string) $f->valor);
            $poner($dia, 'recaudos_documento', null, (string) $f->valor);
            $out[$dia]['conteo_recaudos'] += (int) $f->cantidad;
        }

        // 6. Movimientos de caja no anulados, por grupo y cuenta (RF-26). El conteo sale de la misma
        // consulta: totales de la pestaña Movimientos (S-75).
        $q = DB::table('movimientos_caja as m')
            ->leftJoin('movimiento_caja_anulaciones as x', 'x.movimiento_id', '=', 'm.id')
            ->whereBetween('m.fecha', [$desde, $hasta])->whereNull('x.id')
            ->selectRaw('m.fecha as dia, m.grupo, m.cuenta_pago_id as cuenta, SUM(m.valor) as valor, COUNT(*) as cantidad')
            ->groupBy('m.fecha', 'm.grupo', 'm.cuenta_pago_id');
        foreach ($q->get() as $f) {
            $out[$f->dia] ??= $this->vacio();
            $out[$f->dia]['movimientos'][$f->grupo][(int) $f->cuenta] = bcadd($out[$f->dia]['movimientos'][$f->grupo][(int) $f->cuenta] ?? '0', (string) $f->valor, 2);
            $out[$f->dia]['conteos'][$f->grupo] += (int) $f->cantidad;
        }

        // 7. Préstamos y abonos de empleados (RF-27, S-55, S-56): por su fecha (siempre la del registro)
        // y cuenta; una anulación resta el día en que se anula. Sin apertura. El abono por nómina no
        // mueve la caja: va aparte, solo para los totales de la pestaña Movimientos. El conteo sale de
        // la misma consulta (altas − anulaciones del día, como el valor).
        $altas = DB::table('movimientos_empleado as m')
            ->whereBetween('m.fecha', [$desde, $hasta])->where('m.apertura', false)
            ->selectRaw('m.fecha as dia, m.tipo, m.forma, m.cuenta_pago_id as cuenta, SUM(m.valor) as valor, COUNT(*) as cantidad')
            ->groupBy('m.fecha', 'm.tipo', 'm.forma', 'm.cuenta_pago_id');
        $bajas = DB::table('movimiento_empleado_anulaciones as x')
            ->join('movimientos_empleado as m', 'm.id', '=', 'x.movimiento_id')
            ->where('x.created_at', '>=', $ini)->where('x.created_at', '<', $fin)->where('m.apertura', false)
            ->selectRaw($this->dia('x.created_at').' as dia, m.tipo, m.forma, m.cuenta_pago_id as cuenta, -SUM(m.valor) as valor, -COUNT(*) as cantidad')
            ->groupBy('dia', 'm.tipo', 'm.forma', 'cuenta');
        foreach ($altas->unionAll($bajas)->get() as $f) {
            $dia = (string) $f->dia;
            $clave = $f->tipo === 'prestamo' ? 'prestamos' : ($f->forma === 'nomina' ? 'abonos_nomina' : 'abonos_caja');
            if ($clave === 'abonos_nomina') {
                $poner($dia, 'abonos_nomina', null, (string) $f->valor);
            } else {
                $cuenta = $f->cuenta !== null ? (int) $f->cuenta : ($efectivoId ?? self::SIN_CUENTA);
                $poner($dia, $clave === 'prestamos' ? 'prestamos_empleados' : 'abonos_empleados', $cuenta, (string) $f->valor);
            }
            $out[$dia]['conteo_empleados'][$clave] += (int) $f->cantidad;
        }

        return $out;
    }

    /**
     * S-88: saldo de cada billetera al empezar $fecha (neto acumulado de los días anteriores).
     * Se calcula; no se guarda. El efectivo del cajón no entra aquí (S-49).
     *
     * Una consulta de SUM por origen, agrupada por cuenta, sobre todo el período anterior (no por día y
     * sin tocar las ventas con ítems, que no mueven una billetera). Es el mismo neto de `componer` para
     * una cuenta que no es efectivo, con las mismas ventanas de fecha que `agregados`:
     *   entra:  ventas pagadas + recaudo (abonos y recaudos de documento, menos anulados) + otro ingreso
     *           + ingreso de mostrador (S-157) + ingreso externo + abonos de empleados por caja;
     *   sale:   vario + fijo + financiero + pagos a proveedores + préstamos a empleados.
     * Las devoluciones, las ventas sin detalle de pago y el abono por nómina solo tocan el efectivo.
     * La equivalencia con `agregados` + suma por día la prueba S88SaldosBilleterasEquivalenciaTest.
     *
     * @return array<int, string> cuenta_pago_id => saldo
     */
    private function saldosBilleteraAntesDe(string $fecha, Collection $cuentas): array
    {
        $ids = $cuentas->filter(fn (CuentaPago $c) => $c->tipo === TipoCuentaPago::Billetera)->keys()->all();
        $saldos = array_fill_keys($ids, '0.00');
        $hasta = Carbon::parse($fecha)->subDay()->toDateString();
        $desde = '2000-01-01';
        if ($ids === [] || $hasta < $desde) {
            return $saldos;
        }

        $ini = RangoFechas::inicio($desde);
        $fin = RangoFechas::finExclusivo($hasta);
        // $signo +1 suma al saldo y -1 lo resta; el valor de las anulaciones ya viene negativo.
        $sumar = function (iterable $filas, int $signo) use (&$saldos) {
            foreach ($filas as $f) {
                $id = (int) $f->cuenta;
                $saldos[$id] = $signo > 0 ? bcadd($saldos[$id], (string) $f->valor, 2) : bcsub($saldos[$id], (string) $f->valor, 2);
            }
        };

        // 1. Ventas de contado pagadas en cada billetera (S-48).
        $sumar(DB::table('venta_pagos as vp')
            ->join('ventas as v', 'v.id', '=', 'vp.venta_id')
            ->where('v.estado', 'cerrada')->where('v.cerrada_at', '>=', $ini)->where('v.cerrada_at', '<', $fin)
            ->whereIn('vp.cuenta_pago_id', $ids)
            ->selectRaw('vp.cuenta_pago_id as cuenta, SUM(vp.valor) as valor')
            ->groupBy('vp.cuenta_pago_id')->get(), 1);

        // 2 y 3. Abonos de clientes (entra) y pagos a proveedores (sale): altas por su día de registro menos
        // las anulaciones por el día en que se anulan, a la cuenta del movimiento original.
        foreach ([['abonos_clientes', 'abono_anulaciones', 'abono_id', 1], ['pagos_proveedores', 'pago_anulaciones', 'pago_id', -1]] as [$tabla, $anul, $fk, $signo]) {
            $altas = DB::table($tabla.' as m')
                ->where('m.created_at', '>=', $ini)->where('m.created_at', '<', $fin)->whereIn('m.cuenta_pago_id', $ids)
                ->selectRaw('m.cuenta_pago_id as cuenta, SUM(m.valor) as valor')->groupBy('m.cuenta_pago_id');
            $bajas = DB::table($anul.' as x')
                ->join($tabla.' as m', 'm.id', '=', 'x.'.$fk)
                ->where('x.created_at', '>=', $ini)->where('x.created_at', '<', $fin)->whereIn('m.cuenta_pago_id', $ids)
                ->selectRaw('m.cuenta_pago_id as cuenta, -SUM(m.valor) as valor')->groupBy('m.cuenta_pago_id');
            $sumar($altas->unionAll($bajas)->get(), $signo);
        }

        // 4. Recaudo de documentos (S-76), no anulados (entra).
        $sumar(DB::table('recaudos_documento as r')
            ->leftJoin('recaudo_documento_anulaciones as x', 'x.recaudo_id', '=', 'r.id')
            ->whereBetween('r.fecha', [$desde, $hasta])->whereNull('x.id')->whereIn('r.cuenta_pago_id', $ids)
            ->selectRaw('r.cuenta_pago_id as cuenta, SUM(r.valor) as valor')->groupBy('r.cuenta_pago_id')->get(), 1);

        // 5. Movimientos de caja no anulados (RF-26): otro ingreso e ingreso externo entran; los gastos salen.
        foreach ([[[GrupoCaja::OtroIngreso, GrupoCaja::IngresoExterno, GrupoCaja::IngresoMostrador], 1], [[GrupoCaja::Vario, GrupoCaja::Fijo, GrupoCaja::Financiero], -1]] as [$grupos, $signo]) {
            $sumar(DB::table('movimientos_caja as m')
                ->leftJoin('movimiento_caja_anulaciones as x', 'x.movimiento_id', '=', 'm.id')
                ->whereBetween('m.fecha', [$desde, $hasta])->whereNull('x.id')->whereIn('m.cuenta_pago_id', $ids)
                ->whereIn('m.grupo', array_map(fn (GrupoCaja $g) => $g->value, $grupos))
                ->selectRaw('m.cuenta_pago_id as cuenta, SUM(m.valor) as valor')->groupBy('m.cuenta_pago_id')->get(), $signo);
        }

        // 6. Empleados (RF-27): abonos por caja entran y préstamos salen (sin la apertura); por su fecha,
        // menos las anulaciones del día en que se anulan. El abono por nómina no mueve ninguna cuenta.
        foreach ([['abono', 1], ['prestamo', -1]] as [$tipo, $signo]) {
            $altas = DB::table('movimientos_empleado as m')
                ->whereBetween('m.fecha', [$desde, $hasta])->where('m.apertura', false)->where('m.tipo', $tipo)
                ->when($tipo === 'abono', fn ($q) => $q->where(fn ($f) => $f->whereNull('m.forma')->orWhere('m.forma', '!=', 'nomina')))
                ->whereIn('m.cuenta_pago_id', $ids)
                ->selectRaw('m.cuenta_pago_id as cuenta, SUM(m.valor) as valor')->groupBy('m.cuenta_pago_id');
            $bajas = DB::table('movimiento_empleado_anulaciones as x')
                ->join('movimientos_empleado as m', 'm.id', '=', 'x.movimiento_id')
                ->where('x.created_at', '>=', $ini)->where('x.created_at', '<', $fin)->where('m.apertura', false)->where('m.tipo', $tipo)
                ->when($tipo === 'abono', fn ($q) => $q->where(fn ($f) => $f->whereNull('m.forma')->orWhere('m.forma', '!=', 'nomina')))
                ->whereIn('m.cuenta_pago_id', $ids)
                ->selectRaw('m.cuenta_pago_id as cuenta, -SUM(m.valor) as valor')->groupBy('m.cuenta_pago_id');
            $sumar($altas->unionAll($bajas)->get(), $signo);
        }

        return $saldos;
    }

    /**
     * @param  array<string, mixed>  $resumen
     * @param  array<int, string>  $anteriores
     * @return array<string, mixed>
     */
    private function conSaldosBilletera(array $resumen, Collection $cuentas, array $anteriores): array
    {
        $neto = [];
        $saldo = $anteriores;
        foreach ($resumen['cuentas'] as $i => $fila) {
            if (($fila['tipo'] ?? null) !== TipoCuentaPago::Billetera->value || $fila['cuenta_pago_id'] === null) {
                continue;
            }
            $id = $fila['cuenta_pago_id'];
            $ant = $anteriores[$id] ?? '0.00';
            $fin = bcadd($ant, $fila['neto'], 2);
            $resumen['cuentas'][$i]['saldo_anterior'] = $ant;
            $resumen['cuentas'][$i]['saldo'] = $fin;
            $neto[$id] = $fila['neto'];
            $saldo[$id] = $fin;
        }
        $resumen['billeteras'] = $this->agruparBilleteras($cuentas, $neto, $saldo, $anteriores);

        return $resumen;
    }

    /**
     * S-88: el mostrador no ve de quién es cada billetera ni su saldo: se quitan `billeteras` y, en cada
     * cuenta, `propietario_id`, `propietario`, `saldo_anterior` y `saldo`. Admin y contable los reciben.
     *
     * @param  array<string, mixed>  $resumen
     * @return array<string, mixed>
     */
    public function sinDuenosNiSaldos(array $resumen): array
    {
        unset($resumen['billeteras']);
        $resumen['cuentas'] = array_map(
            fn (array $fila) => array_diff_key($fila, array_flip(['propietario_id', 'propietario', 'saldo_anterior', 'saldo'])),
            $resumen['cuentas'] ?? [],
        );

        return $resumen;
    }

    /**
     * @param  array<int, string>  $neto
     * @param  array<int, string>  $saldo
     * @param  array<int, string>  $anterior
     * @return list<array<string, mixed>>
     */
    private function agruparBilleteras(Collection $cuentas, array $neto, array $saldo, array $anterior): array
    {
        $grupos = [];
        foreach ($cuentas as $c) {
            if ($c->tipo !== TipoCuentaPago::Billetera) {
                continue;
            }
            $id = (int) $c->id;
            $n = $neto[$id] ?? '0.00';
            $s = $saldo[$id] ?? ($anterior[$id] ?? '0.00');
            $a = $anterior[$id] ?? '0.00';
            if (! $c->activa && bccomp($n, '0', 2) === 0 && bccomp($s, '0', 2) === 0) {
                continue;
            }
            $clave = $c->propietario_id ?? 0;
            $grupos[$clave] ??= [
                'propietario_id' => $c->propietario_id,
                'propietario' => $c->propietario?->nombre ?? 'Sin dueño',
                'neto' => '0.00',
                'saldo_anterior' => '0.00',
                'saldo' => '0.00',
                'cuentas' => [],
            ];
            $grupos[$clave]['neto'] = bcadd($grupos[$clave]['neto'], $n, 2);
            $grupos[$clave]['saldo_anterior'] = bcadd($grupos[$clave]['saldo_anterior'], $a, 2);
            $grupos[$clave]['saldo'] = bcadd($grupos[$clave]['saldo'], $s, 2);
            $grupos[$clave]['cuentas'][] = [
                'cuenta_pago_id' => $id,
                'nombre' => $c->nombre,
                'neto' => $n,
                'saldo_anterior' => $a,
                'saldo' => $s,
            ];
        }
        foreach ($grupos as &$grupo) {
            usort($grupo['cuentas'], fn ($x, $y) => $x['nombre'] <=> $y['nombre']);
        }
        unset($grupo);
        $lista = array_values($grupos);
        usort($lista, function ($x, $y) {
            if ($x['propietario_id'] === null) {
                return 1;
            }
            if ($y['propietario_id'] === null) {
                return -1;
            }

            return strcasecmp($x['propietario'], $y['propietario']);
        });

        return $lista;
    }

    /** @return array<string, mixed> */
    private function vacio(): array
    {
        return [
            'ventas' => [],
            'ventas_sin_detalle' => '0.00',
            'ventas_credito' => '0.00',
            'devoluciones' => '0.00',
            'recaudo' => [],
            'pagos_proveedores' => [],
            'prestamos_empleados' => [],
            'abonos_empleados' => [],
            'movimientos' => array_fill_keys(GrupoCaja::valores(), []),
            'conteos' => array_fill_keys(GrupoCaja::valores(), 0),
            'recaudos_documento' => '0.00', // S-76: ya incluidos en 'recaudo'; aparte solo para los totales
            'conteo_recaudos' => 0,
            // RF-27: abonos de empleados por nómina (no mueven la caja) y conteos, solo para los totales.
            'abonos_nomina' => '0.00',
            'conteo_empleados' => ['prestamos' => 0, 'abonos_caja' => 0, 'abonos_nomina' => 0],
        ];
    }

    /**
     * Arma el resumen de un día (S-49 a S-51).
     *
     * @return array<string, mixed>
     */
    private function componer(string $fecha, array $a, Collection $cuentas, string $meta, bool $porRegistro = false): array
    {
        // S-157: por registro, la venta de contado sin detalle de pago y la devolución de contado NO mueven el efectivo
        // ni las cuentas (el dinero se registra a mano), pero sí cuentan para el índice del día (total_ingreso_dia).
        $sinDetalleEnCaja = $porRegistro ? '0.00' : $a['ventas_sin_detalle'];
        $devolucionesEnCaja = $porRegistro ? '0.00' : $a['devoluciones'];
        $esEfectivo = fn ($id) => $id !== self::SIN_CUENTA && ($cuentas[$id] ?? null)?->tipo === TipoCuentaPago::Efectivo;
        $sumarSi = fn (array $porCuenta, callable $cond) => array_reduce(array_keys($porCuenta), fn ($t, $id) => $cond($id) ? bcadd($t, $porCuenta[$id], 2) : $t, '0.00');
        $todo = fn () => true;
        $efectivoId = $cuentas->first(fn (CuentaPago $c) => $c->tipo === TipoCuentaPago::Efectivo)?->id;

        $mov = $a['movimientos'];
        $egresosPorCuenta = [];
        foreach ([GrupoCaja::Vario, GrupoCaja::Fijo, GrupoCaja::Financiero] as $g) {
            foreach ($mov[$g->value] as $id => $v) {
                $egresosPorCuenta[$id] = bcadd($egresosPorCuenta[$id] ?? '0', $v, 2);
            }
        }
        $egresos = [
            'vario' => $sumarSi($mov['vario'], $todo),
            'fijo' => $sumarSi($mov['fijo'], $todo),
            'financiero' => $sumarSi($mov['financiero'], $todo),
        ];
        $egresos['total'] = bcadd(bcadd($egresos['vario'], $egresos['fijo'], 2), $egresos['financiero'], 2);

        $ventasContado = bcadd($sumarSi($a['ventas'], $todo), $a['ventas_sin_detalle'], 2);
        $otrosIngresos = $sumarSi($mov['otro_ingreso'], $todo);
        $ingresosMostrador = $sumarSi($mov['ingreso_mostrador'], $todo); // S-157: no entra a total_ingreso_dia ni a la meta
        $ingresosExternos = $sumarSi($mov['ingreso_externo'], $todo);
        $recaudo = $sumarSi($a['recaudo'], $todo);
        $pagos = $sumarSi($a['pagos_proveedores'], $todo);
        $prestamosEmpleados = $sumarSi($a['prestamos_empleados'], $todo);
        $abonosEmpleados = $sumarSi($a['abonos_empleados'], $todo);

        // S-157: por registro, el recaudo de cartera y los pagos a proveedores en efectivo NO entran al efectivo esperado ni al
        // arqueo (el efectivo de un pago a proveedor se registra como gasto «Proveedor» + ingreso externo), y un otro ingreso en
        // efectivo se considera incluido en el papelito (suma a la meta, no al efectivo). Sus cifras reales van en `aparte`.
        $recaudoEfectivo = $sumarSi($a['recaudo'], $esEfectivo);
        $pagosEfectivo = $sumarSi($a['pagos_proveedores'], $esEfectivo);
        $otrosEfectivo = $sumarSi($mov['otro_ingreso'], $esEfectivo);
        $papelito = $sumarSi($mov['ventas_efectivo_dia'], $todo);

        $efectivo = [
            'ventas' => bcadd($sumarSi($a['ventas'], $esEfectivo), $sinDetalleEnCaja, 2),
            'ventas_papelito' => $papelito,
            'recaudo' => $porRegistro ? '0.00' : $recaudoEfectivo,
            'otros_ingresos' => $porRegistro ? '0.00' : $otrosEfectivo,
            'otros_ingresos_en_papelito' => $porRegistro ? $otrosEfectivo : '0.00',
            'ingresos_mostrador' => $sumarSi($mov['ingreso_mostrador'], $esEfectivo),
            'ingresos_externos' => $ingresosExternos,
            'devoluciones' => $devolucionesEnCaja,
            'pagos_proveedores' => $porRegistro ? '0.00' : $pagosEfectivo,
            'egresos' => $egresos['total'],
            'abonos_empleados' => $sumarSi($a['abonos_empleados'], $esEfectivo),
            'prestamos_empleados' => $sumarSi($a['prestamos_empleados'], $esEfectivo),
        ];
        $neto = '0.00';
        foreach (['ventas', 'ventas_papelito', 'recaudo', 'otros_ingresos', 'ingresos_mostrador', 'ingresos_externos', 'abonos_empleados'] as $k) {
            $neto = bcadd($neto, $efectivo[$k], 2);
        }
        foreach (['devoluciones', 'pagos_proveedores', 'egresos', 'prestamos_empleados'] as $k) {
            $neto = bcsub($neto, $efectivo[$k], 2);
        }
        $efectivo['neto'] = $neto;

        // Filas por cuenta: las activas siempre; las inactivas y "sin cuenta" solo si tienen valores.
        $ids = array_unique(array_merge(
            $cuentas->filter(fn ($c) => $c->activa)->keys()->all(),
            array_keys($a['ventas']), array_keys($a['recaudo']), array_keys($a['pagos_proveedores']),
            array_keys($mov['otro_ingreso']), array_keys($mov['ingreso_mostrador']), array_keys($mov['ventas_efectivo_dia']), array_keys($mov['ingreso_externo']), array_keys($egresosPorCuenta),
            array_keys($a['prestamos_empleados']), array_keys($a['abonos_empleados']),
        ), SORT_REGULAR);
        $filas = [];
        foreach ($ids as $id) {
            $c = $id === self::SIN_CUENTA ? null : ($cuentas[$id] ?? null);
            $fila = [
                'cuenta_pago_id' => $id === self::SIN_CUENTA ? null : (int) $id,
                'nombre' => $c?->nombre ?? 'Sin cuenta (registros anteriores)',
                'tipo' => $c?->tipo->value,
                'activa' => $c?->activa ?? false,
                'propietario_id' => $c?->propietario_id,
                'propietario' => $c?->propietario?->nombre,
                'ventas' => self::dinero($a['ventas'][$id] ?? '0'),
                'recaudo' => self::dinero($a['recaudo'][$id] ?? '0'),
                'pagos_proveedores' => self::dinero($a['pagos_proveedores'][$id] ?? '0'),
                'otros_ingresos' => self::dinero($mov['otro_ingreso'][$id] ?? '0'),
                'ingresos_mostrador' => self::dinero($mov['ingreso_mostrador'][$id] ?? '0'),
                'ventas_papelito' => self::dinero($mov['ventas_efectivo_dia'][$id] ?? '0'),
                'ingresos_externos' => self::dinero($mov['ingreso_externo'][$id] ?? '0'),
                'egresos' => self::dinero($egresosPorCuenta[$id] ?? '0'),
                'devoluciones' => '0.00',
                'abonos_empleados' => self::dinero($a['abonos_empleados'][$id] ?? '0'),
                'prestamos_empleados' => self::dinero($a['prestamos_empleados'][$id] ?? '0'),
            ];
            if ($id === $efectivoId) {
                $fila['ventas'] = bcadd($fila['ventas'], $sinDetalleEnCaja, 2);
                $fila['ventas_sin_detalle'] = $sinDetalleEnCaja;
                $fila['devoluciones'] = $devolucionesEnCaja;
                if ($porRegistro) { // S-157: lo que no entra al cajón se ve en `aparte`, no en el neto de Efectivo
                    $fila['recaudo'] = $fila['pagos_proveedores'] = $fila['otros_ingresos'] = '0.00';
                }
            }
            $fila['neto'] = bcsub(bcsub(bcsub(
                bcadd(bcadd(bcadd(bcadd(bcadd($fila['ventas'], $fila['recaudo'], 2), $fila['otros_ingresos'], 2), $fila['ingresos_mostrador'], 2), $fila['ventas_papelito'], 2), $fila['ingresos_externos'], 2),
                $fila['pagos_proveedores'], 2), $fila['egresos'], 2), $fila['devoluciones'], 2);
            $fila['neto'] = bcsub(bcadd($fila['neto'], $fila['abonos_empleados'], 2), $fila['prestamos_empleados'], 2);
            $filas[] = $fila;
        }
        usort($filas, fn ($x, $y) => [$x['cuenta_pago_id'] === null, $x['cuenta_pago_id']] <=> [$y['cuenta_pago_id'] === null, $y['cuenta_pago_id']]);

        // S-149: la devolución de una venta de contado ya cerrada resta del total del día y de la meta (no del arqueo, S-49).
        $total = bcsub(bcadd(bcadd($ventasContado, $a['ventas_credito'], 2), $otrosIngresos, 2), $a['devoluciones'], 2);

        return [
            'fecha' => $fecha,
            'cuadre_por_registro' => $porRegistro,
            'cuentas' => $filas,
            'ventas_contado' => $ventasContado,
            'ventas_sin_detalle' => $a['ventas_sin_detalle'],
            'ventas_credito' => $a['ventas_credito'],
            'devoluciones' => $a['devoluciones'],
            'recaudo_cartera' => $recaudo,
            'pagos_proveedores' => $pagos,
            'otros_ingresos' => $otrosIngresos,
            'ingresos_mostrador' => $ingresosMostrador,
            'ventas_papelito' => $papelito,
            'ingresos_externos' => $ingresosExternos,
            'prestamos_empleados' => $prestamosEmpleados,
            'abonos_empleados' => $abonosEmpleados,
            'egresos' => $egresos,
            'efectivo' => $efectivo,
            'total_ingreso_dia' => $total,
            'efectivo_neto_dia' => $neto,
            'meta_venta_diaria' => $meta,
            'faltante_meta' => bcsub($meta, $total, 2),
        ] + ($porRegistro ? [
            // S-157: informativo, fuera del cuadre del cajón: lo cobrado de cartera y lo pagado a proveedores en el día.
            'aparte' => [
                'recaudos_cartera' => ['efectivo' => $recaudoEfectivo, 'otras_cuentas' => bcsub($recaudo, $recaudoEfectivo, 2), 'total' => $recaudo],
                'pagos_proveedores' => ['efectivo' => $pagosEfectivo, 'otras_cuentas' => bcsub($pagos, $pagosEfectivo, 2), 'total' => $pagos],
            ],
        ] : []);
    }

    /** Día local de una columna timestamp (UTC en la base) con desfase fijo, sin tablas de zonas. */
    private function dia(string $columna): string
    {
        $app = Carbon::now(config('app.timezone'))->format('P');
        $local = Carbon::now(config('app.zona_local', 'America/Bogota'))->format('P');

        return "DATE(CONVERT_TZ({$columna}, '{$app}', '{$local}'))";
    }

    public static function dinero(string|int|float|null $valor): string
    {
        return bcadd(is_string($valor) ? ($valor === '' ? '0' : $valor) : number_format((float) $valor, 2, '.', ''), '0', 2);
    }
}
