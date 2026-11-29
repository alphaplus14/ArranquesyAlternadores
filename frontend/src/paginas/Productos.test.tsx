import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// Inventario: sin columna IVA para ningún rol; sin los selectores Orden, Existencia ni Tipo (S-91); la categoría va en la URL y al servidor.
const get = vi.hoisted(() => vi.fn())
const rol = vi.hoisted(() => ({ actual: 'logistica' as 'admin' | 'logistica' | 'mostrador' }))
vi.mock('../api/cliente', async (original) => {
  const real = await original<typeof import('../api/cliente')>()
  return { ...real, api: { ...real.api, get } }
})
vi.mock('../auth/AuthProvider', () => ({
  useAuth: () => ({
    usuario: { rol: rol.actual, id: 1, name: 'Prueba' },
    tieneRol: (r: string) => rol.actual === 'admin' || rol.actual === r,
  }),
}))

import Productos from './Productos'

const referencia = {
  tipo: 'referencia', id: 1, codigo_referencia: 'ARR-12V', descripcion: 'ARRANQUE 12V', precio_venta: '250000.00', iva_venta_porcentaje: '19.00',
  existencia: 3, activo: true, calidad: null, proveedor_id: 1, categoria_id: 2, codigo_universal_id: null,
  proveedor: { id: 1, nombre: 'Aurora' }, categoria: { id: 2, nombre: 'Arranque' },
}
const pagina = (data: unknown[]) => ({ data: { data, current_page: 1, last_page: 1, per_page: 100, total: data.length, from: 1, to: data.length } })

// jsdom no mide ni tiene ResizeObserver: ancho 0 = modo completo; la lista virtual pinta sus primeras filas.
class ResizeObserverFalso { observe() {} unobserve() {} disconnect() {} }
vi.stubGlobal('ResizeObserver', ResizeObserverFalso)

beforeEach(() => {
  rol.actual = 'logistica'
  get.mockReset()
  get.mockImplementation(async (url: string) => {
    if (url === '/inventario') return pagina([referencia])
    if (url === '/categorias') return { data: [{ id: 2, nombre: 'Arranque', admite_codigo_universal: false }, { id: 3, nombre: 'Alternador', admite_codigo_universal: false }] }
    return { data: [] }
  })
})

function montar(url = '/') {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(<MemoryRouter initialEntries={[url]}><QueryClientProvider client={qc}><Productos /></QueryClientProvider></MemoryRouter>)
}
const llamadas = () => get.mock.calls.filter(([u]) => u === '/inventario')

describe('Inventario: sin columna IVA', () => {
  it.each(['admin', 'logistica', 'mostrador'] as const)('%s no ve la columna IVA', async (r) => {
    rol.actual = r
    montar()
    await screen.findByText('ARR-12V')
    const tabla = screen.getByRole('table', { name: 'Productos' })
    expect(within(tabla).queryByRole('columnheader', { name: 'IVA' })).toBeNull()
    expect(within(tabla).getByRole('columnheader', { name: 'Categoría' })).toBeTruthy()
    expect(within(tabla).queryByText('19 %')).toBeNull()
  })
})

