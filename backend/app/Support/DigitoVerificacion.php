<?php

namespace App\Support;

use InvalidArgumentException;

/**
 * RF-04 / RF-20 / S-24: dígito de verificación (DV) del NIT, módulo 11 de la DIAN. Clase pura, sin
 * base de datos. Pesos de derecha a izquierda; r = suma mod 11; DV = r si r <= 1, si no 11 - r.
 */
final class DigitoVerificacion
{
    public const MIN_DIGITOS = 5;

    public const MAX_DIGITOS = 15;

    private const PESOS = [3, 7, 13, 17, 19, 23, 29, 37, 41, 43, 47, 53, 59, 67, 71];

    /** Formato de lo que se digita: dígitos, puntos, guion y espacios, con al menos un dígito. */
    public const FORMATO = '/^(?=.*\d)[\d.\-\s]+$/u';

    /** @param  string  $base  solo dígitos (1 a 15) */
    public static function calcular(string $base): int
    {
        if (! preg_match('/^\d{1,'.self::MAX_DIGITOS.'}$/', $base)) {
            throw new InvalidArgumentException('La base del NIT debe tener de 1 a 15 dígitos.');
        }

        $suma = 0;
        foreach (array_reverse(str_split($base)) as $i => $digito) {
            $suma += (int) $digito * self::PESOS[$i];
        }
        $r = $suma % 11;

        return $r <= 1 ? $r : 11 - $r;
    }

    /**
     * Separa lo digitado en base (solo dígitos) y DV pegado. El DV solo existe si el texto termina en
     * guion y un único dígito ("900.123.456-8"); si no, todo es base.
     *
     * @return array{base: string, dv: ?int}
     */
    public static function separar(string $nit): array
    {
        $nit = trim($nit);
        if (preg_match('/^(.*\d)\s*-\s*(\d)$/u', $nit, $m)) {
            return ['base' => preg_replace('/\D/', '', $m[1]), 'dv' => (int) $m[2]];
        }

        return ['base' => preg_replace('/\D/', '', $nit), 'dv' => null];
    }

    public static function baseValida(string $base): bool
    {
        return strlen($base) >= self::MIN_DIGITOS && strlen($base) <= self::MAX_DIGITOS;
    }

    /** DV calculado de un NIT tal como se guarda; null si no tiene el formato o la base no tiene 5 a 15 dígitos. */
    public static function paraNit(?string $nit): ?int
    {
        if ($nit === null || ! preg_match(self::FORMATO, $nit)) {
            return null;
        }
        $base = self::separar($nit)['base'];

        return self::baseValida($base) ? self::calcular($base) : null;
    }
}
