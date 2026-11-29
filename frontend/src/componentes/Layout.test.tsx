import { render, screen, waitFor } from '@testing-library/react'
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
  }),
}))
vi.mock('../hooks/useVencimientos', () => ({ useVencimientos: () => ({ data: undefined }) }))
vi.mock('../hooks/useVerCostos', () => ({ useVerCostos: () => ({ historial: true, ultimo: true }) }))
vi.mock('../hooks/useVentasAbiertas', () => ({
  useVentasAbiertas: () => ({ data: [] }),
  esDeDiaAnterior: () => false,
}))
vi.mock('../preferencias/preferencias', async (original) => ({ ...(await original<typeof import('../preferencias/preferencias')>()), useMenuPlegado: () => false }))

import Layout from './Layout'
import { AvisosProvider } from './Avisos'

function menu(r: string) {
  rol.actual = r
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(<MemoryRouter initialEntries={['/']}><QueryClientProvider client={qc}><AvisosProvider><Layout /></AvisosProvider></QueryClientProvider></MemoryRouter>)
  const nav = screen.getByRole('navigation', { name: 'Módulos' })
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

  it('el contable solo ve su módulo (sin Inventario ni Compras)', () => {
    const items = menu('contable')
    expect(items).toEqual(expect.arrayContaining(['Vencimientos', 'Informes', 'Recaudos de cartera SAS']))
    expect(items).not.toContain('Inventario')
    expect(items).not.toContain('Compras')
  })

  it('el admin tiene Panel y Administración, no vende (S-43) y su historial se llama «Historial de movimientos»', () => {
    const items = menu('admin')
    expect(items).toEqual(expect.arrayContaining(['Panel', 'Usuarios', 'Historial de movimientos', 'Compras']))
    expect(items).not.toContain('Venta')
    expect(items).not.toContain('Etiquetas')
  })
})

describe('cerrar sesión', () => {
  it('si el servidor no responde (red) avisa; con 401/419 no avisa', async () => {
    rol.salir = () => Promise.reject(new AxiosError('Network Error', 'ERR_NETWORK'))
    menu('mostrador')
    const u = userEvent.setup()
    await u.click(screen.getByRole('button', { name: 'Menú de usuario' }))
    await u.click(await screen.findByRole('menuitem', { name: /Salir/ }))
    expect(await screen.findByText(/No se pudo cerrar la sesión en el servidor/)).toBeTruthy()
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
