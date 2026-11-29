<?php

namespace Database\Seeders;

use App\Enums\EstadoUnidad;
use App\Enums\FormaAbonoEmpleado;
use App\Enums\FormaPago;
use App\Enums\MetodoCaptura;
use App\Enums\MotivoAjuste;
use App\Enums\Rol;
use App\Enums\TipoAjuste;
use App\Enums\TipoDocumentoVenta;
use App\Enums\TipoIngreso;
use App\Enums\TipoReverso;
use App\Exceptions\ReglaInventarioException;
use App\Models\CategoriaCaja;
use App\Models\Cliente;
use App\Models\CuentaPago;
use App\Models\Empleado;
use App\Models\Ingreso;
use App\Models\Proveedor;
use App\Models\Referencia;
use App\Models\Unidad;
use App\Models\User;
use App\Models\Venta;
use App\Services\AbonoService;
use App\Services\AjusteService;
use App\Services\CajaService;
use App\Services\CarteraService;
use App\Services\CierreCajaService;
use App\Services\EmpleadoService;
use App\Services\IngresoService;
use App\Services\MovimientoCajaService;
use App\Services\PagoService;
use App\Services\ReversoService;
use App\Services\VentaService;
use Illuminate\Database\Seeder;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use RuntimeException;
use Throwable;

/**
 * SOLO DESARROLLO. Carga MASIVA y ADITIVA para probar la interfaz con mucha información.
 *
 * Catálogo (proveedores, clientes, usuarios, universales, referencias) por inserción en lotes; todo lo
 * demás (compras, ventas, abonos, pagos, ajustes, reversos, caja, cierres, empleados) pasa por los
 * servicios, día por día en orden cronológico (Carbon::setTestNow, zona America/Bogota), para que
 * existencias, unidades, movimientos, saldos y auditoría queden coherentes.
 *
 * Solo toca referencias SIN unidades previas (las existentes no se venden en el pasado) y nunca
 * edita ni borra datos existentes (salvo las ediciones normales de los servicios sobre lo nuevo).
 *
 * Tamaño por variables de entorno (MASIVO_DIAS, MASIVO_REFS, MASIVO_CLIENTES, MASIVO_PROVEEDORES,
 * MASIVO_UNIVERSALES, MASIVO_COMPRAS_DIA, MASIVO_VENTAS_DIA).
 *
 *   php -d memory_limit=2G artisan db:seed --class=MasivoSeeder
 */
class MasivoSeeder extends Seeder
{
    private const ZONA = 'America/Bogota';
    private const MARCA = 'carga_masiva';

    /** @var array<int, array{c:string,p:float,prov:int,pop:float,vende:bool,costo:float,iva:float}> */
    private array $R = [];
    /** @var array<int,int> existencia en memoria por referencia */
    private array $stock = [];
    /** @var list<int> */
    private array $vend = [];
    /** @var array<int,int> */
    private array $vpos = [];
    /** @var array<int, list<int>> referencias participantes por proveedor, por popularidad */
    private array $porProv = [];
    /** @var array<int,array{plazo:int}> */
    private array $provs = [];
    /** @var list<int> */
    private array $clientesActivos = [];
    /** @var array<int,int> */
    private array $plazoCliente = [];
    /** @var list<User> */
    private array $mostradores = [];
    private array $logisticas = [];
    private ?User $admin = null;
    /** @var list<CuentaPago> */
    private array $cuentas = [];
    private ?CuentaPago $efectivo = null;
    /** @var array<string, list<array>> eventos futuros por fecha local */
    private array $agendaAbonos = [];
    private array $agendaPagos = [];
    private array $agendaReintegros = [];
    /** @var array<int,string> pendiente por venta (para abonos) */
    private array $pendVenta = [];
    private array $pendIngreso = [];
    /** @var list<array{venta:Venta,items:list<int>,dia:string}> */
    private array $recientes = [];
    /** @var array<int,list<int>> remisiones confirmadas sin factura, por proveedor: [ingresoId, fecha] */
    private array $remisionesLibres = [];
    /** @var array<int,string> saldo de empleados */
    private array $saldoEmp = [];
    /** @var list<Empleado> */
    private array $empleados = [];
    private int $contador = 0;
    private int $minUnidad = 0;
    private array $cnt = [];
    private array $categoriasCaja = [];

    public function run(
        IngresoService $ingresos,
        VentaService $ventas,
        ReversoService $reversos,
        AbonoService $abonos,
        PagoService $pagos,
        AjusteService $ajustes,
        CierreCajaService $cierres,
        CajaService $caja,
        EmpleadoService $empleadosSvc,
        MovimientoCajaService $movs,
        CarteraService $cartera,
    ): void {
        if (app()->environment('production')) {
            throw new RuntimeException('MasivoSeeder es solo para desarrollo.');
        }
        if (DB::table('configuraciones')->where('clave', self::MARCA)->exists()) {
            $this->command?->warn('MasivoSeeder ya se ejecutó; no se repite.');

            return;
        }

        $this->admin = User::where('rol', Rol::Admin)->firstOrFail();
        Auth::setUser($this->admin);
        mt_srand(20261126);
        $t0 = microtime(true);
        $dias = (int) env('MASIVO_DIAS', 300);

        try {
            $this->minUnidad = (int) DB::table('unidades')->max('id');
            $hoy = Carbon::now(self::ZONA)->startOfDay();
            $inicio = $hoy->copy()->subDays($dias);
            $this->sembrarCatalogo($inicio);
            $this->info(sprintf('Catálogo listo en %.0f s: %d referencias participantes, %d proveedores, %d clientes activos.', microtime(true) - $t0, count($this->R), count($this->provs), count($this->clientesActivos)));

            $this->cargarSoporte($empleadosSvc, $inicio);

            // Apertura de la caja del primer día (sin cierres anteriores no hay arrastre).
            Carbon::setTestNow($this->hora($inicio, 7, 30));
            $caja->fijarApertura($inicio->toDateString(), 300000, null, $this->admin);

            $ultimoCerrable = '2026-11-20'; // desde el 21 hay ventas abiertas ajenas (30) que impiden cerrar
            for ($d = 0; $d <= $dias; $d++) {
                $dia = $inicio->copy()->addDays($d);
                $esHoy = $dia->equalTo($hoy);
                $this->diaCompleto($dia, $esHoy, $dias, $d, $ingresos, $ventas, $reversos, $abonos, $pagos, $ajustes, $cierres, $caja, $empleadosSvc, $movs, $cartera, $ultimoCerrable);
                if ($d % 10 === 0 || $esHoy) {
                    $this->info(sprintf('[%s] dia %d/%d  %.0f s  %s', $dia->toDateString(), $d, $dias, microtime(true) - $t0, json_encode($this->cnt)));
                }
            }

            DB::table('configuraciones')->insert(['clave' => self::MARCA, 'valor' => 'ok', 'created_at' => now(), 'updated_at' => now()]);
        } finally {
            Carbon::setTestNow();
        }
        Cache::flush();
        $this->info(sprintf('MasivoSeeder terminado en %.0f s: %s', microtime(true) - $t0, json_encode($this->cnt)));
    }

    /* ───────────────────────── utilidades ───────────────────────── */

    private function info(string $m): void
    {
        $this->command?->info($m);
    }

    private function inc(string $k, int $n = 1): void
    {
        $this->cnt[$k] = ($this->cnt[$k] ?? 0) + $n;
    }

