<?php

namespace App\Services;

use App\Models\Cliente;
use App\Models\Proveedor;
use App\Models\User;
use App\Support\DigitoVerificacion;
use Illuminate\Support\Facades\DB;
use InvalidArgumentException;

/**
 * S-168: carga única de terceros exportados de Contapyme (archivo CSV). NO es una integración: solo lee un
 * archivo. Clientes = toda fila cuyo tipo contenga «Cliente»; proveedores = solo tipo exactamente «Proveedor»
 * (menos terceros de nómina, financieros o públicos). El documento (cliente) y el NIT (proveedor) son la llave:
 * lo que ya existe no se duplica ni se sobrescribe. Escribe con los mismos modelos y reglas que la creación
 * manual (ClienteRequest / ProveedorRequest), así que Proveedor audita su creación y calcula su DV (S-111).
 * Guarda los datos de contacto (migración 2026_12_25_000100) pero los informes llevan solo código y nombre.
 */
class ImportacionTercerosService
{
    public const LOTE = 200;

    public function __construct(private readonly EventosActividad $eventos) {}

    /** Palabras sueltas (con límite de palabra) que sugieren un tercero no comercial. */
    private const SIGLAS = ['afp', 'eps', 'arl', 'ips', 'dian', 'sena', 'icbf'];

    /** Frases (sin tildes, en minúscula) que sugieren un tercero de nómina, financiero o público. */
    private const FRASES = [
        'fondo de pensiones', 'fondo de cesantias', 'fondo nacional del ahorro', 'porvenir', 'colfondos',
        'proteccion', 'pensiones', 'cesantias', 'banco', 'municipio', 'alcaldia', 'gobernacion',
        'secretaria de', 'caja de compensacion', 'comfama', 'comfenalco', 'compensar', 'cafam',
        'energia', 'acueducto', 'alcantarillado', 'empresas publicas', 'superintendencia', 'seguridad social',
        'salud', 'seguros', 'aseguradora', 'gas natural',
    ];

    /** Encabezados esperados (normalizados) → clave interna. */
    private const COLUMNAS = [
        'codigo' => 'codigo',
        'nombre o razon social' => 'nombre',
        'tipo de tercero' => 'tipo',
        'celular' => 'celular',
        'telefono' => 'telefono',
        'correo principal' => 'correo',
        'departamento (estado)' => 'departamento',
        'ciudad (municipio)' => 'ciudad',
        'direccion' => 'direccion',
    ];

    /**
     * Lee el CSV (UTF-8, coma o punto y coma). Conserva código, nombre, tipo, teléfono y los datos de contacto
     * (correo, departamento, ciudad, dirección) solo para guardarlos: nunca salen en un informe.
     *
     * @return list<array{codigo: string, nombre: string, tipo: string, telefono: ?string, correo: ?string, departamento: ?string, ciudad: ?string, direccion: ?string}>
     */
    public function leer(string $ruta): array
    {
        if (! is_file($ruta) || ! is_readable($ruta)) {
            throw new InvalidArgumentException('No se encuentra el archivo.');
        }
        $texto = file_get_contents($ruta);
        if (! mb_check_encoding($texto, 'UTF-8')) {
            throw new InvalidArgumentException('El archivo no está en UTF-8: expórtelo como «CSV UTF-8».');
        }
        $texto = preg_replace('/^\xEF\xBB\xBF/', '', $texto);

        $primera = strtok($texto, "\r\n") ?: '';
        $delimitador = substr_count($primera, ';') > substr_count($primera, ',') ? ';' : ',';

        $flujo = fopen('php://memory', 'r+');
        fwrite($flujo, $texto);
        rewind($flujo);

        $indices = null;
        $filas = [];
        while (($campos = fgetcsv($flujo, 0, $delimitador, '"', '')) !== false) {
            if ($campos === [null]) {
                continue;
            }
            if ($indices === null) {
                $indices = $this->indicesDeEncabezado($campos);

                continue;
            }
            $dato = fn (string $clave) => isset($indices[$clave]) ? trim((string) ($campos[$indices[$clave]] ?? '')) : '';
            $celular = $dato('celular');
            $telefono = $dato('telefono');
            $filas[] = [
                'codigo' => $dato('codigo'),
                'nombre' => $this->limpiarNombre($dato('nombre')),
                'tipo' => $dato('tipo'),
                'telefono' => $celular !== '' ? $celular : ($telefono !== '' ? $telefono : null),
                'correo' => $this->opcional($dato('correo'), 190),
                'departamento' => $this->opcional($dato('departamento'), 100),
                'ciudad' => $this->opcional($dato('ciudad'), 100),
                'direccion' => $this->opcional($dato('direccion'), 255),
            ];
        }
        fclose($flujo);

        return $filas;
    }

