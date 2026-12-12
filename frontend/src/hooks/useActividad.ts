import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '../api/cliente'
import type { PaginaActividad, ResumenActividad, TipoActividad } from '../api/tipos'

/**
 * S-180: historial de actividad del administrador. El estado vive solo en TanStack Query (clave `['actividad', …]`).
 * El resumen («sin ver») se pide cada 30 s y al volver el foco; sin websockets.
 */
export const INTERVALO_RESUMEN = 30_000
/** La campana muestra pocas filas: el panel no crece con todo el historial. */
export const EVENTOS_CAMPANA = 8
/** La pantalla Actividad muestra una página y pide la siguiente solo al cambiar. */
export const EVENTOS_PAGINA = 20

export function useResumenActividad(habilitado: boolean) {
  return useQuery({
    queryKey: ['actividad', 'resumen'],
    queryFn: async () => (await api.get<ResumenActividad>('/actividad/resumen')).data,
    enabled: habilitado,
    staleTime: 0,
    refetchInterval: habilitado ? INTERVALO_RESUMEN : false,
    refetchOnWindowFocus: 'always',
  })
}

/** Una página de la campana. Se vuelve a pedir la primera cuando el resumen dice que llegó uno nuevo (`ultimoId`). */
export function useUltimosEventos(habilitado: boolean, ultimoId: number | null | undefined, cursor: number | null) {
  return useQuery({
    queryKey: ['actividad', 'campana', ultimoId ?? 0, cursor ?? 0],
    queryFn: async () => (await api.get<PaginaActividad>('/actividad', {
      params: { por_pagina: EVENTOS_CAMPANA, antes_de: cursor ?? undefined },
    })).data,
    enabled: habilitado,
    staleTime: INTERVALO_RESUMEN,
    placeholderData: keepPreviousData,
  })
}

/** Marca visto hasta un evento (el servidor nunca retrocede). Refresca el resumen. */
export function useMarcarVista() {
  const cliente = useQueryClient()
  return useMutation({
    mutationFn: async (hastaId: number) => { await api.post('/actividad/vista', { hasta_id: hastaId }) },
    onSuccess: () => cliente.invalidateQueries({ queryKey: ['actividad', 'resumen'] }),
  })
}

export interface FiltrosActividad {
  usuario_id?: number
  tipo?: TipoActividad
  desde?: string
  hasta?: string
  solo_importantes?: boolean
}

/** Pantalla Actividad: una página por cursor. La siguiente se pide solo al pasar de página (`antes_de`). */
export function useHistorialActividad(filtros: FiltrosActividad, cursor: number | null, habilitado = true) {
  return useQuery({
    queryKey: ['actividad', 'historial', filtros, cursor ?? 0],
    enabled: habilitado,
    queryFn: async () => (await api.get<PaginaActividad>('/actividad', {
      params: {
        por_pagina: EVENTOS_PAGINA,
        antes_de: cursor ?? undefined,
        usuario_id: filtros.usuario_id,
        tipo: filtros.tipo,
        desde: filtros.desde || undefined,
        hasta: filtros.hasta || undefined,
        solo_importantes: filtros.solo_importantes ? 1 : undefined,
      },
    })).data,
    placeholderData: keepPreviousData,
  })
}