describe('Inventario: filtros (S-91: sin Orden, Existencia ni Tipo)', () => {
  it.each(['admin', 'logistica', 'mostrador'] as const)('%s no ve los selectores Orden, Existencia ni Tipo', async (r) => {
    rol.actual = r
    montar()
    await screen.findByText('ARR-12V')
    expect(screen.queryByLabelText('Orden')).toBeNull()
    expect(screen.queryByLabelText('Existencia')).toBeNull()
    expect(screen.queryByLabelText('Tipo')).toBeNull()
    expect(screen.queryByRole('option', { name: /Más recientemente editados/ })).toBeNull()
    expect(screen.queryByRole('option', { name: /Sin existencia/ })).toBeNull()
    expect(screen.queryByRole('option', { name: /Códigos universales/ })).toBeNull()
    // Quedan la categoría y el proveedor.
    expect(screen.getByLabelText('Categoría')).toBeTruthy()
    expect(screen.getByLabelText('Proveedor')).toBeTruthy()
  })

  it('por defecto la consulta no envía orden, existencia, tipo ni categoría', async () => {
    montar()
    await screen.findByText('ARR-12V')
    const p = llamadas()[0][1].params
    expect(p.orden).toBeUndefined()
    expect(p.con_existencia).toBeUndefined()
    expect(p.tipo).toBeUndefined()
    expect(p.categoria_id).toBeUndefined()
  })

  it('una URL vieja con ?orden=editados&existencia=sin&tipo=universales carga sin errores y sin aplicar esos filtros; la categoría sí', async () => {
    montar('/?orden=editados&existencia=sin&tipo=universales&categoria=3')
    await screen.findByText('ARR-12V')
    expect(screen.queryByRole('alert')).toBeNull()
    for (const [, opciones] of llamadas()) {
      expect(opciones.params.orden).toBeUndefined()
      expect(opciones.params.con_existencia).toBeUndefined()
      expect(opciones.params.tipo).toBeUndefined()
    }
    expect(llamadas()[0][1].params).toMatchObject({ categoria_id: '3' })
  })

  it('elegir una categoría vuelve a consultar con ella', async () => {
    montar()
    await screen.findByText('ARR-12V')
    const u = userEvent.setup()
    await screen.findByRole('option', { name: 'Alternador' })
    await u.selectOptions(screen.getByLabelText('Categoría'), 'Alternador')
    await waitFor(() => expect(llamadas().at(-1)![1].params).toMatchObject({ categoria_id: '3' }))
  })

  it('logística ve «Ver inactivas», «Nuevo universal» y «Nueva referencia»; el mostrador, la misma barra sin esos controles', async () => {
    montar()
    await screen.findByText('ARR-12V')
    expect(screen.getByRole('button', { name: 'Nueva referencia' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Nuevo universal' })).toBeTruthy()
    expect(screen.getByLabelText(/Ver inactivas/)).toBeTruthy()
  })

  it('el mostrador no tiene los botones de gestión', async () => {
    rol.actual = 'mostrador'
    montar()
    await screen.findByText('ARR-12V')
    expect(screen.queryByRole('button', { name: 'Nueva referencia' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Nuevo universal' })).toBeNull()
    expect(screen.queryByLabelText(/Ver inactivas/)).toBeNull()
    expect(screen.getByLabelText('Categoría')).toBeTruthy()
  })

  it('limpiar la búsqueda quita también la categoría', async () => {
    montar('/?categoria=3')
    await screen.findByText('ARR-12V')
    await screen.findByRole('option', { name: 'Alternador' })
    const u = userEvent.setup()
    await u.type(screen.getByLabelText('Escanear o buscar productos'), 'ab')
    await u.click(await screen.findByRole('button', { name: 'Limpiar la búsqueda' }))
    await waitFor(() => expect((screen.getByLabelText('Categoría') as HTMLSelectElement).value).toBe(''))
  })

  it('una categoría no numérica de la URL no se envía', async () => {
    montar('/?categoria=abc')
    await screen.findByText('ARR-12V')
    expect(llamadas()[0][1].params.categoria_id).toBeUndefined()
  })

  it('al localizar un código con éxito se limpia la categoría que lo ocultaría', async () => {
    get.mockImplementation(async (url: string) => {
      if (url === '/inventario') return pagina([referencia])
      if (url === '/buscar') return { data: { unidad: null, referencias: [referencia] } }
      if (url === '/categorias') return { data: [{ id: 3, nombre: 'Alternador', admite_codigo_universal: false }] }
      return { data: [] }
    })
    montar('/?categoria=3')
    await screen.findByText('ARR-12V')
    const u = userEvent.setup()
    await u.type(screen.getByLabelText('Escanear o buscar productos'), 'ARR-12V{Enter}')
    await waitFor(() => expect((screen.getByLabelText('Categoría') as HTMLSelectElement).value).toBe(''))
  })

  it('al localizar un código se limpian también el universal y el orden de la URL', async () => {
    get.mockImplementation(async (url: string) => {
      if (url === '/inventario') return pagina([referencia])
      if (url === '/buscar') return { data: { unidad: null, referencias: [referencia] } }
      return { data: [] }
    })
    montar('/?universal=7&orden=editados')
    await screen.findByText('ARR-12V')
    expect(llamadas().at(-1)?.[1].params).toMatchObject({ universal_id: '7', orden: 'editados' })
    const u = userEvent.setup()
    await u.type(screen.getByLabelText('Escanear o buscar productos'), 'ARR-12V{Enter}')
    await waitFor(() => {
      const p = llamadas().at(-1)?.[1].params
      expect(p.universal_id).toBeUndefined()
      expect(p.orden).toBeUndefined()
    })
  })

  it('si el listado falla muestra el aviso con Reintentar', async () => {
    get.mockImplementation(async (url: string) => {
      if (url === '/inventario') throw new Error('Sin conexión')
      return { data: [] }
    })
    montar()
    const aviso = await screen.findByRole('alert')
    expect(within(aviso).getByRole('button', { name: 'Reintentar' })).toBeTruthy()
  })
})
