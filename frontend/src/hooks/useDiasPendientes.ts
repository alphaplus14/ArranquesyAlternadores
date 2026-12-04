import { useQuery } from '@tanstack/react-query'
import { api } from '../api/cliente'
import type { DiaPendiente } from '../api/tipos'

/**
 * S-122: días anteriores a hoy con movimientos y sin cierre vigente. Solo avisa. La franja depende de lo
 * que responda esta consulta y de nada más: no se guarda en ningún estado propio. Se vuelve a consultar
 * al montar, al volver el foco a la pestaña y al reconectar; cerrar o reabrir un día invalida la clave
 * `['caja', ...]` y también la repite.
 */
export function useDiasPendientes(habilitado: boolean) {
  return useQuery({
    queryKey: ['caja', 'dias-pendientes'],
    queryFn: async () => (await api.get<{ data: DiaPendiente[] }>('/caja/dias-pendientes')).data.data,
    enabled: habilitado,
    staleTime: 0,
    refetchOnMount: 'always',
    refetchOnWindowFocus: 'always',
    refetchOnReconnect: 'always',
  })
}
