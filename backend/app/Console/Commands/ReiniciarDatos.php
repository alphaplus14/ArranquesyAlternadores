<?php

namespace App\Console\Commands;

use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Schema;

/**
 * S-167: deja limpia una base LOCAL de pruebas (uso único, excepción operativa a la inmutabilidad de
 * ventas, reversos, auditoría, etc.: SQL directo, los modelos y la aplicación no cambian).
 * Simulación por defecto; `--ejecutar` exige un respaldo reciente y escribir el nombre de la base.
 */
class ReiniciarDatos extends Command
{
    protected $signature = 'datos:reiniciar {--ejecutar : Borra de verdad (sin esto solo simula)}';

    protected $description = 'Vacía los datos del negocio de la base local conservando usuarios, catálogos de caja y configuración';

    public function handle(): int
    {
        if (app()->environment('production')) {
            $this->error('Se niega: APP_ENV=production.');

            return self::FAILURE;
        }

        $base = DB::getDatabaseName();
        $conservar = array_merge(config('reinicio.conservar'), config('reinicio.infraestructura'));
        $vaciar = config('reinicio.vaciar');
        $reales = collect(Schema::getTableListing(schema: $base, schemaQualified: false))->sort()->values();

        $sinClasificar = $reales->diff(array_merge($conservar, $vaciar));
        if ($sinClasificar->isNotEmpty()) {
            $this->error('Tablas sin clasificar (agréguelas a config/reinicio.php): '.$sinClasificar->implode(', '));

            return self::FAILURE;
        }

        $plan = $reales->map(fn ($t) => [
            $t,
            in_array($t, $vaciar, true) ? 'VACIAR' : 'conservar',
            DB::table($t)->count(),
        ]);
        $this->line("Base: {$base} (".config('database.connections.'.config('database.default').'.host').':'.config('database.connections.'.config('database.default').'.port').', APP_ENV='.app()->environment().')');
        $this->table(['tabla', 'acción', 'filas'], $plan);

        $respaldo = $this->respaldoReciente();
        if (! $this->option('ejecutar')) {
            $this->info('SIMULACIÓN: no se escribió nada. Respaldo reciente: '.($respaldo ?? 'NINGUNO (--ejecutar lo exigirá)'));

            return self::SUCCESS;
        }

        if ($respaldo === null) {
            $this->error('Se niega: no hay un respaldo de los últimos '.config('reinicio.minutos_respaldo').' minutos en '.config('reinicio.carpeta_respaldos').'.');

            return self::FAILURE;
        }

        if ($this->ask("Escriba el nombre exacto de la base ({$base}) para continuar") !== $base) {
            $this->error('El nombre no coincide: no se borró nada.');

            return self::FAILURE;
        }

        $conteos = [];
        try {
            DB::statement('SET FOREIGN_KEY_CHECKS=0');
            foreach ($vaciar as $tabla) {
                $conteos[$tabla] = DB::table($tabla)->count();
                DB::statement("TRUNCATE TABLE `{$tabla}`");
            }
        } finally {
            DB::statement('SET FOREIGN_KEY_CHECKS=1');
        }

        // S-180: `actividad` vuelve a empezar sus ids; un «visto hasta» alto dejaría la campana sin contar lo nuevo.
        if (Schema::hasColumn('users', 'actividad_vista_id')) {
            DB::table('users')->update(['actividad_vista_id' => null]);
        }

        Log::warning('datos:reiniciar ejecutado', [
            'quien' => get_current_user().'@'.gethostname(),
            'cuando' => now()->toDateTimeString(),
            'base' => $base,
            'respaldo' => $respaldo,
            'tablas_vaciadas' => $conteos,
        ]);
        $this->info('Listo. Tablas vaciadas: '.count($conteos).'; filas eliminadas: '.array_sum($conteos).'.');

        if (DB::getSchemaBuilder()->hasTable('referencias')) {
            $this->call('inventario:recalcular');
        }

        return self::SUCCESS;
    }

    /** Ruta del respaldo `inventario-*.sql` no vacío más reciente si es de los últimos N minutos. */
    private function respaldoReciente(): ?string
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
