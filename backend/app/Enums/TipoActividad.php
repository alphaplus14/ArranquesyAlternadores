<?php

namespace App\Enums;

/** S-168: de qué parte del negocio es un evento de actividad (filtro de la pantalla Actividad del admin). */
enum TipoActividad: string
{
    case Venta = 'venta';
    case Devolucion = 'devolucion';
    case Cartera = 'cartera';
    case Proveedores = 'proveedores';
    case Compras = 'compras';
    case Inventario = 'inventario';
    case Caja = 'caja';
    case Empleados = 'empleados';
    case Catalogo = 'catalogo';
    case Usuarios = 'usuarios';
    case Configuracion = 'configuracion';

    /** @return list<string> */
    public static function valores(): array
    {
        return array_column(self::cases(), 'value');
    }
}
