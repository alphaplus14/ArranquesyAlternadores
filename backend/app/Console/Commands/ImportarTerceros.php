<?php

namespace App\Console\Commands;

use App\Console\Concerns\ExigeCargaDeliberada;
use App\Services\ImportacionCarteraService;
use App\Services\ImportacionTercerosService;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\Log;
use InvalidArgumentException;

/**
 * S-168: carga única de clientes y proveedores desde un CSV exportado de Contapyme. Simulación por defecto.
 * No imprime ni registra datos personales: solo conteos y, cuando hace falta, código y nombre.
 * S-184: para escribir exige respaldo reciente, el nombre de la base (--confirmar-base) y, en producción, --forzar.
 */
class ImportarTerceros extends Command
{
    use ExigeCargaDeliberada;

    protected $signature = 'terceros:importar {archivo : Ruta del CSV (o nombre dentro de storage/app/private/importacion)} {--ejecutar : Escribe de verdad (sin esto solo simula)} {--excluir= : Códigos separados por coma que no se cargan} {--cartera-proveedores= : CSV de cartera de proveedores: sus terceros entran siempre como proveedores (S-169)} {--usuario-id= : Administrador que firma la carga (por defecto, el primero)} {--confirmar-base= : Nombre de la base, para escribir sin interacción (S-184)} {--forzar : Permite escribir en la base de producción (S-184)}';

    protected $description = 'Carga clientes y proveedores desde un CSV de Contapyme (simulación por defecto)';

    public function handle(ImportacionTercerosService $servicio): int
    {
        $ruta = $this->argument('archivo');
        if (! is_file($ruta)) {
            $ruta = storage_path('app/private/importacion/'.$ruta);
        }

        try {
            $filas = $servicio->leer($ruta);
        } catch (InvalidArgumentException $e) {
            $this->error($e->getMessage());

            return self::FAILURE;
        }

        $ejecutar = (bool) $this->option('ejecutar');
        if (! $this->frenosDeCarga($ejecutar)) {
            return self::FAILURE;
        }
        $usuario = null;
        if ($ejecutar) {
            try {
                $usuario = app(ImportacionCarteraService::class)->usuario($this->option('usuario-id') ? (int) $this->option('usuario-id') : null);
            } catch (InvalidArgumentException $e) {
                $this->error($e->getMessage());

                return self::FAILURE;
            }
        }
        $excluir = array_filter(array_map('trim', explode(',', (string) $this->option('excluir'))), fn ($c) => $c !== '');
        $conSaldo = [];
        if ($this->option('cartera-proveedores')) {
            $archivoCartera = (string) $this->option('cartera-proveedores');
            $conSaldo = array_values(array_unique(array_column(app(ImportacionCarteraService::class)->leer(is_file($archivoCartera) ? $archivoCartera : storage_path('app/private/importacion/'.$archivoCartera)), 'codigo')));
        }
        $r = $servicio->importar($filas, $ejecutar, $excluir, $conSaldo, $usuario);

        $this->info($ejecutar ? 'EJECUCIÓN' : 'SIMULACIÓN: no se escribió nada.');
        $this->table(['concepto', 'filas'], [
            ['leídas', $r['leidas']],
            [$ejecutar ? 'cargadas como clientes' : 'se cargarían como clientes', $r['clientes_cargados']],
            [$ejecutar ? 'cargadas como proveedores' : 'se cargarían como proveedores', $r['proveedores_cargados']],
            ['clientes que ya existen', $r['clientes_existentes']],
            ['proveedores que ya existen', $r['proveedores_existentes']],
            ['omitidas por tipo', count($r['omitidas_por_tipo'])],
            ['proveedores excluidos (sugeridos)', count($r['excluidas_sugeridas'])],
            ['excluidas con --excluir', count($r['excluidas_manual'])],
            ['con error', count($r['errores'])],
        ]);

        $this->lista('Proveedores EXCLUIDOS (sugeridos por nombre)', $r['excluidas_sugeridas']);
        $this->lista('Proveedores que SÍ entrarían', $r['proveedores_candidatos']);
        $this->lista('Clientes que combinan Empleado u Otro tercero (revisar)', $r['revision_cliente_mixto'], 'tipo');
        $this->lista('Omitidas por tipo (no se cargan)', $r['omitidas_por_tipo'], 'tipo');
        $this->lista('Excluidas con --excluir', $r['excluidas_manual']);
        $this->lista('Con error', $r['errores'], 'motivo');

        Log::info('terceros:importar', [
            'ejecutar' => $ejecutar,
            'leidas' => $r['leidas'],
            'clientes' => $r['clientes_cargados'],
            'proveedores' => $r['proveedores_cargados'],
            'existentes' => $r['clientes_existentes'] + $r['proveedores_existentes'],
            'errores' => count($r['errores']),
        ]);

        return self::SUCCESS;
    }

    /** @param  list<array<string, string>>  $items */
    private function lista(string $titulo, array $items, ?string $extra = null): void
    {
        $this->newLine();
        $this->line("<options=bold>{$titulo} (".count($items).')</>');
        foreach ($items as $i) {
            $this->line("  {$i['codigo']}  {$i['nombre']}".($extra ? "  [{$i[$extra]}]" : ''));
        }
    }
}
