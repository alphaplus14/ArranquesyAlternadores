import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '../api/cliente'
import type { PaginaActividad, ResumenActividad, TipoActividad } from '../api/tipos'

/**
 * S-180: historial de actividad del administrador. El estado vive solo en TanStack Query (clave `['actividad', …]`).
 * El resumen («sin ver») se pide cada 30 s y al volver el foco; sin websockets.
 */
export const INTERVALO_RESUMEN = 30_000
export const EVENTOS_CAMPANA = 20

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

/** Los últimos eventos para la campana. Se vuelve a pedir cuando el resumen dice que llegó uno nuevo (`ultimoId`). */
export function useUltimosEventos(habilitado: boolean, ultimoId: number | null | undefined) {
  return useQuery({
    queryKey: ['actividad', 'campana', ultimoId ?? 0],
    queryFn: async () => (await api.get<PaginaActividad>('/actividad', { params: { por_pagina: EVENTOS_CAMPANA } })).data,
    enabled: habilitado,
    staleTime: INTERVALO_RESUMEN,
    placeholderData: (previo) => previo,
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

/** Pantalla Actividad: páginas por cursor («Cargar más» pide `antes_de` con el `siguiente` recibido). */
export function useHistorialActividad(filtros: FiltrosActividad, habilitado = true) {
  return useInfiniteQuery({
    queryKey: ['actividad', 'historial', filtros],
    enabled: habilitado,
    queryFn: async ({ pageParam }) => (await api.get<PaginaActividad>('/actividad', {
      params: {
        por_pagina: EVENTOS_CAMPANA,
        antes_de: pageParam ?? undefined,
        usuario_id: filtros.usuario_id,
        tipo: filtros.tipo,
        desde: filtros.desde || undefined,
        hasta: filtros.hasta || undefined,
        solo_importantes: filtros.solo_importantes ? 1 : undefined,
      },
    })).data,
    initialPageParam: null as number | null,
    getNextPageParam: (ultima) => ultima.siguiente,
  })
}
