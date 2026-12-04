<?php

namespace App\Support;

/**
 * S-147 (RF-29, RF-30): la ÚNICA definición de «variación» del comparativo del contable. (A − B) / |B| con bcmath: la
 * diferencia se redondea al peso (TotalesIngreso::redondearAlPeso) y el porcentaje a 1 decimal. No juzga si subir es
 * bueno o malo; solo describe. Estados:
 *  - normal: B tiene datos y es distinto de 0 → absoluta y porcentaje.
 *  - nuevo: B tiene datos y es 0, A > 0 → absoluta, sin porcentaje.
 *  - sin_base: B tiene datos y es 0, A = 0 → absoluta 0, sin porcentaje («—»).
 *  - sin_datos: el período B no tiene datos (anterior al primer registro del sistema) → todo nulo.
 */
final class VariacionComparativa
{
    private const ESCALA = 2;

    /** @return array{absoluta: ?string, porcentaje: ?float, estado: string} */
    public static function calcular(string|int|float $a, string|int|float|null $b, bool $bConDatos): array
    {
        $a = bcadd((string) $a, '0', self::ESCALA);
        if (! $bConDatos || $b === null) {
            return ['absoluta' => null, 'porcentaje' => null, 'estado' => 'sin_datos'];
        }
        $b = bcadd((string) $b, '0', self::ESCALA);

        if (bccomp($b, '0', self::ESCALA) === 0) {
            return bccomp($a, '0', self::ESCALA) > 0
                ? ['absoluta' => TotalesIngreso::redondearAlPeso($a), 'porcentaje' => null, 'estado' => 'nuevo']
                : ['absoluta' => '0.00', 'porcentaje' => null, 'estado' => 'sin_base'];
        }

        $diferencia = bcsub($a, $b, self::ESCALA);
        $cociente = bcdiv(bcmul($diferencia, '100', 6), ltrim($b, '-'), 6);
        // Redondeo del porcentaje a 1 decimal, mitad hacia fuera de cero, sin pasar por float.
        $porcentaje = bcadd($cociente, bccomp($cociente, '0', 6) >= 0 ? '0.05' : '-0.05', 1);

        return ['absoluta' => TotalesIngreso::redondearAlPeso($diferencia), 'porcentaje' => (float) $porcentaje, 'estado' => 'normal'];
    }
}