    private function hora(Carbon $dia, int $h, int $m): Carbon
    {
        return Carbon::create($dia->year, $dia->month, $dia->day, $h, $m, mt_rand(0, 59), self::ZONA)->utc();
    }

    private function rnd(): float
    {
        return mt_rand() / mt_getrandmax();
    }

    private function pick(array $a): mixed
    {
        return $a[mt_rand(0, count($a) - 1)];
    }

    private function redondear(float $v, int $a = 100): float
    {
        return max($a, round($v / $a) * $a);
    }

    private function mover(array $partes, ?array $pesos = null): mixed
    {
        $total = array_sum($pesos);
        $x = $this->rnd() * $total;
        foreach ($partes as $i => $p) {
            $x -= $pesos[$i];
            if ($x <= 0) {
                return $p;
            }
        }

        return end($partes);
    }

    /* ───────────────────────── catálogo ───────────────────────── */

    private function sembrarCatalogo(Carbon $inicio): void
    {
        $creado = $inicio->copy()->subDays(3)->utc()->toDateTimeString();
        $nProv = (int) env('MASIVO_PROVEEDORES', 300);
        $nCli = (int) env('MASIVO_CLIENTES', 1200);
        $nUni = (int) env('MASIVO_UNIVERSALES', 2500);
        $nRefs = (int) env('MASIVO_REFS', 30000);

        $nombres = ['Carlos', 'Luis', 'Jorge', 'Juan', 'Andrés', 'Camilo', 'Diego', 'Fabián', 'Hernán', 'Iván', 'Jhon', 'Mauricio', 'Nelson', 'Óscar', 'Pedro', 'Ricardo', 'Sergio', 'Wilson', 'Edgar', 'Álvaro', 'María', 'Luz', 'Ana', 'Sandra', 'Paola', 'Diana', 'Claudia', 'Martha', 'Yolanda', 'Liliana', 'Gloria', 'Rosa', 'Esperanza', 'Nubia', 'Yeimy', 'Angie', 'Jhonier', 'Franklin', 'César', 'Dahianna'];
        $apellidos = ['Rodríguez', 'Gómez', 'Martínez', 'López', 'García', 'Hernández', 'Ramírez', 'Torres', 'Díaz', 'Vargas', 'Moreno', 'Jiménez', 'Rojas', 'Castro', 'Ortiz', 'Gutiérrez', 'Pérez', 'Sánchez', 'Cárdenas', 'Peña', 'Quintero', 'Suárez', 'Mejía', 'Cano', 'Ospina', 'Penilla', 'Rodas', 'Lamus', 'Cuéllar', 'Bermúdez', 'Patiño', 'Arias', 'Beltrán', 'Salazar', 'Duque', 'Valencia', 'Agudelo', 'Montoya', 'Giraldo', 'Zapata'];

        // ---- Usuarios (hash una sola vez) ----
        $hash = Hash::make(DatabaseSeeder::CLAVE_DESARROLLO);
        $filas = [];
        $roles = array_merge(array_fill(0, 18, Rol::Mostrador), array_fill(0, 8, Rol::Logistica), array_fill(0, 3, Rol::Contable));
        foreach ($roles as $i => $rol) {
            $filas[] = [
                'name' => $this->pick($nombres).' '.$this->pick($apellidos),
                'usuario' => sprintf('mas%02d', $i + 1),
                'password' => $hash,
                'rol' => $rol->value,
                'activo' => 1,
                'created_at' => $creado, 'updated_at' => $creado,
            ];
        }
        DB::table('users')->insert($filas);
        $this->inc('usuarios', count($filas));
        $this->mostradores = User::where('rol', Rol::Mostrador)->where('activo', true)->get()->all();
        $this->logisticas = User::where('rol', Rol::Logistica)->where('activo', true)->get()->all();

        // ---- Proveedores ----
        $pre = ['Repuestos', 'Distribuciones', 'Importaciones', 'Autopartes', 'Autoeléctricos', 'Eléctricos', 'Comercializadora', 'Inversiones', 'Representaciones', 'Suministros'];
        $sec = ['del Norte', 'Andina', 'Central', 'del Pacífico', 'Bogotá', 'Medellín', 'Cali', 'Caribe', 'Oriente', 'Colombia', 'Premium', 'Diesel', 'Motor', 'Ruta', 'Delta', 'Alfa', 'Eje', 'Turbo', 'Voltio', 'Imperial'];
        $suf = ['S.A.S.', 'Ltda.', 'y Cía.', 'S.A.', 'Hermanos'];
        $filas = [];
        $usados = array_flip(Proveedor::pluck('nit')->filter()->all());
        for ($i = 1; $i <= $nProv; $i++) {
            do {
                $nit = (string) mt_rand(800000000, 999999999).'-'.mt_rand(0, 9);
            } while (isset($usados[$nit]));
            $usados[$nit] = 1;
            $filas[] = [
                'nombre' => $this->pick($pre).' '.$this->pick($sec).' '.$this->pick($suf).' '.$i,
                'nit' => $i % 7 === 0 ? null : $nit,
                'asesor' => $i % 4 === 0 ? null : $this->pick($nombres).' '.$this->pick($apellidos),
                'plazo_dias' => $this->pick([0, 15, 30, 30, 45, 60, 90]),
                'created_at' => $creado, 'updated_at' => $creado,
            ];
        }
        foreach (array_chunk($filas, 500) as $l) {
            DB::table('proveedores')->insert($l);
        }
        $this->inc('proveedores', count($filas));

        // ---- Clientes ----
        $empr = ['Taller', 'Transportes', 'Flota', 'Motos y Repuestos', 'Autoeléctrico', 'Servicio', 'Mecánica', 'Diesel', 'Lubricentro', 'Cooperativa de Transporte', 'Maquinaria', 'Agroindustrial'];
        $filas = [];
        $docs = array_flip(Cliente::pluck('documento')->filter()->all());
        for ($i = 1; $i <= $nCli; $i++) {
            do {
                $doc = (string) ($i % 4 === 0 ? mt_rand(800000000, 999999999) : mt_rand(10000000, 1999999999));
            } while (isset($docs[$doc]));
            $docs[$doc] = 1;
            $filas[] = [
                'nombre' => $i % 4 === 0 ? $this->pick($empr).' '.$this->pick($apellidos).' '.$this->pick(['S.A.S.', 'Ltda.', 'y Hnos.', '']) : $this->pick($nombres).' '.$this->pick($apellidos).' '.$this->pick($apellidos),
                'documento' => $i % 11 === 0 ? null : $doc,
                'telefono' => $i % 6 === 0 ? null : '3'.str_pad((string) mt_rand(0, 999999999), 9, '0', STR_PAD_LEFT),
                'plazo_dias' => $this->pick([8, 15, 15, 30, 30, 30, 45, 60]),
                'activo' => $i % 20 === 0 ? 0 : 1,
                'created_at' => $creado, 'updated_at' => $creado,
            ];
        }
        foreach (array_chunk($filas, 500) as $l) {
            DB::table('clientes')->insert($l);
        }
        $this->inc('clientes', count($filas));
        foreach (Cliente::where('activo', true)->get(['id', 'plazo_dias']) as $c) {
            $this->clientesActivos[] = $c->id;
            $this->plazoCliente[$c->id] = (int) $c->plazo_dias;
        }

        // ---- Universales y referencias ----
        $cats = DB::table('categorias')->get(['id', 'nombre', 'admite_codigo_universal'])->keyBy('nombre');
        $porNombre = fn (string $inicioNombre) => $cats->first(fn ($c) => str_starts_with($c->nombre, $inicioNombre));
        $catU = ['Reguladores' => ['IM', 'Regulador'], 'Portadiodos' => ['PD', 'Portadiodos'], 'Poleas' => ['PL', 'Polea'], 'Automáticos / solenoides' => ['AU', 'Automático']];
        $marcas = ['CHEVROLET', 'RENAULT', 'MAZDA', 'TOYOTA', 'HYUNDAI', 'KIA', 'FORD', 'NISSAN', 'SUZUKI', 'VOLKSWAGEN', 'FIAT', 'PEUGEOT', 'CITROEN', 'CHERY', 'JAC', 'MITSUBISHI', 'HONDA', 'DAEWOO', 'ISUZU', 'HINO', 'KENWORTH', 'FREIGHTLINER', 'INTERNATIONAL', 'CUMMINS', 'PERKINS', 'MERCEDES BENZ', 'BMW', 'JEEP', 'DODGE', 'SUBARU'];
        $modelos = ['SPARK', 'AVEO', 'SAIL', 'CORSA', 'LOGAN', 'SANDERO', 'DUSTER', 'STEPWAY', 'HILUX', 'COROLLA', 'PRADO', 'FORTUNER', 'ACCENT', 'ATOS', 'TUCSON', 'RIO', 'PICANTO', 'SPORTAGE', 'FIESTA', 'RANGER', 'EXPLORER', 'SWIFT', 'VITARA', 'NPR', 'NHR', 'NKR', 'FRR', 'D-MAX', 'BT-50', 'CX-5', 'MAZDA 3', 'MAZDA 2', 'TWINGO', 'CLIO', 'MEGANE', 'KANGOO', 'TRAFIC', 'MASTER', 'L200', 'MONTERO', 'CIVIC', 'CRV', 'JETTA', 'GOL', 'POLO', 'UNO', 'PALIO', '206', '307', 'X-TRAIL', 'FRONTIER', 'NP300', 'VERSA', 'MARCH', 'TIIDA', 'PATHFINDER', 'CHEYENNE', 'LUV DMAX', 'OPTRA', 'EPICA', 'CAPTIVA', 'TRACKER', 'ONIX', 'CRUZE', 'GRAND VITARA', 'JIMNY', 'SERIE 3', 'ACTROS', 'ATEGO', 'CARGO', 'TRANSIT'];
        $volt = ['12V', '24V'];
        $tiposCat = [
            'Arranques' => fn () => 'ARRANQUE '.$this->pick($marcas).' '.$this->pick($modelos).' '.$this->pick($volt).' '.$this->pick(['9 DIENTES', '10 DIENTES', '11 DIENTES', '12 DIENTES', '1.4KW', '2.0KW', '2.8KW', '4.5KW']),
            'Alternadores' => fn () => 'ALTERNADOR '.$this->pick($marcas).' '.$this->pick($modelos).' '.$this->pick([55, 65, 70, 80, 90, 100, 120, 140, 150]).'A '.$this->pick($volt),
            'Válvulas' => fn () => 'VALVULA DE INYECCION '.$this->pick($modelos).' '.$this->pick(['2.0', '2.2', '2.5', '3.0', '3.9', '4.5']).' '.$this->pick(['DIESEL', 'COMMON RAIL', 'GASOLINA']),
            'Sensores' => fn () => 'SENSOR '.$this->pick(['CIGUEÑAL', 'ARBOL DE LEVAS', 'TEMPERATURA', 'PRESION ACEITE', 'OXIGENO', 'MAP', 'TPS', 'DETONACION', 'VELOCIDAD', 'ABS']).' '.$this->pick($marcas).' '.$this->pick($modelos),
            'Otros' => fn () => $this->pick(['ESCOBILLAS', 'BUJE', 'RODAMIENTO', 'KIT REPARACION', 'BENDIX', 'HORQUILLA', 'TAPA DELANTERA', 'TAPA TRASERA', 'INDUCIDO', 'CAMPO', 'SOLENOIDE', 'PIÑON', 'RELE']).' '.$this->pick(['ARRANQUE', 'ALTERNADOR']).' '.$this->pick($marcas).' '.$this->pick($modelos),
        ];
        $base = ['Arranques' => [180000, 650000], 'Alternadores' => [220000, 780000], 'Reguladores' => [30000, 120000], 'Portadiodos' => [45000, 180000], 'Poleas' => [25000, 110000], 'Automáticos / solenoides' => [40000, 160000], 'Válvulas' => [90000, 520000], 'Sensores' => [35000, 260000], 'Otros' => [8000, 150000]];

        $codsUni = array_flip(DB::table('codigos_universales')->pluck('codigo')->all());
        $provIds = DB::table('proveedores')->pluck('id')->all();
        $provRows = DB::table('proveedores')->get(['id', 'plazo_dias']);
        foreach ($provRows as $p) {
            $this->provs[$p->id] = ['plazo' => (int) ($p->plazo_dias ?? 30)];
        }

        // Universales primero (en lotes), luego sus ids.
        $uniNuevos = [];
        $catUKeys = array_keys($catU);
        for ($i = 1; $i <= $nUni; $i++) {
            $nombreCat = $catUKeys[$i % 4];
            $cat = $porNombre($nombreCat);
            [$pfx, $pieza] = $catU[$nombreCat];
            $codigo = $pfx.(2000 + $i);
            if (isset($codsUni[$codigo])) {
                continue;
            }
            $uniNuevos[] = [
                'codigo' => $codigo,
                'categoria_id' => $cat->id,
                'descripcion' => mb_strtoupper($pieza.' '.$codigo.' '.$this->pick($marcas).' '.$this->pick($modelos).' '.$this->pick($volt)),
                'stock_minimo' => $this->rnd() < 0.4 ? mt_rand(2, 15) : null,
                'created_at' => $creado, 'updated_at' => $creado,
            ];
        }
        foreach (array_chunk($uniNuevos, 500) as $l) {
            DB::table('codigos_universales')->insert($l);
        }
        $this->inc('universales', count($uniNuevos));
        $uniIds = DB::table('codigos_universales')->whereIn('codigo', array_column($uniNuevos, 'codigo'))->get(['id', 'categoria_id', 'descripcion']);

        $codigosFab = [];
        $filas = [];
        $meta = [];
        $nuevaRef = function (int $catId, string $catClave, string $desc, ?int $uniId, ?string $catNombre = null) use (&$filas, &$meta, $provIds, $creado, $base, &$codigosFab) {
            $prov = $provIds[mt_rand(0, count($provIds) - 1)];
            $this->contador++;
            $pfx = strtoupper(substr(preg_replace('/[^A-Z]/', '', mb_strtoupper($catClave)), 0, 2)) ?: 'XX';
            $codigo = sprintf('%s-%s%05d', $pfx, chr(65 + mt_rand(0, 25)), $this->contador);
            [$lo, $hi] = $base[$catClave] ?? [20000, 200000];
            $precio = $this->redondear($lo + ($hi - $lo) * ($this->rnd() ** 1.5), 500);
            $fab = null;
            if ($this->rnd() < 0.35) {
                $fab = (string) mt_rand(100000, 999999).sprintf('%05d', $this->contador % 100000);
                if (isset($codigosFab[$prov.'|'.$fab])) {
                    $fab = null;
                } else {
                    $codigosFab[$prov.'|'.$fab] = 1;
                }
            }
            $creada = Carbon::parse($creado)->subDays(mt_rand(0, 60))->toDateTimeString();
            $filas[] = [
                'codigo_referencia' => $codigo,
                'codigo_fabricante' => $fab,
                'calidad' => $this->pick(['fino', 'generico', null]),
                'proveedor_id' => $prov,
                'categoria_id' => $catId,
                'codigo_universal_id' => $uniId,
                'descripcion' => mb_strtoupper($desc),
                'precio_venta' => $precio,
                'iva_venta_porcentaje' => $this->mover([19, 5, 0], [88, 4, 8]),
                'existencia' => 0,
                'stock_minimo' => $this->rnd() < 0.3 ? mt_rand(1, 8) : null,
                'activo' => $this->rnd() < 0.97 ? 1 : 0,
                'created_at' => $creada, 'updated_at' => $creada,
            ];
            $meta[$codigo] = ['prov' => $prov, 'p' => $precio];
        };

        $hechas = 0;
        foreach ($uniIds as $u) {
            $nombreCat = DB::table('categorias')->where('id', $u->categoria_id)->value('nombre');
            $n = $this->mover([1, 2, 3, 4], [30, 35, 25, 10]);
            for ($k = 0; $k < $n; $k++) {
                $nuevaRef($u->categoria_id, $nombreCat, $u->descripcion.' '.$this->pick(['', ' REF ORIG', ' ALTERNO']), $u->id);
                $hechas++;
            }
        }
        $sinUni = [['Arranques', 30], ['Alternadores', 30], ['Válvulas', 8], ['Sensores', 12], ['Otros', 20]];
        $faltan = max(0, $nRefs - $hechas);
        foreach ($sinUni as [$clave, $peso]) {
            $cat = $porNombre($clave);
            $gen = $tiposCat[$clave];
            $cuantas = (int) round($faltan * $peso / 100);
            for ($k = 0; $k < $cuantas; $k++) {
                $nuevaRef($cat->id, $clave, $gen(), null);
            }
        }
        foreach (array_chunk($filas, 1000) as $l) {
            DB::table('referencias')->insert($l);
        }
        $this->inc('referencias', count($filas));

        // Participación: 65 % se compra en algún momento; de esas, 75 % también se vende (el resto queda estancado).
        $ids = DB::table('referencias')->where('id', '>', 0)->whereIn('codigo_referencia', array_keys($meta))->get(['id', 'codigo_referencia', 'proveedor_id', 'precio_venta', 'iva_venta_porcentaje', 'activo']);
        foreach ($ids as $r) {
            if (! $r->activo || $this->rnd() > 0.65) {
                continue;
            }
            $this->R[$r->id] = [
                'c' => $r->codigo_referencia, 'p' => (float) $r->precio_venta, 'prov' => (int) $r->proveedor_id,
                'pop' => $this->rnd() ** 3, 'vende' => $this->rnd() < 0.75,
                'costo' => $this->redondear((float) $r->precio_venta * (0.5 + 0.2 * $this->rnd()), 100),
                'iva' => (float) $r->iva_venta_porcentaje,
            ];
            $this->stock[$r->id] = 0;
            $this->porProv[$r->proveedor_id][] = $r->id;
        }
        foreach ($this->porProv as $prov => $lista) {
            usort($lista, fn ($a, $b) => $this->R[$b]['pop'] <=> $this->R[$a]['pop']);
            $this->porProv[$prov] = $lista;
        }
        $this->porProv = array_filter($this->porProv, fn ($l) => count($l) >= 3);
    }