    /**
     * Clasifica y, si $ejecutar, escribe. Devuelve conteos y listas (código y nombre) sin datos personales.
     *
     * @param  list<array{codigo: string, nombre: string, tipo: string, telefono: ?string}>  $filas
     * @param  list<string>  $excluir  códigos que no se cargan de ninguna forma (ajuste del usuario)
     */
    public function importar(array $filas, bool $ejecutar, array $excluir = [], array $conSaldoProveedor = [], ?User $usuario = null): array
    {
        $conSaldoProveedor = array_flip(array_map('trim', $conSaldoProveedor));
        $excluir = array_map('trim', $excluir);
        $informe = [
            'leidas' => count($filas),
            'clientes_cargados' => 0, 'proveedores_cargados' => 0,
            'clientes_existentes' => 0, 'proveedores_existentes' => 0,
            'omitidas_por_tipo' => [], 'excluidas_sugeridas' => [], 'excluidas_manual' => [],
            'proveedores_candidatos' => [], 'revision_cliente_mixto' => [], 'errores' => [],
        ];

        $clientes = [];
        $proveedores = [];
        foreach ($filas as $fila) {
            $item = ['codigo' => $fila['codigo'], 'nombre' => $fila['nombre']];
            if ($fila['codigo'] === '' || $fila['nombre'] === '') {
                $informe['errores'][] = $item + ['motivo' => 'Sin código o sin nombre.'];

                continue;
            }
            if (in_array($fila['codigo'], $excluir, true)) {
                $informe['excluidas_manual'][] = $item;

                continue;
            }

            $tipos = $this->tipos($fila['tipo']);
            // S-169: quien tiene saldo con un proveedor SIEMPRE entra como proveedor (sin exclusión por nombre),
            // aunque en Contapyme figure como «Proveedor, Cliente», «Otro tercero» o «Cliente»; si además es
            // cliente, entra también como cliente.
            if (isset($conSaldoProveedor[$fila['codigo']])) {
                $proveedores[] = $fila;
                $informe['proveedores_candidatos'][] = $item;
                if (in_array('cliente', $tipos, true)) {
                    $clientes[] = $fila;
                    if (array_intersect($tipos, ['empleado', 'otro tercero'])) {
                        $informe['revision_cliente_mixto'][] = $item + ['tipo' => $fila['tipo']];
                    }
                }
            } elseif (in_array('cliente', $tipos, true)) {
                $clientes[] = $fila;
                if (array_intersect($tipos, ['empleado', 'otro tercero'])) {
                    $informe['revision_cliente_mixto'][] = $item + ['tipo' => $fila['tipo']];
                }
            } elseif ($tipos === ['proveedor']) {
                if ($this->esNoComercial($fila['nombre'])) {
                    $informe['excluidas_sugeridas'][] = $item;
                } else {
                    $proveedores[] = $fila;
                    $informe['proveedores_candidatos'][] = $item;
                }
            } else {
                $informe['omitidas_por_tipo'][] = $item + ['tipo' => $fila['tipo'] === '' ? '(sin tipo)' : $fila['tipo']];
            }
        }

        // B-08: la carga corre en silencio y deja UN evento (no uno por cada tercero creado).
        $corre = function () use ($clientes, $proveedores, $ejecutar, &$informe) {
            $this->procesarClientes($clientes, $ejecutar, $informe);
            $this->procesarProveedores($proveedores, $ejecutar, $informe);
        };
        $ejecutar ? $this->eventos->callando($corre) : $corre();
        if ($ejecutar && $usuario) {
            $this->eventos->tercerosCargados($informe['clientes_cargados'], $informe['proveedores_cargados'], $usuario);
        }

        return $informe;
    }

