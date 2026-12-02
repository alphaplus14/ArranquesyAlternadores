<?php

namespace App\Services;

use App\Exceptions\ReglaInventarioException;
use App\Models\Referencia;
use App\Models\Unidad;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Support\Facades\DB;

/**
 * S-26: desactivar y reactivar referencias (admin y logística). No se borran: tienen historial
 * de ingresos, ventas y auditoría. No cambia existencias ni unidades; el cambio de `activo` queda
 * en auditoría (trait Auditable).
 */
class ReferenciaService
{
    /** Solo sin unidades disponibles: bloquea la fila para que un ingreso no la cambie a la vez. */
    public function desactivar(Referencia $referencia): Referencia
    {
        return DB::transaction(function () use ($referencia) {
            $bloqueada = Referencia::query()->lockForUpdate()->findOrFail($referencia->id);

            if ($bloqueada->existencia > 0) {
                $n = $bloqueada->existencia;
                throw new ReglaInventarioException(
                    "Tiene {$n} ".($n === 1 ? 'unidad disponible' : 'unidades disponibles').'; no se puede desactivar.',
                    422,
                    ['motivo' => 'con_existencia', 'existencia' => $n],
                );
            }

            if ($bloqueada->activo) {
                $bloqueada->activo = false;
                $bloqueada->save();
            }

            return $bloqueada;
        });
    }

    public function reactivar(Referencia $referencia): Referencia
    {
        if (! $referencia->activo) {
            $referencia->activo = true;
            $referencia->save();
        }

        return $referencia;
    }

    /**
     * S-134 (RF-20, RF-28): sugerencias para el lector de un ingreso. SOLO referencias activas del proveedor
     * del documento, por código del proveedor, código de barras del producto, código del local (de una unidad)
     * o descripción. Lo exacto va primero; luego el prefijo y la relevancia de `buscarTexto`. Dos consultas
     * indexadas (código exacto y texto), máximo `$limite` filas, sin N+1.
     *
     * @return Collection<int, Referencia>
     */
    public function buscarDeProveedor(int $proveedorId, string $q, int $limite = 10): Collection
    {
        $q = trim($q);
        $base = fn () => Referencia::query()->activas()->where('referencias.proveedor_id', $proveedorId);

        // Exactas: referencia del proveedor, código de barras del producto o código del local de una unidad.
        $exactas = $base()
            ->where(fn ($w) => $w->where('referencias.codigo_referencia', $q)
                ->orWhere('referencias.codigo_fabricante', $q)
                ->orWhereIn('referencias.id', Unidad::query()->where('codigo_barras', $q)->select('referencia_id')))
            ->orderBy('referencias.codigo_referencia')
            ->limit($limite)
            ->get();

        $resto = $exactas->count() >= $limite
            ? new Collection()
            : $base()->whereNotIn('referencias.id', $exactas->modelKeys())->buscarTexto($q)->limit($limite - $exactas->count())->get();

        $todas = $exactas->concat($resto)->values();
        $todas->load('proveedor:id,nombre');

        return $todas;
    }
}
