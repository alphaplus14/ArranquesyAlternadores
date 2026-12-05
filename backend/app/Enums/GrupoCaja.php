<?php

namespace App\Enums;

/**
 * RF-26 (S-51, S-52): grupo de una categoría de caja.
 * - vario (gasto), fijo (gasto fijo) y financiero (cuota bancaria): egresos, solo en efectivo.
 * - ingreso_externo (dinero que entra a la caja desde fuera, p. ej. CAJA GRAL): solo en efectivo y no
 *   es venta (no cuenta para la meta).
 * - otro_ingreso (torno, mantenimiento…): ingreso del negocio digitado a mano, en cualquier cuenta;
 *   sí cuenta en el total del día.
 * - ingreso_mostrador (S-157, provisional): dinero que entra por el mostrador y se registra a mano desde la
 *   vigencia del cuadre por registro, en cualquier cuenta; suma al total por cuenta y, en efectivo, al
 *   efectivo esperado, pero NO al total del día ni a la meta (las ventas ya cuentan por su escaneo).
 * - ventas_efectivo_dia (S-157): el «papelito», UN movimiento activo por día en efectivo con el total de lo que entró en efectivo
 *   por el mostrador (incluye arreglos, revisiones y cablería cobrados en efectivo); suma al saldo en caja, no a la meta.
 */
enum GrupoCaja: string
{
    case Vario = 'vario';
    case Fijo = 'fijo';
    case Financiero = 'financiero';
    case IngresoExterno = 'ingreso_externo';
    case OtroIngreso = 'otro_ingreso';
    case IngresoMostrador = 'ingreso_mostrador';
    case VentasEfectivoDia = 'ventas_efectivo_dia';

    public function esEgreso(): bool
    {
        return in_array($this, [self::Vario, self::Fijo, self::Financiero], true);
    }

    /** S-52 / S-157: todos los grupos salvo otro_ingreso e ingreso_mostrador solo admiten una cuenta de tipo efectivo. */
    public function soloEfectivo(): bool
    {
        return ! in_array($this, [self::OtroIngreso, self::IngresoMostrador], true);
    }

    public function nombre(): string
    {
        return match ($this) {
            self::Vario => 'Gasto',
            self::Fijo => 'Gasto fijo',
            self::Financiero => 'Cuota bancaria',
            self::IngresoExterno => 'Ingreso externo',
            self::OtroIngreso => 'Otro ingreso',
            self::IngresoMostrador => 'Ingreso de mostrador',
            self::VentasEfectivoDia => 'Ventas en efectivo del día',
        };
    }

    /** @return list<string> */
    public static function valores(): array
    {
        return array_column(self::cases(), 'value');
    }
}
