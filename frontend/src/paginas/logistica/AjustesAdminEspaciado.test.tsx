import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'

// RF-23: el admin abre «Historial de movimientos» SIN ?p=; las clases de la página y del panel (que fijan el
// espaciado del selector «Sección» y los filtros) deben ser las mismas en el primer render y tras cambiar de pestaña.
const get = vi.hoisted(() => vi.fn())
vi.mock('../../api/cliente', async (original) => {
  const real = await original<typeof import('../../api/cliente')>()
  return { ...real, api: { ...real.api, get } }
})
vi.mock('../../auth/AuthProvider', () => ({ useAuth: () => ({ tieneRol: () => true, usuario: { rol: 'admin' } }) }))

import Ajustes from './Ajustes'

function montar() {
  get.mockReset()
  const vacia = { data: { data: [], current_page: 1, last_page: 1, per_page: 25, total: 0, from: null, to: null } }
  get.mockImplementation(async (url: string) => (/ajustes|movimientos/.test(url) ? vacia : { data: [] }))
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const { container } = render(<MemoryRouter initialEntries={['/logistica/ajustes']}><QueryClientProvider client={qc}><Ajustes /></QueryClientProvider></MemoryRouter>)
  return container
}
const clases = (c: HTMLElement) => ({ pagina: c.firstElementChild?.className, panel: c.querySelector('section')?.className })

describe('Historial de movimientos (admin): estructura de espaciado', () => {
  it('el primer render ya usa el panel de tabla fija, igual que tras pasar a «Por producto» y volver', async () => {
    const c = montar()
    await screen.findByRole('heading', { name: 'Historial de movimientos' })
    const primero = clases(c)
    expect(primero.panel).toContain('panel-movimientos')
    expect(primero.pagina).toContain('pagina-tabla-fija')

    await userEvent.click(screen.getByRole('radio', { name: 'Por producto' }))
    expect(clases(c)).toEqual(primero)
    await userEvent.click(screen.getByRole('radio', { name: 'Historial' }))
    expect(clases(c)).toEqual(primero)
  })
})
