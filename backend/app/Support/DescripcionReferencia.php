<?php

namespace App\Support;

use App\Models\Categoria;

/**
 * S-108 / S-123 (RF-01, RF-04, RF-20; S-85): la descripción de una referencia NUEVA la completa el servidor con el
 * nombre del producto de su categoría (sin él, no hay prefijo); quien la crea solo escribe el vehículo o el detalle. Un solo lugar para el
 * cálculo (lo usa ReferenciaRequest en todos los caminos de alta). Al editar no se aplica.
 */
final class DescripcionReferencia
{
    /** Prefijo de la categoría: su nombre del producto (S-123) en mayúscula; '' si no lo tiene (la descripción no lleva prefijo). */
    public static function prefijo(Categoria $categoria): string
    {
        return mb_strtoupper(trim((string) $categoria->nombre_producto));
    }

    /** Nombre del producto tal como se guarda: mayúscula, recortado y sin espacios repetidos; null si queda vacío. */
    public static function normalizarNombreProducto(mixed $valor): mixed
    {
        if (! is_string($valor)) {
            return $valor;
        }
        $limpio = mb_strtoupper(trim((string) preg_replace('/\s+/u', ' ', $valor)));

        return $limpio === '' ? null : $limpio;
    }

    /**
     * `PREFIJO + ' ' + lo escrito`, en mayúscula y recortada. Si lo escrito ya empieza por el prefijo (como palabra
     * completa, sin distinguir mayúsculas) no se vuelve a anteponer. $escrita puede venir vacía: queda solo el prefijo.
     */
    public static function componer(string $prefijo, string $escrita): string
    {
        $escrita = mb_strtoupper(trim($escrita));
        if ($escrita === '') {
            return $prefijo;
        }
        if ($escrita === $prefijo || str_starts_with($escrita, $prefijo.' ')) {
            return $escrita;
        }

        return $prefijo.' '.$escrita;
    }

    /** ¿La descripción final es solo el prefijo (no se agregó el vehículo ni el detalle)? */
    public static function sinDetalle(string $prefijo, string $final): bool
    {
        return trim($final) === $prefijo;
    }
}
