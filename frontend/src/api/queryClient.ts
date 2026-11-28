import { QueryClient } from '@tanstack/react-query'

/** Cliente de caché único de la app (main.tsx lo entrega al provider; AuthProvider lo vacía). */
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: 1, refetchOnWindowFocus: false, staleTime: 10_000 },
  },
})

/**
 * La caché es del navegador, no de la sesión: al entrar o salir se vacía entera para que un usuario
 * no vea lo que cargó el anterior (cuentas con dueño del admin, la venta abierta de otro, etc.).
 */
export function limpiarCache(cliente: QueryClient = queryClient): void {
  cliente.clear()
}
