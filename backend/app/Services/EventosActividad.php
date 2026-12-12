<?php

namespace App\Services;

use App\Enums\MotivoAjuste;
use App\Enums\TipoActividad;
use App\Enums\TipoAjuste;
use App\Enums\TipoReverso;
use App\Models\AjusteInventario;
use App\Models\Cliente;
use App\Models\CuentaPago;
use App\Models\Empleado;
use App\Models\ReciboAbono;
use App\Models\Reverso;
use App\Models\User;
use App\Models\Venta;
use App\Support\FrasesActividad as F;
use Illuminate\Support\Facades\DB;

/**
 * S-180: eventos de las operaciones que escriben VARIAS filas (un observador vería cada fila por separado, o la vería
 * antes de que existan sus partes). El servicio de la operación llama aquí una vez, al final de su transacción: una
 * operación = un evento. Las operaciones de una sola fila las registran los observadores (ActividadServiceProvider).
 */
class EventosActividad
{
    private const MOTIVOS_AJUSTE = [
        'garantia' => 'Garantía',
        'devolucion_proveedor' => 'Devolución a proveedor',
        'dano' => 'Daño',
        'perdida' => 'Pérdida',
        'faltante_inventario' => 'Faltante de inventario',
        'error_de_registro' => 'Error de registro',
        'sobrante_inventario' => 'Sobrante de inventario',
        'sin_factura' => 'Sin factura',
        'otro' => 'Otro',
    ];

    public function __construct(private readonly RegistroActividad $registro) {}

    /**
     * Corre una operación compuesta sin eventos sueltos; quien llama registra después uno solo.
     *
     * @template T
     *
     * @param  callable(): T  $operacion
     * @return T
     */
    public function callando(callable $operacion): mixed
    {
        return $this->registro->callando($operacion);
    }

    /* ───────────── Ventas y devoluciones ───────────── */

    /**
     * Un reverso de RF-07 (ReversoService::reversar): anulación de un registro de solo valor (S-73), corrección de captura
     * en una venta abierta (S-152), devolución o anulación de ítems de una venta cerrada.
     */
    public function reverso(Reverso $reverso, Venta $venta): void
    {
        if ($this->registro->callado()) {
            return; // «Quitar todas»: el evento único lo registra quien llama; no armar el texto de cada unidad
        }

        $motivo = $reverso->motivo === ReversoService::MOTIVO_CORRECCION_CAPTURA ? '' : F::motivo($reverso->motivo);

        if ($venta->esSoloValor()) {
            $this->registro->registrar(
                TipoActividad::Venta, 'anulo',
                "anuló la venta a crédito #{$venta->id} de {$this->cliente($venta->cliente_id)} por ".F::pesos($venta->valor_total).$motivo,
                'ventas', $venta->id, importante: true,
                detalle: $venta->tipo_documento?->descripcion($venta->factura_contapyme),
                usuarioId: $reverso->usuario_id,
            );

            return;
        }

        [$cantidad, $valor, $productos] = $this->itemsDeReversos([$reverso->id]);
        $unidades = F::cantidad($cantidad, 'producto', 'productos');

        [$accion, $resumen] = match (true) {
            $reverso->es_correccion_captura => ['quito', "quitó {$unidades} de la venta abierta #{$venta->id} (corrección de captura)"],
            $reverso->tipo === TipoReverso::Devolucion => ['devolvio', "registró la devolución de {$unidades} de la venta #{$venta->id} por ".F::pesos($valor)],
            default => ['anulo', "anuló {$unidades} de la venta #{$venta->id} por ".F::pesos($valor)],
        };

        $this->registro->registrar(
            TipoActividad::Devolucion, $accion, $resumen.$motivo, 'ventas', $venta->id,
            importante: true, detalle: $productos, usuarioId: $reverso->usuario_id,
        );
    }

    /** S-153: «Quitar todas» deja un reverso por unidad, pero es UNA operación: un solo evento. */
    public function quitoItems(Venta $venta, array $reversos, User $usuario): void
    {
        [$cantidad, $valor, $productos] = $this->itemsDeReversos(array_map(fn (Reverso $r) => $r->id, $reversos));

        $this->registro->registrar(
            TipoActividad::Devolucion, 'quito',
            'quitó '.F::cantidad($cantidad, 'producto', 'productos')." de la venta abierta #{$venta->id} por ".F::pesos($valor).' (corrección de captura)',
            'ventas', $venta->id, importante: true, detalle: $productos, usuarioId: $usuario->id,
        );
    }

