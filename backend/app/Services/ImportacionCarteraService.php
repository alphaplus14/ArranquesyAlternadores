<?php

namespace App\Services;

use App\Enums\Rol;
use App\Exceptions\ReglaInventarioException;
use App\Models\Cliente;
use App\Models\Ingreso;
use App\Models\Proveedor;
use App\Models\User;
use App\Models\Venta;
use App\Support\DigitoVerificacion;
use Illuminate\Support\Facades\DB;
use InvalidArgumentException;

/**
 * S-169 (provisional): carga de prueba de la cartera de Contapyme con corte al 30-nov-2026. Solo lee archivos (no es una
 * integración). Cada documento ya viene neto (solo lo pendiente): clientes → `VentaService::registrarSaldoCargado` (valor =
 * saldo pendiente) y proveedores → `IngresoService::registrarSaldoInicial` (saldo redondeado al peso: un pendiente con
 * centavos no se paga exacto en pesos enteros). No registra abonos, pagos ni movimientos de caja y no toca inventario.
 * Crea el cliente o proveedor si falta (mismas validaciones y DV de S-111). Idempotente por (tercero, tipo, número).
 * Los informes llevan solo código, nombre y cifras.
 */
class ImportacionCarteraService
{
    public const LOTE = 200;

    public function __construct(
        private readonly ImportacionTercerosService $terceros,
        private readonly VentaService $ventas,
        private readonly IngresoService $ingresos,
    ) {}

    /** @return list<array{codigo: string, nombre: string, numero: string, fecha: string, original: string, saldo: string}> */
    public function leer(string $ruta): array
    {
        if (! is_file($ruta) || ! is_readable($ruta)) {
            throw new InvalidArgumentException('No se encuentra el archivo de cartera.');
        }
        $texto = (string) file_get_contents($ruta);
        if (! mb_check_encoding($texto, 'UTF-8')) {
            throw new InvalidArgumentException('El archivo no está en UTF-8.');
        }
        $flujo = fopen('php://memory', 'r+');
        fwrite($flujo, preg_replace('/^\xEF\xBB\xBF/', '', $texto));
        rewind($flujo);

        $cab = fgetcsv($flujo, 0, ',', '"', '');
        $idx = is_array($cab) ? array_flip(array_map('trim', $cab)) : [];
        foreach (['tercero_codigo', 'tercero_nombre', 'numero_documento', 'fecha_documento', 'valor_original', 'saldo_pendiente'] as $columna) {
            if (! isset($idx[$columna])) {
                throw new InvalidArgumentException("Falta la columna «{$columna}».");
            }
        }
        $filas = [];
        while (($c = fgetcsv($flujo, 0, ',', '"', '')) !== false) {
            if ($c === [null]) {
                continue;
            }
            $filas[] = [
                'codigo' => trim((string) $c[$idx['tercero_codigo']]),
                'nombre' => $this->terceros->limpiarNombre((string) $c[$idx['tercero_nombre']]),
                'numero' => trim((string) $c[$idx['numero_documento']]),
                'fecha' => trim((string) $c[$idx['fecha_documento']]),
                'original' => trim((string) $c[$idx['valor_original']]),
                'saldo' => trim((string) $c[$idx['saldo_pendiente']]),
            ];
        }
        fclose($flujo);

        return $filas;
    }

    /** Usuario que firma la carga: el admin indicado o, si no, el primero. */
    public function usuario(?int $id = null): User
    {
        $usuario = $id ? User::query()->find($id) : User::query()->where('rol', Rol::Admin->value)->orderBy('id')->first();
        if (! $usuario) {
            throw new InvalidArgumentException('No hay un usuario admin para firmar la carga.');
        }

        return $usuario;
    }

    /** Pesos enteros (mitad hacia arriba) de un valor positivo con hasta 2 decimales. */
    public static function alPeso(string $valor): string
    {
        return bcadd(bcadd($valor, '0.5', 2), '0', 0);
    }

    /**
     * @param  list<array<string, string>>  $clientes
     * @param  list<array<string, string>>  $proveedores
     * @return array<string, mixed>
     */
    public function importar(array $clientes, array $proveedores, bool $ejecutar, User $usuario): array
    {
        $lado = fn () => ['leidos' => 0, 'cargados' => 0, 'existentes' => 0, 'errores' => [], 'terceros_creados' => [],
            'total_archivo' => '0', 'total_a_cargar' => '0', 'terceros' => 0];
        $informe = ['clientes' => $lado(), 'proveedores' => $lado()];

        $this->lado('clientes', $clientes, $ejecutar, $usuario, $informe);
        $this->lado('proveedores', $proveedores, $ejecutar, $usuario, $informe);

        return $informe;
    }

