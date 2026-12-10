<?php

namespace App\Services;

use App\Models\Actividad;
use App\Models\User;
use App\Support\RangoFechas;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/**
 * S-180: lectura del historial de actividad (solo admin). Página por cursor (id menor que `antes_de`, id desc), sin
 * repetir ni saltar eventos aunque entren nuevos mientras se lee. «Sin ver» = eventos de OTROS usuarios (o del sistema)
 * posteriores a `users.actividad_vista_id` del admin que consulta: lo propio aparece pero no cuenta.
 */
class ActividadService
{
    public const TOPE_SIN_VER = 100;

    /**
     * @param  array{antes_de?: int|null, por_pagina?: int|null, usuario_id?: int|null, tipo?: string|null, desde?: string|null, hasta?: string|null, solo_importantes?: bool|null}  $filtros
     * @return array{data: Collection<int, Actividad>, siguiente: int|null, sin_ver: int, vista_hasta: int|null}
     */
    public function pagina(array $filtros, User $admin): array
    {
        $porPagina = (int) ($filtros['por_pagina'] ?? 20);

        // Uno de más para saber si hay página siguiente sin contar toda la tabla.
        $filas = Actividad::query()
            ->with('usuario:id,name,rol')
            ->when($filtros['antes_de'] ?? null, fn ($q, $id) => $q->where('id', '<', $id))
            ->when($filtros['usuario_id'] ?? null, fn ($q, $id) => $q->where('usuario_id', $id))
            ->when($filtros['tipo'] ?? null, fn ($q, $tipo) => $q->where('tipo', $tipo))
            ->when($filtros['desde'] ?? null, fn ($q, $dia) => $q->where('created_at', '>=', RangoFechas::inicio($dia)))
            ->when($filtros['hasta'] ?? null, fn ($q, $dia) => $q->where('created_at', '<', RangoFechas::finExclusivo($dia)))
            ->when($filtros['solo_importantes'] ?? false, fn ($q) => $q->where('importante', true))
            ->orderByDesc('id')
            ->limit($porPagina + 1)
            ->get();

        $hayMas = $filas->count() > $porPagina;
        $filas = $filas->take($porPagina)->values();
        $vista = $this->vistaHasta($admin);

        return [
            'data' => $filas,
            'siguiente' => $hayMas ? (int) $filas->last()->id : null,
            'sin_ver' => $this->sinVer($admin, $vista),
            'vista_hasta' => $vista,
        ];
    }

    /** @return array{sin_ver: int, ultimo_id: int|null} Tres consultas por índice: se pide cada 30 s. */
    public function resumen(User $admin): array
    {
        $ultimo = Actividad::query()->max('id');

        return ['sin_ver' => $this->sinVer($admin, $this->vistaHasta($admin)), 'ultimo_id' => $ultimo === null ? null : (int) $ultimo];
    }

    /**
     * Marca como visto hasta `$hastaId`. Solo avanza (nunca retrocede) y va directo a la tabla: no es un dato del negocio,
     * así que no deja auditoría ni actividad (y no toca `updated_at`).
     */
    public function marcarVista(User $admin, int $hastaId): void
    {
        DB::table('users')->where('id', $admin->id)
            ->update(['actividad_vista_id' => DB::raw('GREATEST(COALESCE(actividad_vista_id, 0), '.(int) $hastaId.')')]);
    }

    /** Se lee de la tabla (no del usuario en sesión, que pudo cargarse antes de marcar visto). */
    private function vistaHasta(User $admin): ?int
    {
        $vista = DB::table('users')->where('id', $admin->id)->value('actividad_vista_id');

        return $vista === null ? null : (int) $vista;
    }

    /** Cuenta hasta TOPE_SIN_VER (la campana muestra «99+»): sin tope, un admin que nunca abre la pestaña contaría toda la tabla cada 30 s. */
    private function sinVer(User $admin, ?int $vista): int
    {
        $ids = Actividad::query()
            ->select('id')
            ->where('id', '>', (int) $vista)
            ->where(fn ($q) => $q->whereNull('usuario_id')->orWhere('usuario_id', '!=', $admin->id))
            ->limit(self::TOPE_SIN_VER);

        return DB::query()->fromSub($ids, 'sin_ver')->count();
    }
}