    private function procesarClientes(array $filas, bool $ejecutar, array &$informe): void
    {
        $existentes = array_flip(Cliente::query()->whereNotNull('documento')->pluck('documento')->all());
        $vistos = [];
        $nuevos = [];
        foreach ($filas as $fila) {
            $documento = $fila['codigo'];
            $item = ['codigo' => $documento, 'nombre' => $fila['nombre']];
            if (isset($existentes[$documento]) || isset($vistos[$documento])) {
                $informe['clientes_existentes']++;

                continue;
            }
            if (mb_strlen($documento) > 30 || mb_strlen($fila['nombre']) > 150) {
                $informe['errores'][] = $item + ['motivo' => 'Cliente: documento (máx. 30) o nombre (máx. 150) demasiado largo.'];

                continue;
            }
            $vistos[$documento] = true;
            $telefono = $fila['telefono'] !== null && mb_strlen($fila['telefono']) <= 30 ? $fila['telefono'] : null;
            $nuevos[] = ['nombre' => $fila['nombre'], 'documento' => $documento, 'telefono' => $telefono, ...$this->contacto($fila)];
        }

        foreach (array_chunk($nuevos, self::LOTE) as $lote) {
            if ($ejecutar) {
                DB::transaction(fn () => array_map(fn ($d) => Cliente::create($d), $lote));
            }
            $informe['clientes_cargados'] += count($lote);
        }
    }

    private function procesarProveedores(array $filas, bool $ejecutar, array &$informe): void
    {
        $nits = [];
        foreach (Proveedor::query()->whereNotNull('nit')->pluck('nit') as $nit) {
            $nits[Proveedor::normalizarNit($nit)] = true;
        }
        $nombres = [];
        foreach (Proveedor::query()->pluck('nombre') as $nombre) {
            $nombres[$this->plano($nombre)] = true;
        }

        $nuevos = [];
        foreach ($filas as $fila) {
            $item = ['codigo' => $fila['codigo'], 'nombre' => $fila['nombre']];
            $motivo = $this->errorDeNit($fila['codigo']);
            if ($motivo !== null) {
                $informe['errores'][] = $item + ['motivo' => $motivo];

                continue;
            }
            // El mismo NIT con o sin su DV es el mismo proveedor (igual que ProveedorRequest).
            $base = DigitoVerificacion::separar($fila['codigo'])['base'];
            $candidatos = [Proveedor::normalizarNit($fila['codigo']), $base, $base.DigitoVerificacion::calcular($base)];
            if (array_filter($candidatos, fn ($c) => isset($nits[$c]))) {
                $informe['proveedores_existentes']++;

                continue;
            }
            if (isset($nombres[$this->plano($fila['nombre'])]) || mb_strlen($fila['nombre']) > 150) {
                $informe['errores'][] = $item + ['motivo' => 'Ya existe un proveedor con ese nombre (o nombre demasiado largo).'];

                continue;
            }
            $nits[$candidatos[0]] = $nits[$base] = $nits[$candidatos[2]] = true;
            $nombres[$this->plano($fila['nombre'])] = true;
            $telefono = $fila['telefono'] !== null && mb_strlen($fila['telefono']) <= 30 ? $fila['telefono'] : null;
            $nuevos[] = ['nombre' => $fila['nombre'], 'nit' => $fila['codigo'], 'telefono' => $telefono, ...$this->contacto($fila)];
        }

        foreach (array_chunk($nuevos, self::LOTE) as $lote) {
            if ($ejecutar) {
                DB::transaction(fn () => array_map(fn ($d) => Proveedor::create($d), $lote));
            }
            $informe['proveedores_cargados'] += count($lote);
        }
    }

