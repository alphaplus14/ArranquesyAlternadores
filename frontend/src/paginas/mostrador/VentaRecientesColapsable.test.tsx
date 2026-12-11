import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { readFileSync } from 'node:fs'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// RF-06 / S-154: «Ventas cerradas recientes» más angosto y, con < 1280 px, colapsado en un botón «Recientes».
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

/** Simula el ancho de la ventana: matchMedia responde según el `max-width` de la consulta. */
function ancho(px: number) {
  vi.stubGlobal('matchMedia', (q: string) => {
    const max = Number(q.match(/max-width:\s*(\d+)px/)?.[1] ?? Infinity)
    return { matches: px <= max, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }
  })
}
const montar = () => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(<MemoryRouter><QueryClientProvider client={qc}><Venta /></QueryClientProvider></MemoryRouter>)
  return userEvent.setup()
}
const recientes = [{ id: 3, created_at: '2026-12-10T10:00:00-05:00', items_count: 2, total: '200000.00', forma_pago: 'credito', cliente: { id: 1, nombre: 'Talleres Henry con un nombre muy largo S.A.S.' } }]

beforeEach(() => {
  localStorage.clear()
  get.mockReset()
  get.mockImplementation(async (url: string, cfg?: { params?: { estado?: string } }) => {
    if (url === '/ventas') return { data: { data: cfg?.params?.estado === 'cerrada' ? recientes : [], current_page: 1, last_page: 1, per_page: 15, total: 0, from: null, to: null } }
    return { data: [] }
  })
})

describe('S-154: ventas cerradas recientes', () => {
  it('en pantalla ancha (≥ 1280 px) está siempre visible y no hay botón «Recientes»', async () => {
    ancho(1440)
    montar()
    expect(await screen.findByRole('heading', { level: 3, name: 'Ventas cerradas recientes' }, { timeout: 5000 })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Recientes' })).toBeNull()
  })

  it('con < 1280 px empieza colapsado, el botón «Recientes» lo abre y la elección se recuerda', async () => {
    ancho(1100)
    const user = montar()
    const boton = await screen.findByRole('button', { name: 'Recientes' }, { timeout: 5000 })
    expect(boton.getAttribute('aria-expanded')).toBe('false')
    expect(screen.queryByRole('heading', { name: 'Ventas cerradas recientes' })).toBeNull()
    await user.click(boton)
    expect(await screen.findByRole('heading', { level: 3, name: 'Ventas cerradas recientes' })).toBeTruthy()
    expect(boton.getAttribute('aria-expanded')).toBe('true')
    expect(localStorage.getItem('ventas_recientes_visible')).toBe('1')
  })

  it('recuerda la elección al volver (abierto) y sigue funcionando sin localStorage', async () => {
    localStorage.setItem('ventas_recientes_visible', '1')
    ancho(1100)
    montar()
    expect(await screen.findByRole('heading', { level: 3, name: 'Ventas cerradas recientes' }, { timeout: 5000 })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Recientes' }).getAttribute('aria-expanded')).toBe('true')
  })

  it('sin almacenamiento disponible no hay errores y empieza colapsado', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('bloqueado') })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('bloqueado') })
    ancho(1100)
    const user = montar()
    const boton = await screen.findByRole('button', { name: 'Recientes' }, { timeout: 5000 })
    await user.click(boton)
    await waitFor(() => expect(screen.getByRole('heading', { level: 3, name: 'Ventas cerradas recientes' })).toBeTruthy())
    vi.restoreAllMocks()
  })

  it('con < 900 px fluye debajo: no se colapsa', async () => {
    ancho(700)
    montar()
    expect(await screen.findByRole('heading', { level: 3, name: 'Ventas cerradas recientes' }, { timeout: 5000 })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Recientes' })).toBeNull()
  })

  it('S-155: con más ventas que las que llegan avisa «Últimas N» y con 30 ventas la lista está dentro del panel con scroll propio', async () => {
    ancho(1440)
    const treinta = Array.from({ length: 30 }, (_, k) => ({ ...recientes[0], id: 100 + k }))
    get.mockImplementation(async (url: string, cfg?: { params?: { estado?: string } }) => {
      if (url === '/ventas') return { data: { data: cfg?.params?.estado === 'cerrada' ? treinta : [], current_page: 1, last_page: 3, per_page: 25, total: cfg?.params?.estado === 'cerrada' ? 60 : 0 } }
      return { data: [] }
    })
    montar()
    expect(await screen.findByText('Últimas 30', {}, { timeout: 5000 })).toBeTruthy()
    const lista = document.querySelector('.lateral .lista-recientes') as HTMLElement
    expect(lista.querySelectorAll('li')).toHaveLength(30)
    expect(document.querySelector('.lateral > h3')?.textContent).toBe('Ventas cerradas recientes') // encabezado fuera de la lista que se desplaza
    const css = readFileSync('src/paginas/mostrador/venta.css', 'utf8')
    expect(css).toMatch(/\.venta > \.lateral > \.lista-recientes \{[^}]*min-height: 0;[^}]*overflow: hidden auto;/)
    expect(css).toMatch(/\.pagina-venta > \.venta \{[^}]*grid-template-rows: minmax\(0, 1fr\);/) // las dos columnas miden lo mismo
  })

  it('S-155: con 0 ventas muestra un estado vacío corto y sin «Últimas»', async () => {
    ancho(1440)
    get.mockImplementation(async (url: string) => (url === '/ventas'
      ? { data: { data: [], current_page: 1, last_page: 1, per_page: 25, total: 0 } }
      : { data: [] }))
    montar()
    expect(await screen.findByText('Aún no hay ventas cerradas.', {}, { timeout: 5000 })).toBeTruthy()
    expect(screen.queryByText(/Últimas/)).toBeNull()
  })

  it('el CSS le da ancho clamp(260px, 22vw, 300px) y trunca los textos con puntos suspensivos', () => {
    const css = readFileSync('src/index.css', 'utf8')
    expect(css).toMatch(/\.venta \{ grid-template-columns: minmax\(0, 1fr\) clamp\(260px, 22vw, 300px\); \}/)
    expect(css).toMatch(/\.lista-recientes li > \.reciente-detalle \{[^}]*text-overflow: ellipsis/)
    expect(css).toMatch(/\.venta\.venta-sin-recientes \{ grid-template-columns: minmax\(0, 1fr\); \}|\.venta\.venta-consulta, \.venta\.venta-sin-recientes \{ grid-template-columns: minmax\(0, 1fr\); \}/)
  })
})