    /** S-46 / S-156: ventas abiertas sin productos que pasan a descartadas. Sin `$actor` lo hizo el sistema. */
    public function ventasDescartadas(array $ids, ?User $actor): void
    {
        $lista = implode(', ', array_map(fn ($id) => "#{$id}", $ids));
        $resumen = count($ids) === 1
            ? "descartó la venta #{$ids[0]}, que estaba abierta sin productos"
            : 'descartó '.count($ids)." ventas abiertas sin productos ({$lista})";

        $this->registro->registrar(
            TipoActividad::Venta, 'descarto', $resumen, 'ventas', count($ids) === 1 ? (int) $ids[0] : null,
            usuarioId: $actor?->id,
        );
    }

    /**
     * RF-14 / S-18 / S-42: precio de uno o varios ítems de una venta a crédito abierta.
     *
     * @param  array<int, string>  $anteriores  venta_item_id => precio anterior (solo los que cambiaron)
     */
    public function preciosCambiados(Venta $venta, array $anteriores, string|int|float $nuevo, User $usuario): void
    {
        if ($anteriores === []) {
            return;
        }

        $referencias = DB::table('venta_items as vi')
            ->join('unidades as u', 'u.id', '=', 'vi.unidad_id')
            ->join('referencias as r', 'r.id', '=', 'u.referencia_id')
            ->whereIn('vi.id', array_keys($anteriores))
            ->distinct()->pluck('r.descripcion');
        $producto = $referencias->count() === 1 ? $referencias->first() : F::cantidad($referencias->count(), 'producto', 'productos');
        $antes = array_values(array_unique(array_map(fn ($p) => F::pesos($p), $anteriores)));
        $desde = count($antes) === 1 ? " de {$antes[0]}" : '';
        $cuantos = count($anteriores) === 1 ? '' : ' ('.F::cantidad(count($anteriores), 'unidad', 'unidades').')';

        $this->registro->registrar(
            TipoActividad::Venta, 'cambio_precio',
            "cambió el precio de {$producto}{$cuantos} en la venta a crédito #{$venta->id}{$desde} a ".F::pesos($nuevo),
            'ventas', $venta->id, importante: true, usuarioId: $usuario->id,
        );
    }

    /* ───────────── Cartera ───────────── */

    /** S-140: un recibo repartido en varias facturas o remisiones (con su saldo a favor) es una sola operación. */
    public function reciboRegistrado(ReciboAbono $recibo, int $documentos, string $saldoAFavor): void
    {
        $cuenta = CuentaPago::query()->whereKey($recibo->cuenta_pago_id)->value('nombre');
        $reparto = $documentos > 0 ? ', aplicado a '.F::cantidad($documentos, 'factura o remisión', 'facturas o remisiones') : '';
        $favor = bccomp($saldoAFavor, '0', 2) > 0 ? '; quedan '.F::pesos($saldoAFavor).' de saldo a favor' : '';

        $this->registro->registrar(
            TipoActividad::Cartera, 'registro',
            "registró el recibo #{$recibo->id} de {$this->cliente($recibo->cliente_id)} por ".F::pesos($recibo->valor).($cuenta ? " en {$cuenta}" : '').$reparto.$favor,
            'clientes', $recibo->cliente_id,
            detalle: $recibo->nota ? "Nota: {$recibo->nota}" : null,
            usuarioId: $recibo->usuario_id,
        );
    }

    /** S-140: aplicar saldo a favor a varias facturas (una o más filas por factura) es una sola operación. */
    public function saldoAFavorAplicado(Cliente $cliente, int $documentos, string $total, User $usuario): void
    {
        $this->registro->registrar(
            TipoActividad::Cartera, 'aplico',
            'aplicó '.F::pesos($total)." del saldo a favor de {$cliente->nombre} a ".F::cantidad($documentos, 'factura o remisión', 'facturas o remisiones'),
            'clientes', $cliente->id, usuarioId: $usuario->id,
        );
    }

    /* ───────────── Inventario ───────────── */

    /** RF-21 / S-39: una baja, un reintegro o una entrada por ajuste, con todas sus unidades. */
    public function ajuste(AjusteInventario $ajuste, int $unidades, ?string $referencia = null): void
    {
        $motivo = self::MOTIVOS_AJUSTE[$ajuste->motivo instanceof MotivoAjuste ? $ajuste->motivo->value : (string) $ajuste->motivo] ?? '';
        $cuantas = F::cantidad($unidades, 'unidad', 'unidades');
        $de = $referencia ? " de {$referencia}" : '';

        [$accion, $resumen] = match ($ajuste->tipo) {
            TipoAjuste::Alta => ['alta', "dio entrada a {$cuantas}{$de} por ajuste de inventario"],
            TipoAjuste::Reintegro => ['reintegro', "reintegró {$cuantas} al inventario"],
            default => ['baja', "dio de baja {$cuantas} del inventario"],
        };

        $this->registro->registrar(
            TipoActividad::Inventario, $accion, $resumen.($motivo ? " ({$motivo})" : ''),
            'ajustes_inventario', $ajuste->id,
            detalle: $ajuste->nota ? "Nota: {$ajuste->nota}" : null,
            usuarioId: $ajuste->usuario_id,
        );
    }

