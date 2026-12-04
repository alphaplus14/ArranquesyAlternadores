import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import userEvent from '@testing-library/user-event'
import { AxiosError } from 'axios'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// I2: qué ve cada rol en el menú lateral (el backend decide de verdad; esto fija lo que se muestra).
const rol = vi.hoisted(() => ({ actual: 'mostrador' as string, salir: undefined as undefined | (() => Promise<void>) }))
vi.mock('../auth/AuthProvider', () => ({
  useAuth: () => ({
    usuario: { id: 1, name: 'Prueba', usuario: 'p', rol: rol.actual, preferencias: {} },
    tieneRol: (...roles: string[]) => rol.actual === 'admin' || roles.includes(rol.actual),
    salir: () => (rol.salir ? rol.salir() : Promise.resolve()),
    actualizarUsuario: vi.fn(),
    inicioDeSesion: false,
    terminarInicioDeSesion: vi.fn(),
  }),
}))
vi.mock('../hooks/useVencimientos', () => ({ useVencimientos: () => ({ data: undefined }) }))
vi.mock('../hooks/useVerCostos', () => ({ useVerCostos: () => ({ historial: true, ultimo: true }) }))
vi.mock('../hooks/useVentasAbiertas', () => ({
  useVentasAbiertas: () => ({ data: [] }),
  esDeDiaAnterior: () => false,
}))
vi.mock('../preferencias/preferencias', async (original) => ({ ...(await original<typeof import('../preferencias/preferencias')>()), useMenuPlegado: () => false }))
// S-122: la franja de días sin cerrar va sobre Caja, Venta y Cartera; no sobre logística ni pantallas sin caja.
vi.mock('./FranjaDiasSinCerrar', () => ({ default: () => <div data-testid="franja-dias" /> }))

import Layout from './Layout'
import { AvisosProvider } from './Avisos'

function menu(r: string) {
  rol.actual = r
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(<MemoryRouter initialEntries={['/']}><QueryClientProvider client={qc}><AvisosProvider><Layout /></AvisosProvider></QueryClientProvider></MemoryRouter>)
  const nav = screen.getByRole('navigation', { name: 'Menú principal' })
  return Array.from(nav.querySelectorAll('a')).map((a) => a.textContent?.trim() ?? '')
}

describe('menú por rol (I2)', () => {
  beforeEach(() => { rol.actual = 'mostrador' })

  it('el mostrador vende y cierra caja, pero no ve Compras, Consulta ni Administración', () => {
    const items = menu('mostrador')
    expect(items).toEqual(expect.arrayContaining(['Venta', 'Cartera', 'Caja', 'Inventario']))
    expect(items).not.toContain('Compras')
    expect(items).not.toContain('Panel')
    expect(items).not.toContain('Usuarios')
  })

  it('logística ve Compras, Etiquetas y Movimientos, y no Venta ni Administración', () => {
    const items = menu('logistica')
    expect(items).toEqual(expect.arrayContaining(['Compras', 'Etiquetas', 'Movimientos', 'Inventario']))
    expect(items).not.toContain('Venta')
    expect(items).not.toContain('Usuarios')
  })

  it('S-138: logística ve «Proveedores y categorías»; el mostrador y el contable no; el admin lo tiene una sola vez', () => {
    expect(menu('logistica')).toContain('Proveedores y categorías')
    cleanup()
    expect(menu('mostrador')).not.toContain('Proveedores y categorías')
    cleanup()
    expect(menu('contable')).not.toContain('Proveedores y categorías')
    cleanup()
    expect(menu('admin').filter((t) => t === 'Proveedores y categorías')).toHaveLength(1)
  })

  it('el contable solo ve su módulo (sin Inventario ni Compras)', () => {
    const items = menu('contable')
    expect(items).toEqual(expect.arrayContaining(['Vencimientos', 'Informes', 'Recaudos de cartera SAS']))
    expect(items).not.toContain('Inventario')
    expect(items).not.toContain('Compras')
  })

  it('S-147: en el grupo contable, «Comparativo» va justo debajo de «Informes» (contable y admin)', () => {
    for (const rol of ['contable', 'admin'] as const) {
      const items = menu(rol)
      const i = items.indexOf('Informes')
      expect(i).toBeGreaterThan(-1)
      expect(items.slice(i, i + 3)).toEqual(['Informes', 'Comparativo', 'Recaudos de cartera SAS'])
      cleanup()
    }
  })

  it('el admin tiene Panel y Administración, no vende (S-43) y su historial se llama «Historial de movimientos»', () => {
    const items = menu('admin')
    expect(items).toEqual(expect.arrayContaining(['Panel', 'Usuarios', 'Historial de movimientos', 'Compras']))
    expect(items).not.toContain('Venta')
    expect(items).not.toContain('Etiquetas')
  })
})

