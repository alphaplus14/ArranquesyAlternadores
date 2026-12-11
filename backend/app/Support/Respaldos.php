<?php

namespace App\Support;

/**
 * S-167 / S-184: búsqueda del respaldo reciente que exigen `datos:reiniciar`, `terceros:importar` y `cartera:importar`
 * antes de escribir. Un solo mecanismo: carpeta y antigüedad máxima en `config/reinicio.php`.
 */
final class Respaldos
{
    /** Ruta del respaldo `inventario-*.sql` no vacío más reciente si es de los últimos N minutos. */
    public static function reciente(): ?string
    {
        $limite = now()->subMinutes((int) config('reinicio.minutos_respaldo'))->getTimestamp();
        $mejor = null;
        foreach (glob(rtrim(config('reinicio.carpeta_respaldos'), '/\\').DIRECTORY_SEPARATOR.'inventario-*.sql') ?: [] as $archivo) {
            if (filesize($archivo) > 0 && filemtime($archivo) >= $limite && ($mejor === null || filemtime($archivo) > filemtime($mejor))) {
                $mejor = $archivo;
            }
        }

        return $mejor;
    }
}