    /* ───────────── Empleados ───────────── */

    /** RF-27: crear un empleado, con su saldo de apertura si lo trae (el préstamo de apertura no deja evento propio). */
    public function empleadoCreado(Empleado $empleado, string|int|float|null $apertura, User $usuario): void
    {
        $conApertura = $apertura !== null && bccomp((string) $apertura, '0', 2) > 0 ? ' con saldo de apertura de '.F::pesos($apertura) : '';

        $this->registro->registrar(
            TipoActividad::Empleados, 'creo', "creó el empleado {$empleado->nombre}{$conApertura}",
            'empleados', $empleado->id, usuarioId: $usuario->id,
        );
    }

    /* ───────────── Cargas desde Contapyme (S-168, S-169) ───────────── */

    /**
     * S-169 / B-08: una carga de cartera deja UN solo evento, a nombre de quien la firmó, y sus saldos de clientes y de
     * proveedores quedan dentro de él (la carga corre en silencio). Sin saldos cargados no hay evento.
     */
    public function carteraCargada(int $saldosClientes, string $totalClientes, int $saldosProveedores, string $totalProveedores, User $usuario): void
    {
        $partes = [];
        if ($saldosClientes > 0) {
            $partes[] = F::cantidad($saldosClientes, 'saldo', 'saldos').' de clientes por '.F::pesos($totalClientes);
        }
        if ($saldosProveedores > 0) {
            $partes[] = F::cantidad($saldosProveedores, 'saldo', 'saldos').' de proveedores por '.F::pesos($totalProveedores);
        }
        if ($partes === []) {
            return;
        }

        $this->registro->registrar(
            $saldosClientes > 0 ? TipoActividad::Cartera : TipoActividad::Proveedores, 'cargo',
            'cargó '.implode(' y ', $partes).' desde Contapyme', 'ventas', importante: true, usuarioId: $usuario->id,
        );
    }

    /** S-168 / B-08: una carga de terceros deja UN solo evento, no uno por cliente o proveedor creado. */
    public function tercerosCargados(int $clientes, int $proveedores, User $usuario): void
    {
        if ($clientes + $proveedores === 0) {
            return;
        }
        $detalle = [];
        if ($clientes > 0) {
            $detalle[] = F::cantidad($clientes, 'cliente', 'clientes');
        }
        if ($proveedores > 0) {
            $detalle[] = F::cantidad($proveedores, 'proveedor', 'proveedores');
        }

        $this->registro->registrar(
            TipoActividad::Catalogo, 'cargo',
            'cargó '.F::cantidad($clientes + $proveedores, 'tercero', 'terceros').' desde Contapyme ('.implode(' y ', $detalle).')',
            'clientes', importante: true, usuarioId: $usuario->id,
        );
    }

    /* ───────────── Apoyo ───────────── */

    private function cliente(?int $id): string
    {
        return $id === null ? 'un cliente' : (string) (Cliente::query()->whereKey($id)->value('nombre') ?? "el cliente #{$id}");
    }

    /**
     * Unidades, valor (precios con IVA incluido) y productos de los reversos dados.
     *
     * @param  list<int>  $reversoIds
     * @return array{0: int, 1: string, 2: ?string}
     */
    private function itemsDeReversos(array $reversoIds): array
    {
        $filas = DB::table('reverso_items as ri')
            ->join('venta_items as vi', 'vi.id', '=', 'ri.venta_item_id')
            ->join('unidades as u', 'u.id', '=', 'vi.unidad_id')
            ->join('referencias as r', 'r.id', '=', 'u.referencia_id')
            ->whereIn('ri.reverso_id', $reversoIds)
            ->get(['vi.precio_unitario', 'r.descripcion']);

        $valor = $filas->reduce(fn (string $s, $f) => bcadd($s, (string) $f->precio_unitario, 2), '0');
        $productos = $filas->countBy('descripcion')
            ->map(fn (int $n, string $descripcion) => $n === 1 ? $descripcion : "{$n} × {$descripcion}")
            ->implode(' · ');

        return [$filas->count(), $valor, $productos === '' ? null : $productos];
    }
}