    /** Mismas reglas de ProveedorRequest: formato, base de 5 a 15 dígitos y DV pegado correcto. */
    public function errorDeNit(string $nit): ?string
    {
        if (mb_strlen($nit) > 30 || ! preg_match(DigitoVerificacion::FORMATO, $nit)) {
            return 'NIT con caracteres no válidos o demasiado largo.';
        }
        ['base' => $base, 'dv' => $pegado] = DigitoVerificacion::separar($nit);
        if (! DigitoVerificacion::baseValida($base)) {
            return 'El NIT debe tener entre 5 y 15 dígitos, sin contar el dígito de verificación.';
        }
        $calculado = DigitoVerificacion::calcular($base);
        if ($pegado !== null && $pegado !== $calculado) {
            return "El dígito de verificación no coincide: debería ser {$calculado}.";
        }

        return null;
    }

    /** @return list<string> tipos en minúscula y sin tildes, p. ej. ['proveedor', 'cliente'] */
    private function tipos(string $tipo): array
    {
        return array_values(array_filter(array_map(fn ($t) => $this->plano($t), explode(',', $tipo))));
    }

    public function esNoComercial(string $nombre): bool
    {
        $plano = $this->plano($nombre);
        foreach (self::SIGLAS as $sigla) {
            if (preg_match('/(?<![a-z0-9])'.$sigla.'(?![a-z0-9])/', $plano)) {
                return true;
            }
        }
        foreach (self::FRASES as $frase) {
            // Límite de palabra al inicio: «suspensiones» no es «pensiones»; «bancolombia» sí empieza por «banco».
            if (preg_match('/(?<![a-z0-9])'.preg_quote($frase, '/').'/', $plano)) {
                return true;
            }
        }

        return false;
    }

    /** @return array{correo: ?string, departamento: ?string, ciudad: ?string, direccion: ?string} */
    private function contacto(array $fila): array
    {
        return array_intersect_key($fila, array_flip(['correo', 'departamento', 'ciudad', 'direccion']));
    }

    /** Texto opcional: vacío = null; si pasa del tamaño de la columna se recorta. */
    private function opcional(string $valor, int $maximo): ?string
    {
        $valor = trim(preg_replace('/\s+/u', ' ', $valor));

        return $valor === '' ? null : mb_substr($valor, 0, $maximo);
    }

    public function limpiarNombre(string $nombre): string
    {
        return trim(preg_replace('/\s+/u', ' ', $nombre));
    }

    public function plano(string $texto): string
    {
        $texto = mb_strtolower(trim($texto));
        $texto = strtr($texto, ['á' => 'a', 'é' => 'e', 'í' => 'i', 'ó' => 'o', 'ú' => 'u', 'ü' => 'u', 'ñ' => 'n']);

        return preg_replace('/\s+/u', ' ', $texto);
    }

    /** @return array<string, int> clave interna → posición de la columna */
    private function indicesDeEncabezado(array $encabezado): array
    {
        $indices = [];
        foreach ($encabezado as $i => $titulo) {
            $clave = self::COLUMNAS[$this->plano((string) $titulo)] ?? null;
            if ($clave !== null) {
                $indices[$clave] = $i;
            }
        }
        foreach (['codigo', 'nombre', 'tipo'] as $obligatoria) {
            if (! isset($indices[$obligatoria])) {
                throw new InvalidArgumentException("Falta la columna obligatoria «{$obligatoria}» en el encabezado.");
            }
        }

        return $indices;
    }
}