    private function cargarSoporte(EmpleadoService $emp, Carbon $inicio): void
    {
        $this->cuentas = CuentaPago::query()->activas()->get()->all();
        $this->efectivo = CuentaPago::efectivo();
        $this->categoriasCaja = CategoriaCaja::where('activa', true)->get()->groupBy(fn ($c) => $c->grupo->value)->map->all()->all();

        // 40 empleados, la mayoría con saldo de apertura.
        $nombres = ['Jhon', 'Jhonnier', 'Lili', 'Juan José', 'Dahianna', 'Evelin', 'Carlos', 'Marta', 'Edwin', 'Yesid', 'Natalia', 'Brayan', 'Kevin', 'Laura', 'Stiven', 'Daniela', 'Mateo', 'Sofía', 'Alexander', 'Rubén'];
        $ap = ['Bermúdez', 'Cano', 'Rojas', 'Peña', 'Lamus', 'Quintero', 'Arias', 'Díaz', 'Gómez', 'Ortiz'];
        Carbon::setTestNow($this->hora($inicio, 7, 0));
        for ($i = 1; $i <= (int) env('MASIVO_EMPLEADOS', 40); $i++) {
            $saldo = $this->rnd() < 0.7 ? $this->redondear(mt_rand(50000, 1500000), 10000) : null;
            $e = $emp->crear([
                'nombre' => $this->pick($nombres).' '.$this->pick($ap).' '.$i,
                'documento' => (string) mt_rand(10000000, 1999999999),
                'saldo_apertura' => $saldo,
                'fecha_apertura' => $inicio->toDateString(),
            ], $this->admin);
            $this->empleados[] = $e;
            $this->saldoEmp[$e->id] = $saldo !== null ? (string) $saldo : '0';
            $this->inc('empleados');
        }
    }

