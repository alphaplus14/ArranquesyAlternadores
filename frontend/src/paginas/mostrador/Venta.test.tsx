import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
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
    expect(screen.getByRole('button', { name: 'Nueva venta de contado' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Nueva venta' })).toBeNull() // el rótulo ya no es ambiguo
    expect(screen.getByRole('button', { name: 'Nueva venta a crédito' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Buscar sin escáner' })).toBeNull()
  })

  describe('RF-06: ventas abiertas', () => {
    const abierta = (id: number, forma_pago = 'contado') => ({
      id, forma_pago, cliente: forma_pago === 'credito' ? { id: 9, nombre: 'Talleres Henry' } : null, factura_contapyme: null, created_at: new Date().toISOString(),
      usuario: { id: 2, name: 'Caja' }, items_count: 1, total: '160000.00',
    })
    const detalle = (id: number) => ({
      id, estado: 'abierta', forma_pago: 'contado', cliente: null, factura_contapyme: null, usuario: { id: 2, name: 'Caja' }, created_at: new Date().toISOString(),
      cerrada_at: null, vence_el: null, items: [], reversos: [], totales: { subtotal: '0.00', base_gravada: '0.00', base_sin_iva: '0.00', iva: '0.00', total: '0.00' }, pagos: [],
    })
    function conVentas(ventas: ReturnType<typeof abierta>[]) {
      get.mockImplementation(async (url: string, cfg?: { params?: { estado?: string } }) => {
        if (url === '/ventas') return { data: { data: cfg?.params?.estado === 'abierta' ? ventas : [], current_page: 1, last_page: 1, per_page: 15, total: 0, from: null, to: null } }
        const m = url.match(/^\/ventas\/(\d+)$/)
        return m ? { data: detalle(Number(m[1])) } : { data: [] }
      })
      const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
      render(<MemoryRouter><QueryClientProvider client={qc}><Venta /></QueryClientProvider></MemoryRouter>)
      return userEvent.setup()
    }

    it('«Ver todas (N)» es un botón con el conteo y la venta activa se marca con aria-current', async () => {
      const u = conVentas([abierta(55025), abierta(55026, 'credito')])
      const grupo = await screen.findByRole('group', { name: 'Ventas abiertas (2)' })
      const ver = within(grupo).getByRole('button', { name: 'Ver todas (2)' })
      expect(ver.tagName).toBe('BUTTON')
      expect(ver.className).toContain('boton-fila')
      await waitFor(() => expect(grupo.querySelectorAll('[aria-current="true"]')).toHaveLength(1))
      expect(grupo.querySelector('[aria-current="true"]')?.textContent).toContain('#55025') // se retoma la primera
      expect(within(grupo).getByText('Ventas abiertas')).toBeTruthy()
      await u.click(ver)
      expect(await screen.findByRole('dialog')).toBeTruthy() // misma acción de siempre: el listado
    })

    it('«Nueva venta de contado» deja un borrador sin llamar al servidor y la franja pasa a no tener venta activa', async () => {
      const u = conVentas([abierta(55025, 'credito')]) // sin una de contado con ítems, la acción no pregunta
      const grupo = await screen.findByRole('group', { name: 'Ventas abiertas (1)' })
      await screen.findByRole('heading', { level: 2, name: 'Venta #55025' }) // primero se retoma la abierta
      await u.click(screen.getByRole('button', { name: 'Nueva venta de contado' }))
      expect(await screen.findByRole('heading', { level: 2, name: 'Nueva venta' })).toBeTruthy()
      expect(grupo.querySelector('.ficha-borrador')?.getAttribute('aria-current')).toBe('true')
    })

    it('con 0 ventas abiertas no hay franja ni «Ver todas»', async () => {
      conVentas([])
      await screen.findByRole('heading', { level: 2, name: 'Nueva venta' })
      expect(screen.queryByRole('group', { name: /Ventas abiertas/ })).toBeNull()
      expect(screen.queryByRole('button', { name: /Ver todas/ })).toBeNull()
    })
  })
})

