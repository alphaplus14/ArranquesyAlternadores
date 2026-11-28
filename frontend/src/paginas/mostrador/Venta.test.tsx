import { render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// RF-06 / S-46: tras partir la pantalla en piezas, sin ventas abiertas entra en un borrador de contado listo para escanear.
const get = vi.hoisted(() => vi.fn())
vi.mock('../../api/cliente', async (original) => {
  const real = await original<typeof import('../../api/cliente')>()
  return { ...real, api: { ...real.api, get } }
})
vi.mock('../../auth/AuthProvider', () => ({
  useAuth: () => ({ usuario: { id: 2, name: 'Caja', rol: 'mostrador' }, tieneRol: (...r: string[]) => r.includes('mostrador') }),
}))
vi.mock('../../componentes/Avisos', () => ({ useAviso: () => ({ mostrar: vi.fn(), limpiar: vi.fn() }), useAvisoTexto: () => vi.fn() }))

import Venta from './Venta'

beforeEach(() => {
  vi.stubGlobal('matchMedia', (q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }))
  get.mockReset()
  get.mockImplementation(async (url: string) => {
    if (url === '/ventas') return { data: { data: [], current_page: 1, last_page: 1, per_page: 15, total: 0, from: null, to: null } }
    return { data: [] }
  })
})

describe('Venta de mostrador (render básico)', () => {
  it('sin ventas abiertas muestra el borrador de contado, el lector y las acciones de nueva venta', async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    render(<MemoryRouter><QueryClientProvider client={qc}><Venta /></QueryClientProvider></MemoryRouter>)
    expect(screen.getByRole('heading', { level: 1, name: 'Venta de mostrador' })).toBeTruthy()
    expect(await screen.findByRole('heading', { level: 2, name: 'Nueva venta' })).toBeTruthy()
    expect(screen.getByText(/se crea con el primer escaneo/)).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Nueva venta a crédito' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Buscar sin escáner' })).toBeNull()
  })
})