    /* ───────────────────────── vendibles ───────────────────────── */

    private function agregarVendible(int $id): void
    {
        if (! $this->R[$id]['vende'] || isset($this->vpos[$id])) {
            return;
        }
        $this->vpos[$id] = count($this->vend);
        $this->vend[] = $id;
    }

    private function quitarVendible(int $id): void
    {
        if (! isset($this->vpos[$id])) {
            return;
        }
        $pos = $this->vpos[$id];
        $ult = array_pop($this->vend);
        if ($ult !== $id) {
            $this->vend[$pos] = $ult;
            $this->vpos[$ult] = $pos;
        }
        unset($this->vpos[$id]);
    }

    private function sumarStock(int $ref, int $n): void
    {
        $this->stock[$ref] += $n;
        if ($this->stock[$ref] > 0) {
            $this->agregarVendible($ref);
        } else {
            $this->quitarVendible($ref);
        }
    }

    private function elegirVendible(): ?int
    {
        $n = count($this->vend);
        if ($n === 0) {
            return null;
        }
        $mejor = null;
        for ($i = 0; $i < 5; $i++) {
            $id = $this->vend[mt_rand(0, $n - 1)];
            if ($mejor === null || $this->R[$id]['pop'] > $this->R[$mejor]['pop']) {
                $mejor = $id;
            }
        }

        return $mejor;
    }

    /* ───────────────────────── un día ───────────────────────── */