describe('S-159: enlaces legales en el menú lateral', () => {
  it('en todos los roles van al final del menú, fuera de los grupos, de la cabecera y del menú del usuario', () => {
    for (const r of ['mostrador', 'logistica', 'contable', 'admin']) {
      menu(r)
      const modulos = screen.getByRole('navigation', { name: 'Menú principal' })
      const pie = within(modulos).getByRole('navigation', { name: 'Información legal' })
      expect(pie.parentElement?.lastElementChild, r).toBe(pie)
      expect(pie.closest('[id^="menu-grupo-"]'), r).toBeNull()
      expect(document.querySelector('.barra-superior')?.contains(pie), r).toBe(false)
      const enlaces = within(pie).getAllByRole('link')
      expect(enlaces.map((a) => a.getAttribute('href')), r).toEqual(['/politica-de-datos', '/terminos', '/cookies'])
      // No se ven como un módulo: sin la clase ni el estado del ítem activo.
      expect(enlaces.some((a) => a.classList.contains('active') || a.hasAttribute('aria-current')), r).toBe(false)
      // La cabecera conserva el logo y el menú del usuario.
      expect(screen.getByRole('link', { name: 'Ir al inicio' })).toBeTruthy()
      expect(screen.getByRole('button', { name: 'Menú de usuario' })).toBeTruthy()
      cleanup()
    }
  })
})

describe('cerrar sesión', () => {
  it('si el servidor no responde (red) avisa; con 401/419 no avisa', async () => {
    rol.salir = () => Promise.reject(new AxiosError('Network Error', 'ERR_NETWORK'))
    menu('mostrador')
    const u = userEvent.setup()
    await u.click(screen.getByRole('button', { name: 'Menú de usuario' }))
    await u.click(await screen.findByRole('menuitem', { name: /Salir/ }))
    expect(await screen.findByText('No se pudo cerrar la sesión en el sistema. Si el equipo es compartido, cierre el navegador.')).toBeTruthy()
    rol.salir = undefined
  })

  it('con respuesta del servidor (419) no muestra el aviso', async () => {
    rol.salir = () => Promise.reject(new AxiosError('x', 'ERR_BAD_REQUEST', undefined, undefined, { status: 419, statusText: '', headers: {}, config: {} as never, data: {} }))
    menu('mostrador')
    const u = userEvent.setup()
    await u.click(screen.getByRole('button', { name: 'Menú de usuario' }))
    await u.click(await screen.findByRole('menuitem', { name: /Salir/ }))
    await waitFor(() => expect(screen.queryByText(/No se pudo cerrar la sesión/)).toBeNull())
    rol.salir = undefined
  })
})

describe('franja de días sin cerrar (S-122): dónde se monta', () => {
  function enRuta(ruta: string) {
    rol.actual = 'mostrador'
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    const vista = render(<MemoryRouter initialEntries={[ruta]}><QueryClientProvider client={qc}><AvisosProvider><Layout /></AvisosProvider></QueryClientProvider></MemoryRouter>)
    const hay = screen.queryByTestId('franja-dias') !== null
    vista.unmount()
    return hay
  }

  it('Caja, Venta y Cartera la llevan arriba', () => {
    for (const ruta of ['/caja', '/mostrador/venta', '/cartera']) expect(enRuta(ruta), ruta).toBe(true)
  })

  it('Inventario (o cualquier pantalla sin caja) no la lleva', () => {
    expect(enRuta('/productos')).toBe(false)
  })
})