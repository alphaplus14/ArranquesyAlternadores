import { act, renderHook, waitFor } from '@testing-library/react'
import { QueryClient } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../api/cliente', () => ({
  api: { get: vi.fn(), post: vi.fn() },
  pedirCsrf: vi.fn(async () => {}),
}))
vi.mock('../preferencias/preferencias', () => ({ iniciarPreferencias: vi.fn() }))

import { api } from '../api/cliente'
import { limpiarCache, queryClient } from '../api/queryClient'
import { AuthProvider, useAuth } from './AuthProvider'

const mostrador = { id: 2, name: 'Mostrador', usuario: 'caja', rol: 'mostrador', preferencias: {} }

function envolver({ children }: { children: ReactNode }) {
  return <AuthProvider>{children}</AuthProvider>
}

describe('limpiarCache (C1)', () => {
  it('vacía todas las consultas del cliente', () => {
    const cliente = new QueryClient()
    cliente.setQueryData(['cuentas-pago', false], [{ id: 1 }])
    cliente.setQueryData(['ventas', 'abiertas'], [{ id: 9 }])
    limpiarCache(cliente)
    expect(cliente.getQueryCache().getAll()).toHaveLength(0)
  })
})

describe('AuthProvider y la caché entre sesiones (C1)', () => {
  beforeEach(() => {
    vi.mocked(api.get).mockRejectedValue(new Error('sin sesión'))
    vi.mocked(api.post).mockReset()
    queryClient.clear()
  })

  it('al entrar no queda nada de la sesión anterior', async () => {
    queryClient.setQueryData(['cuentas-pago', false], [{ id: 1, propietario: 'Dueño' }])
    queryClient.setQueryData(['ventas', 'abiertas'], [{ id: 77 }])
    vi.mocked(api.post).mockResolvedValue({ data: mostrador })

    const { result } = renderHook(() => useAuth(), { wrapper: envolver })
    await waitFor(() => expect(result.current.cargando).toBe(false))
    await act(() => result.current.entrar('caja', 'secreto'))

    expect(result.current.usuario?.rol).toBe('mostrador')
    expect(queryClient.getQueryData(['cuentas-pago', false])).toBeUndefined()
    expect(queryClient.getQueryData(['ventas', 'abiertas'])).toBeUndefined()
  })

  it('al salir se vacía la caché', async () => {
    vi.mocked(api.get).mockResolvedValue({ data: mostrador })
    vi.mocked(api.post).mockResolvedValue({ data: {} })

    const { result } = renderHook(() => useAuth(), { wrapper: envolver })
    await waitFor(() => expect(result.current.usuario).not.toBeNull())
    queryClient.setQueryData(['ventas', 'abiertas'], [{ id: 77 }])
    await act(() => result.current.salir())

    expect(result.current.usuario).toBeNull()
    expect(queryClient.getQueryData(['ventas', 'abiertas'])).toBeUndefined()
  })

  it('si POST /logout falla (401/419) igual se limpian la caché y el usuario', async () => {
    vi.mocked(api.get).mockResolvedValue({ data: mostrador })
    vi.mocked(api.post).mockRejectedValue(new Error('419'))

    const { result } = renderHook(() => useAuth(), { wrapper: envolver })
    await waitFor(() => expect(result.current.usuario).not.toBeNull())
    queryClient.setQueryData(['ventas', 'abiertas'], [{ id: 77 }])
    await act(async () => { await result.current.salir().catch(() => {}) })

    expect(result.current.usuario).toBeNull()
    expect(queryClient.getQueryData(['ventas', 'abiertas'])).toBeUndefined()
  })
})
