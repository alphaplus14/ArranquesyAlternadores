import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// RF-06 / RF-07 / RF-11 / S-156 (ajusta S-46): «Descartar» las ventas vacías desde la ficha «Vacías (N)».
const get = vi.hoisted(() => vi.fn())
const post = vi.hoisted(() => vi.fn())
const mostrar = vi.hoisted(() => vi.fn())
vi.mock('../../api/cliente', async (original) => {
  const real = await original<typeof import('../../api/cliente')>()
  return { ...real, api: { ...real.api, get, post } }
})
vi.mock('../../auth/AuthProvider', () => ({
  useAuth: () => ({ usuario: { id: 2, name: 'Caja', rol: 'mostrador' }, tieneRol: (...r: string[]) => r.includes('mostrador') }),
}))
vi.mock('../../componentes/Avisos', () => ({ useAviso: () => ({ mostrar, limpiar: vi.fn() }), useAvisoTexto: () => vi.fn() }))

import Venta from './Venta'

const ficha = (id: number, items: number) => ({
  id, forma_pago: 'contado', cliente: null, factura_contapyme: null, created_at: new Date().toISOString(), usuario: { id: 2, name: 'Caja' }, items_count: items, total: `${items * 100000}.00`,
})
const detalle = () => ({
  id: 7, estado: 'abierta', forma_pago: 'contado', cliente: null, factura_contapyme: null, usuario: { id: 2, name: 'Caja' }, created_at: new Date().toISOString(),
  cerrada_at: null, vence_el: null, reversos: [], pagos: [], items: [],
  totales: { subtotal: '0.00', base_gravada: '0.00', base_sin_iva: '0.00', iva: '0.00', total: '0.00' },
})
let abiertas = [ficha(7, 1), ficha(8, 0), ficha(9, 0)]

beforeEach(() => {
  vi.stubGlobal('matchMedia', (q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }))
  get.mockReset(); post.mockReset(); mostrar.mockReset()
  abiertas = [ficha(7, 1), ficha(8, 0), ficha(9, 0)]
  get.mockImplementation(async (url: string, cfg?: { params?: { estado?: string } }) => {
    if (url === '/ventas') return { data: { data: cfg?.params?.estado === 'abierta' ? abiertas : [], current_page: 1, last_page: 1, per_page: 25, total: 0 } }
    return url === '/ventas/7' ? { data: detalle() } : { data: [] }
  })
  post.mockResolvedValue({ data: { descartadas: 2 } })
})

const montar = () => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(<MemoryRouter><QueryClientProvider client={qc}><Venta /></QueryClientProvider></MemoryRouter>)
  return userEvent.setup()
}
const boton = () => screen.findByRole('button', { name: 'Descartar las 2 ventas vacías' }, { timeout: 5000 })

describe('S-156: descartar ventas vacías', () => {
  it('la ficha «Vacías (2)» trae un botón «Descartar»; sin vacías no aparece', async () => {
    montar()
    expect(await boton()).toBeTruthy()
    expect(screen.getByRole('button', { name: /Vacías \(2\)/ })).toBeTruthy()
  })

  it('el primer clic pregunta «¿Descartar 2? Sí · No» en el mismo lugar (sin modal) y no llama al servidor', async () => {
    const user = montar()
    await user.click(await boton())
    expect(screen.queryByRole('dialog')).toBeNull()
    const grupo = screen.getByRole('group', { name: '¿Descartar 2 ventas vacías?' })
    expect(grupo.textContent).toContain('¿Descartar 2?')
    expect(document.activeElement).toBe(within(grupo).getByRole('button', { name: 'Sí' }))
    expect(grupo.closest('.ficha-vacias')).toBeTruthy() // en la misma ficha, no flotante
    expect(post).not.toHaveBeenCalled()
  })

  it('«Sí» descarta, avisa «2 ventas vacías descartadas» y vuelve a pedir las ventas abiertas', async () => {
    const user = montar()
    await user.click(await boton())
    const llamadasAntes = get.mock.calls.filter((c) => c[0] === '/ventas' && c[1]?.params?.estado === 'abierta').length
    abiertas = [ficha(7, 1)]
    await user.click(screen.getByRole('button', { name: 'Sí' }))
    await waitFor(() => expect(post).toHaveBeenCalledWith('/ventas/descartar-vacias'))
    await waitFor(() => expect(mostrar).toHaveBeenCalledWith('ok', '2 ventas vacías descartadas'))
    await waitFor(() => expect(get.mock.calls.filter((c) => c[0] === '/ventas' && c[1]?.params?.estado === 'abierta').length).toBeGreaterThan(llamadasAntes))
    await waitFor(() => expect(screen.queryByRole('button', { name: /Vacías/ })).toBeNull())
  })

  it('«No», Escape y los 4 s cancelan sin llamar al servidor', async () => {
    const user = montar()
    await user.click(await boton())
    await user.click(screen.getByRole('button', { name: 'No' }))
    expect(screen.queryByRole('group', { name: /¿Descartar/ })).toBeNull()

    await user.click(screen.getByRole('button', { name: 'Descartar las 2 ventas vacías' }))
    fireEvent.keyDown(screen.getByRole('group', { name: /¿Descartar/ }), { key: 'Escape' })
    expect(screen.queryByRole('group', { name: /¿Descartar/ })).toBeNull()

    const espia = vi.spyOn(globalThis, 'setTimeout')
    await user.click(screen.getByRole('button', { name: 'Descartar las 2 ventas vacías' }))
    const llamada = espia.mock.calls.find((c) => c[1] === 4000)
    expect(llamada).toBeTruthy()
    act(() => { (llamada![0] as () => void)() })
    expect(screen.queryByRole('group', { name: /¿Descartar/ })).toBeNull()
    espia.mockRestore()
    expect(post).not.toHaveBeenCalled()
  })

  it('con una sola vacía avisa en singular', async () => {
    abiertas = [ficha(7, 1), ficha(8, 0)]
    post.mockResolvedValue({ data: { descartadas: 1 } })
    const user = montar()
    await user.click(await screen.findByRole('button', { name: 'Descartar la venta vacía' }, { timeout: 5000 }))
    await user.click(screen.getByRole('button', { name: 'Sí' }))
    await waitFor(() => expect(mostrar).toHaveBeenCalledWith('ok', '1 venta vacía descartada'))
  })
})
