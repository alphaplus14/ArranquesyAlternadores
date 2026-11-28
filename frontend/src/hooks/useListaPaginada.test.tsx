import { createElement, type ReactNode } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderHook, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { useListaPaginada } from './useListaPaginada'

function envoltorio() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return ({ children }: { children: ReactNode }) => createElement(QueryClientProvider, { client: qc }, children)
}

describe('useListaPaginada (S-65)', () => {
  it('devuelve el error de una carga fallida, distinto de una lista vacía, y reintenta', async () => {
    const traer = vi.fn().mockRejectedValueOnce(new Error('red')).mockResolvedValueOnce({ data: [], current_page: 1, last_page: 1, total: 0 })
    const { result } = renderHook(() => useListaPaginada({ clave: ['prueba'], traer }), { wrapper: envoltorio() })
    await waitFor(() => expect(result.current.error).toBe(true))
    expect(result.current.resultado).toBeUndefined()
    result.current.reintentar()
    await waitFor(() => expect(result.current.error).toBe(false))
    expect(result.current.resultado).toBeDefined()
  })
})