    private function diaCompleto(Carbon $dia, bool $esHoy, int $dias, int $d, IngresoService $ingresos, VentaService $ventas, ReversoService $reversos, AbonoService $abonos, PagoService $pagos, AjusteService $ajustes, CierreCajaService $cierres, CajaService $caja, EmpleadoService $emp, MovimientoCajaService $movs, CarteraService $cartera, string $ultimoCerrable): void
    {
        $fecha = $dia->toDateString();
        $dow = (int) $dia->dayOfWeek; // 0 = domingo
        $factor = 0.55 + 0.9 * ($d / max(1, $dias)); // el local crece con el tiempo
        if ($dow === 0) {
            $nCompras = 0;
            $nVentas = mt_rand(0, 3);
        } elseif ($dow === 6) {
            $nCompras = (int) round((int) env('MASIVO_COMPRAS_DIA', 8) * 0.5 * $factor);
            $nVentas = (int) round((int) env('MASIVO_VENTAS_DIA', 55) * 0.6 * $factor * (0.7 + 0.6 * $this->rnd()));
        } else {
            $quincena = in_array((int) $dia->day, [14, 15, 16, 29, 30, 31, 1], true) ? 1.25 : 1.0;
            $nCompras = (int) round((int) env('MASIVO_COMPRAS_DIA', 8) * $factor * (0.6 + 0.8 * $this->rnd()));
            $nVentas = (int) round((int) env('MASIVO_VENTAS_DIA', 55) * $factor * $quincena * (0.7 + 0.6 * $this->rnd()));
        }
        $limiteHora = $esHoy ? max(9, (int) Carbon::now(self::ZONA)->hour - 1) : 18;

        // 0. Ediciones auditadas del catálogo (precios, teléfonos, asesores).
        $this->ediciones($dia);

        // 1. Compras (7:00 a 8:50, antes de abrir).
        for ($i = 0; $i < $nCompras; $i++) {
            $this->compra($dia, $esHoy, $ingresos, $i, $d);
        }

        // 2. Ventas (9:00 a 18:00), con abonos, devoluciones y pagos mezclados en el día.
        $horas = [];
        for ($i = 0; $i < $nVentas; $i++) {
            $horas[] = [mt_rand(9, max(9, $limiteHora)), mt_rand(0, 59)];
        }
        sort($horas);
        $abiertasHoy = $esHoy ? 6 : 0;
        foreach ($horas as $i => [$h, $m]) {
            $dejarAbierta = $abiertasHoy > 0 && $i >= count($horas) - $abiertasHoy;
            $this->venta($dia, $h, $m, $ventas, $dejarAbierta);
        }

        // 3. Abonos y pagos programados para hoy.
        $this->abonosDelDia($fecha, $dia, $abonos, $cartera);
        $this->pagosDelDia($fecha, $dia, $pagos);

        // 4. Devoluciones.
        $this->devoluciones($dia, $reversos, $fecha);

        // 5. Ajustes de inventario.
        $this->ajustesDelDia($dia, $fecha, $ajustes);

        // 6. Caja: movimientos, empleados y cierre.
        $this->cajaDelDia($dia, $esHoy, $movs, $emp, $caja, $cierres, $fecha, $ultimoCerrable);
    }

    private function ediciones(Carbon $dia): void
    {
        Carbon::setTestNow($this->hora($dia, 7, 10));
        $ids = array_rand($this->R, min(8, count($this->R)));
        foreach ((array) $ids as $id) {
            $nuevo = $this->redondear($this->R[$id]['p'] * (0.93 + 0.17 * $this->rnd()), 500);
            $ref = Referencia::find($id);
            if ($ref && $nuevo > 0 && abs($nuevo - (float) $ref->precio_venta) > 1) {
                $ref->update(['precio_venta' => $nuevo]);
                $this->R[$id]['p'] = $nuevo;
                $this->inc('ediciones_precio');
            }
        }
        if ($this->rnd() < 0.5 && $this->clientesActivos) {
            $c = Cliente::find($this->clientesActivos[mt_rand(0, count($this->clientesActivos) - 1)]);
            $c?->update(['telefono' => '3'.str_pad((string) mt_rand(0, 999999999), 9, '0', STR_PAD_LEFT)]);
            $this->inc('ediciones_cliente');
        }
        if ($this->rnd() < 0.3) {
            $p = Proveedor::find($this->pick(array_keys($this->provs)));
            $p?->update(['asesor' => $this->pick(['Carlos Mejía', 'Luz Marina Ríos', 'Andrés Cano', 'Paola Ruiz', 'Hernán Vélez'])]);
            $this->inc('ediciones_proveedor');
        }
    }

    /* ───────────────────────── compras ───────────────────────── */

    private function compra(Carbon $dia, bool $esHoy, IngresoService $svc, int $n, int $d): void
    {
        if (! $this->porProv) {
            return;
        }
        $h = mt_rand(7, 8);
        Carbon::setTestNow($this->hora($dia, $h, mt_rand(0, 50)));
        $fecha = $dia->toDateString();
        $provId = $this->pick(array_keys($this->porProv));
        $lista = $this->porProv[$provId];
        $usuario = $this->pick($this->logisticas);
        $plazo = $this->provs[$provId]['plazo'] ?: 30;

        $libres = $this->remisionesLibres[$provId] ?? [];
        $ligar = $libres && $this->rnd() < 0.55 && ! $esHoy;
        $tipo = $ligar ? TipoIngreso::Factura : ($this->rnd() < 0.5 ? TipoIngreso::Factura : TipoIngreso::Remision);
        $credito = $this->rnd() < 0.5;
        $this->contador++;
        $datos = [
            'tipo' => $tipo,
            'proveedor_id' => $provId,
            'numero_documento' => ($tipo === TipoIngreso::Factura ? 'FC-' : 'RM-').$this->contador,
            'fecha' => $fecha,
            'forma_pago' => $credito ? FormaPago::Credito : FormaPago::Contado,
            'vence_el' => $credito ? $dia->copy()->addDays($this->pick([$plazo, $plazo, 30, 45, 60]))->toDateString() : null,
        ];
        $descDoc = false;
        $r = $this->rnd();
        if ($r < 0.12) {
            $datos['descuento_documento_porcentaje'] = $this->pick([2, 3, 5, 8, 10]);
            $descDoc = true;
        } elseif ($r < 0.2) {
            $datos['descuento_documento'] = $this->pick([5000, 10000, 20000, 50000]);
            $descDoc = true;
        }

        try {
            $ingreso = $svc->crearBorrador($datos, $usuario);
            $ligadas = [];
            if ($ligar) {
                $ligadas = array_slice($libres, 0, mt_rand(1, min(2, count($libres))));
                $this->remisionesLibres[$provId] = array_values(array_slice($libres, count($ligadas)));
                $svc->ligarRemisiones($ingreso, array_column($ligadas, 0));
                $svc->prellenar($ingreso);
            } else {
                $k = min(count($lista), mt_rand(3, 14));
                $elegidas = [];
                for ($i = 0; $i < $k * 3 && count($elegidas) < $k; $i++) {
                    $elegidas[$lista[(int) floor(count($lista) * ($this->rnd() ** 1.8))]] = true;
                }
                $conDescLinea = ! $descDoc && $this->rnd() < 0.3;
                foreach (array_keys($elegidas) as $refId) {
                    $q = $this->mover([mt_rand(1, 4), mt_rand(5, 12), mt_rand(13, 30)], [60, 30, 10]);
                    $linea = [
                        'referencia_id' => $refId,
                        'cantidad' => $q,
                        'costo_unitario' => $this->redondear($this->R[$refId]['costo'] * (0.92 + 0.18 * $this->rnd()), 100),
                        'descuento_porcentaje' => $conDescLinea && $this->rnd() < 0.5 ? $this->pick([3, 5, 8, 10]) : 0,
                    ];
                    if ($this->rnd() < 0.12) {
                        $linea['iva_porcentaje'] = 0; // sin IVA
                    }
                    $svc->agregarItem($ingreso, $linea);
                }
            }

            $borrador = $esHoy ? $this->rnd() < 0.5 : ($dia->diffInDays(Carbon::now(self::ZONA)->startOfDay()) <= 3 && $this->rnd() < 0.12);
            if ($borrador) {
                $this->inc('ingresos_borrador');

                return;
            }
            $items = $ingreso->items()->get(['referencia_id', 'cantidad'])->groupBy('referencia_id');
            $ingreso = $svc->confirmar($ingreso, $usuario);
            $this->inc('ingresos_'.($tipo === TipoIngreso::Factura ? 'factura' : 'remision'));
            if ($ligar) {
                // La factura ligada no crea unidades nuevas si cubre todo lo recibido.
            } else {
                foreach ($items as $refId => $ls) {
                    $this->sumarStock((int) $refId, (int) $ls->sum('cantidad'));
                }
                $this->inc('unidades_compradas', (int) $items->sum(fn ($ls) => $ls->sum('cantidad')));
                if ($tipo === TipoIngreso::Remision) {
                    $this->remisionesLibres[$provId][] = [$ingreso->id, $fecha];
                }
            }
            if ($credito && bccomp((string) $ingreso->total, '0', 2) > 0) {
                $this->pendIngreso[$ingreso->id] = (string) $ingreso->total;
                $r = $this->rnd();
                $vence = Carbon::parse($datos['vence_el']);
                $lag = fn (int $a, int $b) => $vence->copy()->addDays(mt_rand($a, $b))->toDateString();
                if ($r < 0.55) {
                    $this->agendaPagos[$lag(-12, 20)][] = [$ingreso->id, $provId, 1.0];
                } elseif ($r < 0.8) {
                    $this->agendaPagos[$lag(-20, 5)][] = [$ingreso->id, $provId, 0.3 + 0.4 * $this->rnd()];
                    if ($this->rnd() < 0.5) {
                        $this->agendaPagos[$lag(5, 35)][] = [$ingreso->id, $provId, 1.0];
                    }
                }
            }
        } catch (ReglaInventarioException|Throwable $e) {
            $this->inc('errores_compra');
            if ($this->cnt['errores_compra'] <= 5) {
                $this->info('Compra omitida: '.$e->getMessage());
            }
        }
    }

