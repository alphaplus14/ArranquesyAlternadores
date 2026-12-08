<?php

namespace App\Support;

/**
 * S-160: nombre con que la pantalla habla de cada modelo («la venta», «el abono»…), para que ningún
 * mensaje muestre el nombre de una clase. Lo usan el 404 de un id inexistente (bootstrap/app.php)
 * y RegistroInmutableException.
 */
final class NombreModelo
{
    /** @var array<string, string> clase (sin namespace) => nombre con artículo */
    private const NOMBRES = [
        'AbonoAnulacion' => 'la anulación del abono',
        'Actividad' => 'el registro de actividad',
        'AbonoCliente' => 'el abono',
        'AjusteInventario' => 'el ajuste',
        'AjusteItem' => 'la unidad del ajuste',
        'AperturaCaja' => 'la apertura de caja',
        'AplicacionSaldoFavor' => 'la aplicación del saldo a favor',
        'Auditoria' => 'el registro de auditoría',
        'Categoria' => 'la categoría',
        'CategoriaCaja' => 'la categoría de caja',
        'CierreCaja' => 'el cierre de caja',
        'CierreReapertura' => 'la reapertura de caja',
        'Cliente' => 'el cliente',
        'CodigoUniversal' => 'el código universal',
        'Configuracion' => 'la configuración',
        'CuentaPago' => 'la cuenta',
        'Empleado' => 'el empleado',
        'Ingreso' => 'el ingreso',
        'IngresoCorreccion' => 'la corrección del ingreso',
        'IngresoItem' => 'la línea del ingreso',
        'MovimientoCaja' => 'el movimiento de caja',
        'MovimientoCajaAnulacion' => 'la anulación del movimiento de caja',
        'MovimientoEmpleado' => 'el movimiento del empleado',
        'MovimientoEmpleadoAnulacion' => 'la anulación del movimiento del empleado',
        'MovimientoInventario' => 'el movimiento',
        'PagoAnulacion' => 'la anulación del pago',
        'PagoProveedor' => 'el pago',
        'Propietario' => 'el dueño',
        'Proveedor' => 'el proveedor',
        'RecaudoDocumento' => 'el recaudo',
        'RecaudoDocumentoAnulacion' => 'la anulación del recaudo',
        'ReciboAbono' => 'el recibo',
        'ReciboAnulacion' => 'la anulación del recibo',
        'Referencia' => 'la referencia',
        'Reverso' => 'el reverso',
        'ReversoItem' => 'el reverso',
        'Unidad' => 'la unidad',
        'User' => 'el usuario',
        'Venta' => 'la venta',
        'VentaItem' => 'el ítem de la venta',
        'VentaPago' => 'el pago de la venta',
    ];

    /** «la venta», «el abono»…; «el registro» si la clase no tiene nombre propio. */
    public static function conArticulo(string $clase): string
    {
        return self::NOMBRES[class_basename($clase)] ?? 'el registro';
    }

    /** «esta venta», «este abono»…, y si el nombre es femenino (para concordar el resto de la frase). */
    public static function demostrativo(string $clase): array
    {
        [$articulo, $resto] = explode(' ', self::conArticulo($clase), 2);
        $femenino = $articulo === 'la';

        return [($femenino ? 'esta ' : 'este ').$resto, $femenino];
    }
}
