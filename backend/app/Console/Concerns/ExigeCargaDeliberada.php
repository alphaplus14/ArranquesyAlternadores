<?php

namespace App\Console\Concerns;

use App\Support\Respaldos;
use Illuminate\Support\Facades\DB;

/**
 * S-184: frenos de las cargas desde Contapyme (`terceros:importar`, `cartera:importar`). No impiden la carga real
 * legítima: obligan a hacerla a propósito. Para ESCRIBIR (`--ejecutar`) exigen, en este orden: `--forzar` si la base es de
 * producción, un respaldo reciente (el mismo mecanismo de `datos:reiniciar`) y el nombre exacto de la base, escrito a mano o
 * con `--confirmar-base=<nombre>` cuando no hay interacción. La simulación nunca escribe y solo informa el estado de los frenos.
 * El comando que lo usa declara las opciones `--confirmar-base=` y `--forzar`.
 */
trait ExigeCargaDeliberada
{
    /** true si puede escribir; si no, ya dejó dicho por qué (nada se escribió). */
    protected function frenosDeCarga(bool $ejecutar): bool
    {
        $base = DB::getDatabaseName();
        $produccion = app()->environment('production');
        $respaldo = Respaldos::reciente();
        $conexion = config('database.connections.'.config('database.default'));

        $this->line("Base: {$base} ({$conexion['host']}:{$conexion['port']})".($produccion ? ' — ES LA BASE DE PRODUCCIÓN' : ''));

        if (! $ejecutar) {
            $this->line('Respaldo reciente: '.($respaldo ?? 'NINGUNO (para escribir hará falta uno de los últimos '.config('reinicio.minutos_respaldo').' minutos)'));
            if ($produccion) {
                $this->warn('Para escribir en producción hará falta, además, la opción --forzar.');
            }

            return true;
        }

        if ($produccion && ! $this->option('forzar')) {
            $this->error('Se niega: esta es la base de PRODUCCIÓN. Si de verdad quiere escribir aquí, repita el comando con --forzar.');

            return false;
        }

        if ($respaldo === null) {
            $this->error('Se niega: no hay un respaldo de los últimos '.config('reinicio.minutos_respaldo').' minutos en '.config('reinicio.carpeta_respaldos').'. Haga el respaldo y repita el comando.');

            return false;
        }

        $escrito = (string) $this->option('confirmar-base');
        if ($escrito === '') {
            if (! $this->input->isInteractive()) {
                $this->error("Se niega: sin interacción hay que confirmar la base con --confirmar-base={$base}.");

                return false;
            }
            $escrito = (string) $this->ask("Escriba el nombre exacto de la base ({$base}) para continuar");
        }
        if ($escrito !== $base) {
            $this->error('El nombre de la base no coincide: no se escribió nada.');

            return false;
        }

        $this->line("Respaldo: {$respaldo}");
        if ($produccion) {
            $this->warn('ATENCIÓN: se escribe en la base de PRODUCCIÓN (--forzar).');
        }

        return true;
    }
}