    /* ───────────────────────── ventas ───────────────────────── */

    private function venta(Carbon $dia, int $h, int $m, VentaService $svc, bool $dejarAbierta): void
    {
        Carbon::setTestNow(Carbon::create($dia->year, $dia->month, $dia->day, $h, $m, mt_rand(0, 59), self::ZONA)->utc());
        $vendedor = $this->pick($this->mostradores);
        $fecha = $dia->toDateString();
        $credito = $this->rnd() < 0.3 && ! $dejarAbierta;

        try {
            // Crédito de solo valor (S-73): registro de cartera sin ítems.
            if ($credito && $this->rnd() < 0.55) {
                $cli = $this->clienteSkew();
                $valor = $this->redondear(60000 * (1 + 40 * ($this->rnd() ** 2.2)), 1000);
                $tipo = $this->rnd() < 0.6 ? TipoDocumentoVenta::Factura : TipoDocumentoVenta::Remision;
                $this->contador++;
                $venta = $svc->registrarCredito($cli, $tipo, $valor, ($tipo === TipoDocumentoVenta::Factura ? 'FV-' : 'RV-').$this->contador, $vendedor);
                $this->inc('ventas_credito_valor');
                $this->programarAbonos($venta->id, $cli, (string) $valor, $dia);

                return;
            }

            $cli = $credito ? $this->clienteSkew() : null;
            $venta = $svc->abrir($vendedor, $credito ? FormaPago::Credito : FormaPago::Contado, $cli, $this->rnd() < 0.25 ? 'FE-'.mt_rand(10000, 99999) : null);
            $itemIds = [];
            $total = '0';
            $nLineas = $this->mover([1, 2, 3, 4, 5], [38, 28, 18, 10, 6]);
            $lineas = 0;
            for ($i = 0; $i < $nLineas; $i++) {
                $ref = $this->elegirVendible();
                if ($ref === null) {
                    break;
                }
                $q = min($this->stock[$ref], $this->mover([1, 2, 3, mt_rand(4, 10)], [60, 20, 10, 10]));
                if ($q < 1) {
                    continue;
                }
                $items = $svc->escanearVarias($venta, $this->R[$ref]['c'], $this->rnd() < 0.85 ? MetodoCaptura::Escaneado : MetodoCaptura::Digitado, $vendedor, $ref, $q);
                $this->sumarStock($ref, -$items->count());
                foreach ($items as $it) {
                    $itemIds[] = $it->id;
                }
                $lineas++;
                if ($credito && $this->rnd() < 0.3) {
                    $nuevo = $this->redondear((float) $items->first()->precio_unitario * (0.85 + 0.25 * $this->rnd()), 500);
                    $svc->cambiarPrecioLote($venta, $items->pluck('id')->all(), $nuevo, $vendedor);
                }
            }
            if ($lineas === 0) {
                return; // sin ítems no hay venta (S-46); la vacía se descarta sola
            }
            $this->inc('ventas_items', count($itemIds));
            if ($dejarAbierta) {
                $this->inc('ventas_abiertas');

                return;
            }
            $total = (string) DB::table('venta_items')->where('venta_id', $venta->id)->sum('precio_unitario');

            if ($credito) {
                $svc->cerrar($venta);
                $this->inc('ventas_credito_items');
                $this->programarAbonos($venta->id, $cli, $total, $dia);
            } else {
                $pagos = $this->pagosVenta($total);
                $svc->cerrar($venta, $pagos);
                $this->inc('ventas_contado');
                if (count($this->recientes) > 400) {
                    array_shift($this->recientes);
                }
                if ($this->rnd() < 0.35) {
                    $this->recientes[] = ['venta' => $venta, 'items' => $itemIds, 'dia' => $fecha];
                }
            }
        } catch (ReglaInventarioException|Throwable $e) {
            $this->inc('errores_venta');
            if ($this->cnt['errores_venta'] <= 8) {
                $this->info('Venta omitida: '.$e->getMessage());
            }
        }
    }

    private function clienteSkew(): int
    {
        $n = count($this->clientesActivos);

        return $this->clientesActivos[(int) floor($n * ($this->rnd() ** 1.7))];
    }

    private function cuentaAleatoria(): CuentaPago
    {
        return $this->rnd() < 0.5 ? $this->efectivo : $this->cuentas[mt_rand(0, count($this->cuentas) - 1)];
    }

    private function pagosVenta(string $total): array
    {
        if ($this->rnd() < 0.1 && bccomp($total, '2000', 2) > 0) {
            $a = bcdiv(bcmul($total, (string) (0.3 + 0.4 * $this->rnd()), 0), '1', 2);
            $b = bcsub($total, $a, 2);
            if (bccomp($a, '0', 2) > 0 && bccomp($b, '0', 2) > 0) {
                return [
                    ['cuenta_pago_id' => $this->efectivo->id, 'valor' => $a],
                    ['cuenta_pago_id' => $this->cuentas[mt_rand(1, count($this->cuentas) - 1)]->id, 'valor' => $b, 'referencia' => $this->rnd() < 0.5 ? 'TR-'.mt_rand(100000, 999999) : null],
                ];
            }
        }
        $cuenta = $this->rnd() < 0.7 ? $this->efectivo : $this->cuentas[mt_rand(1, count($this->cuentas) - 1)];

        return [['cuenta_pago_id' => $cuenta->id, 'valor' => $total]];
    }

    /* ───────────────────────── abonos ───────────────────────── */