    private function lado(string $lado, array $filas, bool $ejecutar, User $usuario, array &$informe): void
    {
        $r = &$informe[$lado];
        $r['leidos'] = count($filas);
        $r['terceros'] = count(array_unique(array_column($filas, 'codigo')));
        $ids = [];       // codigo => id del tercero (existente o recién creado)
        $malos = [];     // codigo => motivo (tercero que no se puede crear)
        $vistos = [];

        foreach (array_chunk($filas, self::LOTE) as $lote) {
            $paso = function () use ($lado, $lote, $ejecutar, $usuario, &$r, &$ids, &$malos, &$vistos) {
                foreach ($lote as $fila) {
                    $item = ['codigo' => $fila['codigo'], 'nombre' => $fila['nombre']];
                    $valor = $lado === 'clientes' ? $fila['saldo'] : (is_numeric($fila['saldo']) ? self::alPeso($fila['saldo']) : $fila['saldo']);
                    if (! is_numeric($fila['saldo']) || bccomp($fila['saldo'], '0', 2) <= 0 || ! preg_match('/^\d{4}-\d{2}-\d{2}$/', $fila['fecha']) || $fila['numero'] === '' || $fila['codigo'] === '') {
                        $r['errores'][] = $item + ['numero' => $fila['numero'], 'motivo' => 'Fila inválida: valor, fecha, número o código.'];

                        continue;
                    }
                    $r['total_archivo'] = bcadd($r['total_archivo'], $valor, 2);
                    $clave = $fila['codigo'].'|'.$fila['numero'];
                    if (isset($vistos[$clave])) {
                        $r['existentes']++;

                        continue;
                    }
                    $vistos[$clave] = true;

                    if (! array_key_exists($fila['codigo'], $ids) && ! isset($malos[$fila['codigo']])) {
                        [$id, $motivo, $creado] = $lado === 'clientes' ? $this->asegurarCliente($fila, $ejecutar) : $this->asegurarProveedor($fila, $ejecutar);
                        if ($motivo !== null) {
                            $malos[$fila['codigo']] = $motivo;
                        } else {
                            $ids[$fila['codigo']] = $id;
                            if ($creado) {
                                $r['terceros_creados'][] = $item;
                            }
                        }
                    }
                    if (isset($malos[$fila['codigo']])) {
                        $r['errores'][] = $item + ['numero' => $fila['numero'], 'motivo' => $malos[$fila['codigo']]];

                        continue;
                    }

                    $id = $ids[$fila['codigo']];
                    if ($id !== null && $this->yaExiste($lado, $id, $fila['numero'])) {
                        $r['existentes']++;

                        continue;
                    }
                    try {
                        if ($ejecutar) {
                            $lado === 'clientes'
                                ? $this->ventas->registrarSaldoCargado($id, $fila['numero'], $fila['fecha'], $valor, $usuario)
                                : $this->ingresos->registrarSaldoInicial($id, $fila['numero'], $fila['fecha'], $valor, $usuario);
                        }
                    } catch (ReglaInventarioException $e) {
                        $r['errores'][] = $item + ['numero' => $fila['numero'], 'motivo' => $e->getMessage()];

                        continue;
                    }
                    $r['cargados']++;
                    $r['total_a_cargar'] = bcadd($r['total_a_cargar'], $valor, 2);
                }
            };
            $ejecutar ? DB::transaction($paso) : $paso();
        }
    }

    private function yaExiste(string $lado, int $tercero, string $numero): bool
    {
        return $lado === 'clientes'
            ? Venta::query()->where('cliente_id', $tercero)->where('forma_pago', 'credito')->where('tipo_documento', 'factura')
                ->where('factura_contapyme', $numero)->whereDoesntHave('reversos')->exists()
            : Ingreso::query()->where('proveedor_id', $tercero)->where('tipo', 'factura')
                ->where('numero_documento', Ingreso::normalizarNumero($numero))->exists();
    }

    /** @return array{0: ?int, 1: ?string, 2: bool} id, motivo de error, si se creó (o se crearía) */
    private function asegurarCliente(array $fila, bool $ejecutar): array
    {
        $existente = Cliente::query()->where('documento', $fila['codigo'])->first();
        if ($existente) {
            return [$existente->id, null, false];
        }
        if (mb_strlen($fila['codigo']) > 30 || mb_strlen($fila['nombre']) > 150 || $fila['nombre'] === '') {
            return [null, 'Cliente: documento (máx. 30) o nombre (máx. 150) no válido.', false];
        }

        return [$ejecutar ? Cliente::create(['nombre' => $fila['nombre'], 'documento' => $fila['codigo']])->id : null, null, true];
    }

    private function asegurarProveedor(array $fila, bool $ejecutar): array
    {
        $base = DigitoVerificacion::separar($fila['codigo'])['base'];
        $candidatos = [Proveedor::normalizarNit($fila['codigo'])];
        if (DigitoVerificacion::baseValida($base)) {
            $candidatos = array_unique([...$candidatos, $base, $base.DigitoVerificacion::calcular($base)]);
        }
        $existente = Proveedor::query()->whereNotNull('nit')
            ->whereRaw("LOWER(REPLACE(REPLACE(REPLACE(nit, '.', ''), '-', ''), ' ', '')) IN (".implode(',', array_fill(0, count($candidatos), '?')).')', array_values($candidatos))
            ->first();
        if ($existente) {
            return [$existente->id, null, false];
        }
        if (($motivo = $this->terceros->errorDeNit($fila['codigo'])) !== null) {
            return [null, $motivo, false];
        }
        if ($fila['nombre'] === '' || mb_strlen($fila['nombre']) > 150 || Proveedor::query()->where('nombre', $fila['nombre'])->exists()) {
            return [null, 'Ya existe un proveedor con ese nombre (o el nombre no es válido).', false];
        }

        return [$ejecutar ? Proveedor::create(['nombre' => $fila['nombre'], 'nit' => $fila['codigo']])->id : null, null, true];
    }
}
