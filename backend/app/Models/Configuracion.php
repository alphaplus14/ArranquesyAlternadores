<?php

namespace App\Models;

use App\Models\Concerns\Auditable;
use Illuminate\Database\Eloquent\Model;

/**
 * Parámetros del negocio que edita el administrador (RF-22: `stock_minimo_general`; S-45:
 * `dias_sin_movimiento` del panel).
 * Cada cambio queda en la auditoría (RF-11): tabla configuraciones, campo valor.
 */
class Configuracion extends Model
{
    use Auditable;

    public const STOCK_MINIMO_GENERAL = 'stock_minimo_general';

    /** S-45 e: días sin venta para considerar estancada una referencia (120 si no hay valor). */
    public const DIAS_SIN_MOVIMIENTO = 'dias_sin_movimiento';

    /** RF-25 (S-51): meta de venta diaria en pesos (config caja.meta_venta_diaria si no hay valor). */
    public const META_VENTA_DIARIA = 'meta_venta_diaria';

    /** S-98: base fija de caja (no cuenta para el cuadre; queda en el cajón). */
    public const BASE_CAJA = 'base_caja';

    /**
     * S-157 (provisional): fecha (Y-m-d, día de Bogotá) desde la cual la caja se cuadra POR REGISTRO: la venta de
     * contado deja de afectar el efectivo y las cuentas, y los ingresos se registran como movimientos. Nula =
     * desactivado. Los días anteriores se calculan como siempre.
     */
    public const CUADRE_POR_REGISTRO_DESDE = 'caja.cuadre_por_registro_desde';

    /**
     * RF-24 a RF-26 (S-164, provisional; ajusta S-51 y S-163): fecha (Y-m-d, día de Bogotá) desde la cual la meta del día es
     * «ventas reales» (ventas en efectivo restando los recaudos + ventas por cuentas + crédito) y los recaudos NO suman a nada de
     * la meta. Los días anteriores, y todos los del modo anterior al cuadre por registro, conservan su fórmula.
     */
    public const META_SIN_RECAUDOS_DESDE = 'caja.meta_sin_recaudos_desde';

    protected $table = 'configuraciones';

    protected $fillable = ['clave', 'valor'];
}