    private function programarAbonos(int $ventaId, int $clienteId, string $total, Carbon $dia): void
    {
        $this->pendVenta[$ventaId] = $total;
        $plazo = $this->plazoCliente[$clienteId] ?? 30;
        $r = $this->rnd();
        $en = fn (float $a, float $b) => $dia->copy()->addDays((int) round($plazo * ($a + ($b - $a) * $this->rnd())))->toDateString();
        if ($r < 0.45) {
            $this->agendaAbonos[$en(0.2, 1.6)][] = [$ventaId, $clienteId, 1.0];
        } elseif ($r < 0.72) {
            $this->agendaAbonos[$en(0.1, 0.9)][] = [$ventaId, $clienteId, 0.3 + 0.35 * $this->rnd()];
            if ($this->rnd() < 0.5) {
                $this->agendaAbonos[$en(1.0, 2.2)][] = [$ventaId, $clienteId, 1.0];
            }
        } elseif ($r < 0.8) {
            $this->agendaAbonos[$en(0.3, 1.2)][] = [$ventaId, $clienteId, 0.2 + 0.3 * $this->rnd()];
        }
    }

    private function abonosDelDia(string $fecha, Carbon $dia, AbonoService $abonos, CarteraService $cartera): void
    {
        foreach ($this->agendaAbonos[$fecha] ?? [] as [$ventaId, $clienteId, $fr]) {
            Carbon::setTestNow($this->hora($dia, mt_rand(9, 17), mt_rand(0, 59)));
            $cliente = Cliente::find($clienteId);
            $pend = $this->pendVenta[$ventaId] ?? '0';
            if (! $cliente || bccomp($pend, '0', 2) <= 0) {
                continue;
            }
            $valor = $fr >= 1.0 ? $pend : (string) max(1000, floor((float) $pend * $fr / 1000) * 1000);
            if (bccomp($valor, $pend, 2) > 0) {
                $valor = $pend;
            }
            $cuenta = $this->cuentaAleatoria();
            $ref = $cuenta->esEfectivo() ? null : 'TR-'.mt_rand(100000, 999999);
            try {
                $abonos->registrar($cliente, $fecha, $valor, $cuenta, $ref, null, $this->pick($this->mostradores), $ventaId);
                $this->pendVenta[$ventaId] = bcsub($pend, $valor, 2);
                $this->inc('abonos_clientes');
            } catch (ReglaInventarioException $e) {
                try {
                    $real = $cartera->pendienteDeVenta($cliente, $ventaId);
                    if ($real !== null && bccomp($real, '1', 2) >= 0) {
                        $abonos->registrar($cliente, $fecha, $real, $cuenta, $ref, null, $this->pick($this->mostradores), $ventaId);
                        $this->pendVenta[$ventaId] = '0';
                        $this->inc('abonos_clientes');
                    }
                } catch (Throwable) {
                    $this->inc('errores_abono');
                }
            }
        }
        unset($this->agendaAbonos[$fecha]);
    }

    private function pagosDelDia(string $fecha, Carbon $dia, PagoService $pagos): void
    {
        foreach ($this->agendaPagos[$fecha] ?? [] as [$ingresoId, $provId, $fr]) {
            Carbon::setTestNow($this->hora($dia, mt_rand(10, 16), mt_rand(0, 59)));
            $pend = $this->pendIngreso[$ingresoId] ?? '0';
            if (bccomp($pend, '0', 2) <= 0) {
                continue;
            }
            $valor = $fr >= 1.0 ? $pend : (string) max(1000, floor((float) $pend * $fr / 1000) * 1000);
            if (bccomp($valor, $pend, 2) > 0) {
                $valor = $pend;
            }
            $cuenta = $this->rnd() < 0.35 ? $this->efectivo : $this->cuentas[mt_rand(1, count($this->cuentas) - 1)];
            try {
                $pagos->registrar(Proveedor::find($provId), [
                    'fecha' => $fecha, 'valor' => $valor, 'cuenta_pago_id' => $cuenta->id,
                    'referencia' => $cuenta->esEfectivo() ? null : 'CE-'.mt_rand(10000, 99999), 'nota' => null, 'ingreso_id' => $ingresoId,
                ], $this->pick($this->logisticas));
                $this->pendIngreso[$ingresoId] = bcsub($pend, $valor, 2);
                $this->inc('pagos_proveedores');
            } catch (ReglaInventarioException|Throwable) {
                $this->inc('pagos_omitidos'); // p. ej. la remisión ya quedó cubierta por una factura
            }
        }
        unset($this->agendaPagos[$fecha]);
    }

    /* ───────────────────────── reversos y ajustes ───────────────────────── */

    private function devoluciones(Carbon $dia, ReversoService $reversos, string $fecha): void
    {
        if (! $this->recientes) {
            return;
        }
        $n = $this->rnd() < 0.5 ? mt_rand(1, 3) : 0;
        for ($i = 0; $i < $n; $i++) {
            $k = mt_rand(0, count($this->recientes) - 1);
            $x = $this->recientes[$k];
            array_splice($this->recientes, $k, 1);
            if (Carbon::parse($x['dia'])->gt($dia) || ! $x['items']) {
                continue;
            }
            Carbon::setTestNow($this->hora($dia, mt_rand(10, 17), mt_rand(0, 59)));
            try {
                $item = $this->rnd() < 0.6 ? $this->pick($x['items']) : null;
                $reversos->reversar($x['venta'], TipoReverso::Devolucion, $this->pick(['Cliente devolvió: no era la pieza', 'Pieza defectuosa', 'Referencia equivocada', 'Cliente desistió de la compra', 'No cumple la medida']), $item, $this->pick($this->mostradores));
                $this->inc('devoluciones');
                // La unidad vuelve al inventario: se reconstruye el stock de las referencias afectadas desde la base.
                $this->resincronizar(DB::table('venta_items as vi')->join('unidades as u', 'u.id', '=', 'vi.unidad_id')->where('vi.venta_id', $x['venta']->id)->pluck('u.referencia_id')->unique()->all());
            } catch (ReglaInventarioException|Throwable) {
                $this->inc('errores_devolucion');
            }
        }
    }

    /** @param list<int> $refs */
    private function resincronizar(array $refs): void
    {
        foreach ($refs as $id) {
            if (isset($this->stock[$id])) {
                $this->stock[$id] = 0;
                $real = (int) DB::table('referencias')->where('id', $id)->value('existencia');
                $this->quitarVendible($id);
                $this->sumarStock($id, $real);
            }
        }
    }

