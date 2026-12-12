<?php

namespace App\Console\Commands;

use App\Console\Concerns\ExigeCargaDeliberada;
use App\Services\ImportacionCarteraService;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\Log;
use InvalidArgumentException;

/**
 * S-169 (provisional): carga de PRUEBA de la cartera de Contapyme (corte 30-nov-2026) desde dos CSV. Simulación por
 * defecto. S-184: para escribir exige respaldo reciente, el nombre de la base (--confirmar-base), --forzar en producción y
 * que no haya ya en el sistema lo mismo registrado a mano (--permitir-existentes). No registra abonos, pagos ni movimientos de caja; no toca inventario; no imprime datos personales.
 */
class ImportarCartera extends Command
{
    use ExigeCargaDeliberada;

    /** Cifras del corte a cuadrar (documentos, pesos). Las de proveedores son las del archivo, redondeadas al peso por documento. */
    private const CUADRE = ['clientes' => [120, '40197998'], 'proveedores' => [150, '292996160']];

    protected $signature = 'cartera:importar {clientes : CSV de cartera de clientes} {proveedores : CSV de cartera de proveedores} {--ejecutar : Escribe de verdad (sin esto solo simula)} {--usuario-id= : Administrador que firma la carga (por defecto, el primero)} {--confirmar-base= : Nombre de la base, para escribir sin interacción (S-184)} {--forzar : Permite escribir en la base de producción (S-184)} {--permitir-existentes : Carga aunque ya haya documentos de esos terceros registrados a mano (S-184)}';

    protected $description = 'Carga de prueba de la cartera de clientes y proveedores desde CSV (simulación por defecto)';

    public function handle(ImportacionCarteraService $servicio): int
    {
        $ruta = fn (string $a) => is_file($a) ? $a : storage_path('app/private/importacion/'.$a);
        try {
            $clientes = $servicio->leer($ruta($this->argument('clientes')));
            $proveedores = $servicio->leer($ruta($this->argument('proveedores')));
            $usuario = $servicio->usuario($this->option('usuario-id') ? (int) $this->option('usuario-id') : null);
        } catch (InvalidArgumentException $e) {
            $this->error($e->getMessage());

            return self::FAILURE;
        }

        $ejecutar = (bool) $this->option('ejecutar');
        if (! $this->frenosDeCarga($ejecutar)) {
            return self::FAILURE;
        }

        // B-05: lo que ya está en el sistema y esta carga sumaría otra vez.
        $duplicadas = $servicio->posiblesDuplicadas($clientes, $proveedores);
        if ($duplicadas !== []) {
            $this->newLine();
            $this->warn('POSIBLES DUPLICADAS ('.count($duplicadas).'): documentos de estos terceros ya registrados en el sistema que no vienen de una carga anterior.');
            $this->table(['lado', 'código', 'nombre', 'documento', 'valor pendiente ($)'], array_map(
                fn ($d) => [$d['lado'] === 'clientes' ? 'cliente' : 'proveedor', $d['codigo'], $d['nombre'], $d['documento'], $this->pesos($d['valor'])],
                $duplicadas,
            ));
            if ($ejecutar && ! $this->option('permitir-existentes')) {
                $this->error('Se niega: la deuda de esos documentos quedaría contada dos veces. Revíselos (o vacíe la base de pruebas con datos:reiniciar antes de cargar). Si de verdad deben convivir, repita con --permitir-existentes.');

                return self::FAILURE;
            }
            $ejecutar && $this->warn('Se sigue por --permitir-existentes: revise el cuadre al terminar.');
        }

        $r = $servicio->importar($clientes, $proveedores, $ejecutar, $usuario);

        $this->info($ejecutar ? 'EJECUCIÓN' : 'SIMULACIÓN: no se escribió nada.');
        $this->line('Firma: usuario #'.$usuario->id);
        foreach (['clientes', 'proveedores'] as $lado) {
            $x = $r[$lado];
            $this->newLine();
            $this->line('<options=bold>'.strtoupper($lado).'</>');
            $this->table(['concepto', 'valor'], [
                ['documentos leídos', $x['leidos']],
                ['terceros', $x['terceros']],
                [$ejecutar ? 'documentos cargados' : 'documentos que entrarían', $x['cargados']],
                ['ya existen', $x['existentes']],
                ['con error', count($x['errores'])],
                [$ejecutar ? 'terceros creados' : 'terceros que se crearían', count($x['terceros_creados'])],
                ['total del archivo ($)', $this->pesos($x['total_archivo'])],
                [$ejecutar ? 'total cargado ($)' : 'total que entraría ($)', $this->pesos($x['total_a_cargar'])],
            ]);
            [$docs, $total] = self::CUADRE[$lado];
            $cuadra = $x['leidos'] === $docs && bccomp($x['total_archivo'], $total, 0) === 0 && bccomp($x['total_archivo'], $total, 2) === 0;
            $this->line("CUADRE {$lado}: esperado {$docs} documentos / $ ".$this->pesos($total).' → '.($cuadra ? 'CUADRA' : 'NO CUADRA (diferencia $ '.$this->pesos(bcsub($x['total_archivo'], $total, 2)).')'));
            $this->lista("{$lado}: terceros ".($ejecutar ? 'creados' : 'que se crearían'), $x['terceros_creados']);
            $this->lista("{$lado}: con error", $x['errores'], 'motivo');
        }

        Log::info('cartera:importar', ['ejecutar' => $ejecutar, 'usuario' => $usuario->id,
            'clientes' => $r['clientes']['cargados'], 'proveedores' => $r['proveedores']['cargados'],
            'existentes' => $r['clientes']['existentes'] + $r['proveedores']['existentes'],
            'errores' => count($r['clientes']['errores']) + count($r['proveedores']['errores'])]);

        return self::SUCCESS;
    }

    private function pesos(string $valor): string
    {
        return number_format((float) $valor, str_contains($valor, '.') && bccomp($valor, bcadd($valor, '0', 0), 2) !== 0 ? 2 : 0, ',', '.');
    }

    /** @param  list<array<string, string>>  $items */
    private function lista(string $titulo, array $items, ?string $extra = null): void
    {
        $this->line("  {$titulo} (".count($items).')');
        foreach ($items as $i) {
            $this->line("    {$i['codigo']}  {$i['nombre']}".($extra ? "  [{$i[$extra]}]" : ''));
        }
    }
}
