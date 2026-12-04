import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// RF-25 / S-157 (provisional): configuración de la vigencia del cuadre por registro (solo admin).
const get = vi.hoisted(() => vi.fn())
const put = vi.hoisted(() => vi.fn())
vi.mock('../../api/cliente', async (original) => {
  const real = await original<typeof import('../../api/cliente')>()
  return { ...real, api: { ...real.api, get, put } }
})

import Configuracion from './Configuracion'

function servir(cuadre: { desde: string | null; activo_hoy: boolean }) {
  get.mockImplementation(async (url: string) => {
    if (url === '/configuracion/cuadre-por-registro') return { data: { ...cuadre, hoy: '2026-12-10' } }
    if (url === '/configuracion/stock-minimo') return { data: { valor: null } }
    if (url === '/configuracion/dias-sin-movimiento') return { data: { valor: 120 } }
    return { data: { valor: '135000' } }
  })
}
function pintar() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(<QueryClientProvider client={qc}><MemoryRouter><Configuracion /></MemoryRouter></QueryClientProvider>)
  return userEvent.setup()
}

beforeEach(() => { get.mockReset(); put.mockReset() })

describe('S-157: vigencia del cuadre por registro (Configuración)', () => {
  it('explica qué cambia y que lo anterior no se toca, y guarda la fecha elegida', async () => {
    servir({ desde: null, activo_hoy: false })
    put.mockResolvedValue({ data: { desde: '2026-12-15', activo_hoy: false, hoy: '2026-12-10' } })
    const u = pintar()
    const tarjeta = (await screen.findByRole('heading', { name: 'Cuadre de caja por registro' }, { timeout: 5000 })).closest('section') as HTMLElement
    expect(tarjeta.textContent).toMatch(/Lo anterior no se toca/)
    expect(tarjeta.textContent).toMatch(/no pide forma de pago/)
    expect(tarjeta.textContent).toMatch(/transferencia/)
    const campo = tarjeta.querySelector('#cuadre-desde') as HTMLInputElement
    const guardar = tarjeta.querySelector('button.primario') as HTMLButtonElement
    expect(guardar.disabled).toBe(true) // sin cambios
    await u.type(campo, '2026-12-15')
    expect(guardar.disabled).toBe(false)
    await u.click(guardar)
    await waitFor(() => expect(put).toHaveBeenCalledWith('/configuracion/cuadre-por-registro', { desde: '2026-12-15' }))
  })

  it('una vigencia que ya rige no se puede cambiar ni desactivar', async () => {
    servir({ desde: '2026-12-10', activo_hoy: true })
    pintar()
    const tarjeta = (await screen.findByRole('heading', { name: 'Cuadre de caja por registro' }, { timeout: 5000 })).closest('section') as HTMLElement
    await waitFor(() => expect(tarjeta.textContent).toMatch(/Rige desde el/))
    expect((tarjeta.querySelector('#cuadre-desde') as HTMLInputElement).disabled).toBe(true)
    expect((tarjeta.querySelector('button.primario') as HTMLButtonElement).disabled).toBe(true)
  })
})