    private function ajustesDelDia(Carbon $dia, string $fecha, AjusteService $svc): void
    {
        $usuario = $this->pick($this->logisticas);
        // Reintegros programados.
        foreach ($this->agendaReintegros[$fecha] ?? [] as $codigos) {
            Carbon::setTestNow($this->hora($dia, mt_rand(10, 16), mt_rand(0, 59)));
            try {
                $svc->reintegrar(MotivoAjuste::ErrorDeRegistro, null, array_map(fn ($c) => ['codigo' => $c, 'metodo_captura' => 'escaneado'], $codigos), $usuario);
                $this->inc('reintegros', count($codigos));
                $refs = DB::table('unidades')->whereIn('codigo_barras', $codigos)->pluck('referencia_id')->unique()->all();
                $this->resincronizar($refs);
            } catch (Throwable) {
                $this->inc('errores_ajuste');
            }
        }
        unset($this->agendaReintegros[$fecha]);

        if ($this->rnd() < 0.55 && $this->vend) {
            Carbon::setTestNow($this->hora($dia, mt_rand(12, 17), mt_rand(0, 59)));
            $ref = $this->vend[mt_rand(0, count($this->vend) - 1)];
            $n = min($this->stock[$ref], mt_rand(1, 3));
            $codigos = Unidad::where('referencia_id', $ref)->where('estado', EstadoUnidad::Disponible)->where('id', '>', $this->minUnidad)->limit($n)->pluck('codigo_barras')->all();
            if ($codigos) {
                $motivo = $this->pick([MotivoAjuste::Garantia, MotivoAjuste::Dano, MotivoAjuste::Perdida, MotivoAjuste::FaltanteInventario, MotivoAjuste::DevolucionProveedor, MotivoAjuste::Otro]);
                try {
                    $svc->retirar($motivo, $motivo->exigeNota() ? 'Retiro por revisión del estante' : null, array_map(fn ($c) => ['codigo' => $c, 'metodo_captura' => 'escaneado'], $codigos), $usuario);
                    $this->inc('bajas', count($codigos));
                    $this->sumarStock($ref, -count($codigos));
                    if ($this->rnd() < 0.25) {
                        $en = $dia->copy()->addDays(mt_rand(1, 12))->toDateString();
                        $this->agendaReintegros[$en][] = $codigos;
                    }
                } catch (Throwable) {
                    $this->inc('errores_ajuste');
                }
            }
        }
        if ($this->rnd() < 0.15 && $this->R) {
            Carbon::setTestNow($this->hora($dia, mt_rand(12, 17), mt_rand(0, 59)));
            $ref = array_rand($this->R);
            $q = mt_rand(1, 6);
            try {
                $svc->alta($this->pick([MotivoAjuste::SobranteInventario, MotivoAjuste::SinFactura]), null, $ref, $q, MetodoCaptura::Digitado, $usuario);
                $this->sumarStock($ref, $q);
                $this->inc('altas', $q);
            } catch (Throwable) {
                $this->inc('errores_ajuste');
            }
        }
    }

    /* ───────────────────────── caja ───────────────────────── */

    private function cajaDelDia(Carbon $dia, bool $esHoy, MovimientoCajaService $movs, EmpleadoService $emp, CajaService $caja, CierreCajaService $cierres, string $fecha, string $ultimoCerrable): void
    {
        $dow = (int) $dia->dayOfWeek;
        $nMov = $dow === 0 ? mt_rand(0, 2) : mt_rand(5, 13);
        $rangos = ['vario' => [10000, 400000], 'fijo' => [80000, 2500000], 'financiero' => [200000, 3000000], 'ingreso_externo' => [100000, 2000000], 'otro_ingreso' => [20000, 600000]];
        $conceptos = [
            'vario' => ['Domicilio mensajería', 'Almuerzos', 'Encomienda a Cali', 'Comisión mecánico', 'Papelería', 'Insumos de aseo', 'Consignación a proveedor', 'Devolución a cliente', 'Tinto y agua'],
            'fijo' => ['Pago servicio', 'Nómina quincena', 'Arriendo', 'Seguridad social', 'Asesoría', 'Impuesto'],
            'financiero' => ['Cuota crédito', 'Intereses', 'Comisión bancaria'],
            'ingreso_externo' => ['Efectivo de caja general', 'Reposición de caja'],
            'otro_ingreso' => ['Servicio de torno', 'Mantenimiento de arranque', 'Reparación de alternador', 'Otros servicios'],
        ];
        for ($i = 0; $i < $nMov; $i++) {
            $grupo = $this->mover(['vario', 'fijo', 'financiero', 'ingreso_externo', 'otro_ingreso'], [48, 14, 5, 13, 20]);
            if (empty($this->categoriasCaja[$grupo])) {
                continue;
            }
            $cat = $this->pick($this->categoriasCaja[$grupo]);
            $cuenta = $cat->grupo->soloEfectivo() ? $this->efectivo : $this->cuentaAleatoria();
            [$lo, $hi] = $rangos[$grupo];
            Carbon::setTestNow($this->hora($dia, mt_rand(8, 18), mt_rand(0, 59)));
            try {
                $movs->registrar([
                    'fecha' => $fecha, 'categoria_caja_id' => $cat->id,
                    'concepto' => $this->pick($conceptos[$grupo]), 'valor' => $this->redondear($lo + ($hi - $lo) * ($this->rnd() ** 2), 1000),
                    'cuenta_pago_id' => $cuenta->id, 'referencia' => $cuenta->esEfectivo() ? null : 'MV-'.mt_rand(1000, 99999),
                ], $this->pick($this->mostradores));
                $this->inc('movimientos_caja');
            } catch (Throwable) {
                $this->inc('errores_caja');
            }
        }

        // Empleados: préstamos y abonos.
        if ($this->empleados && $dow !== 0) {
            if ($this->rnd() < 0.18) {
                $e = $this->pick($this->empleados);
                Carbon::setTestNow($this->hora($dia, mt_rand(9, 17), mt_rand(0, 59)));
                try {
                    $v = $this->redondear(mt_rand(40000, 600000), 10000);
                    $emp->registrarPrestamo($e, ['valor' => $v, 'nota' => $this->pick(['Adelanto', 'Calamidad', 'Libranza', null])], $this->pick($this->mostradores));
                    $this->saldoEmp[$e->id] = bcadd($this->saldoEmp[$e->id], (string) $v, 2);
                    $this->inc('prestamos_empleado');
                } catch (Throwable) {
                    $this->inc('errores_empleado');
                }
            }
            if ($this->rnd() < 0.22) {
                $e = $this->pick($this->empleados);
                $saldo = $this->saldoEmp[$e->id];
                if (bccomp($saldo, '1000', 2) >= 0) {
                    Carbon::setTestNow($this->hora($dia, mt_rand(9, 17), mt_rand(0, 59)));
                    $parcial = $this->rnd() < 0.6;
                    $v = $parcial ? (string) max(1000, floor((float) $saldo * (0.2 + 0.5 * $this->rnd()) / 1000) * 1000) : $saldo;
                    $forma = $this->rnd() < 0.5 ? FormaAbonoEmpleado::Nomina : FormaAbonoEmpleado::Caja;
                    try {
                        $emp->registrarAbono($e, ['valor' => $v, 'forma' => $forma->value, 'cuenta_pago_id' => $forma === FormaAbonoEmpleado::Caja ? $this->efectivo->id : null, 'nota' => null], $this->pick($this->mostradores));
                        $this->saldoEmp[$e->id] = bcsub($saldo, $v, 2);
                        $this->inc('abonos_empleado');
                    } catch (Throwable) {
                        $this->inc('errores_empleado');
                    }
                }
            }
        }

        // Cierre del día (hasta donde no haya ventas abiertas ajenas).
        if (! $esHoy && $fecha <= $ultimoCerrable) {
            Carbon::setTestNow($this->hora($dia, 19, mt_rand(0, 40)));
            try {
                $res = $caja->resumenDia($fecha);
                $esperado = (string) ($res['efectivo_esperado'] ?? '0');
                $dif = $this->rnd() < 0.6 ? 0 : $this->pick([-20000, -5000, -2000, 1000, 3000, 10000]);
                $contado = bcadd($esperado, (string) $dif, 2);
                if (bccomp($contado, '0', 2) < 0) {
                    $contado = '0';
                }
                $cierres->cerrar($fecha, $contado, $dif !== 0 ? 'Diferencia en el arqueo' : null, $this->pick($this->mostradores));
                $this->inc('cierres_caja');
            } catch (Throwable $e) {
                $this->inc('errores_cierre');
                if ($this->cnt['errores_cierre'] <= 3) {
                    $this->info("Cierre {$fecha}: ".$e->getMessage());
                }
            }
        }
    }
}
