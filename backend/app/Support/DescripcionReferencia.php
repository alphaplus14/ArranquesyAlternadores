<?php

namespace App\Support;

use App\Models\Categoria;

/**
 * S-108 (RF-04, RF-20; S-85): la descripción de una referencia NUEVA la completa el servidor con el
 * prefijo de su categoría; quien la crea solo escribe el vehículo o el detalle. Un solo lugar para el
 * cálculo (lo usa ReferenciaRequest en todos los caminos de alta). Al editar no se aplica.
 */
final class DescripcionReferencia
{
    /** Prefijo de la categoría: el «prefijo de descripción» que fijó el admin o, si no, su nombre; en mayúscula. */
    public static function prefijo(Categoria $categoria): string
    {
        $prefijo = trim((string) $categoria->prefijo_descripcion);

        return mb_strtoupper($prefijo !== '' ? $prefijo : trim($categoria->nombre));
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
