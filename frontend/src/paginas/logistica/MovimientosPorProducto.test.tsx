import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// S-87: Movimientos → «Por producto» con filtros en la URL y tabla de 6 columnas.
const get = vi.hoisted(() => vi.fn())
vi.mock('../../api/cliente', async (original) => {
  const real = await original<typeof import('../../api/cliente')>()
  return { ...real, api: { ...real.api, get } }
})
vi.mock('../../auth/AuthProvider', () => ({ useAuth: () => ({ tieneRol: () => true, usuario: { rol: 'logistica' } }) }))

import MovimientosPorProducto from './MovimientosPorProducto'

const movimiento = {
  id: 1, tipo: 'venta', created_at: '2026-11-26T19:32:00Z', metodo_captura: 'escaneado',
  usuario: { id: 5, name: 'Marta Ruiz' },
  referencia: { id: 9, codigo_referencia: 'ARR-12V', descripcion: 'ARRANQUE 12V', calidad: 'fino', proveedor: { id: 3, nombre: 'Aurora' } },
  unidad: { id: 77, codigo_barras: 'A8000077' }, origen: { tipo: 'venta', id: 4, etiqueta: 'Venta #4' },
}
const pagina = (data: unknown[]) => ({ data: { data, current_page: 1, last_page: 1, per_page: 20, total: data.length, from: 1, to: data.length } })

beforeEach(() => {
  get.mockReset()
  get.mockImplementation(async (url: string) => {
    if (url === '/movimientos-inventario') return pagina([movimiento])
    if (url === '/proveedores') return { data: [] }
    return pagina([])
  })
})

function montar(url = '/') {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(<MemoryRouter initialEntries={[url]}><QueryClientProvider client={qc}><MovimientosPorProducto /></QueryClientProvider></MemoryRouter>)
}
const llamadasMov = () => get.mock.calls.filter(([u]) => u === '/movimientos-inventario')

describe('S-87: Movimientos por producto', () => {
  it('muestra seis columnas (sin Método) y el método de captura bajo el usuario', async () => {
    montar()
    const tabla = await screen.findByRole('table', { name: 'Movimientos de inventario por producto' })
    expect(within(tabla).getAllByRole('columnheader').map((c) => c.textContent)).toEqual(['Fecha', 'Tipo', 'Producto', 'Unidad', 'Origen', 'Usuario'])
    expect(tabla.className).toContain('tabla-datos')
    const fila = within(tabla).getAllByRole('row')[1]
    expect(within(fila).getByText('Marta Ruiz')).toBeTruthy()
    expect(within(fila).getByText('Escaneado')).toBeTruthy()
    expect(within(fila).getByText('A8000077').className).toContain('mono')
  })

  it('los parámetros de la URL llegan al backend con los mismos nombres y «Más filtros» se abre si hay uno activo', async () => {
    montar('/?tipo=venta&proveedor=3&usuario=5&metodo=digitado&desde=2026-11-01&hasta=2026-11-30&page=2')
    await waitFor(() => expect(llamadasMov().length).toBeGreaterThan(0))
    expect(llamadasMov()[0][1].params).toMatchObject({
      tipo: 'venta', proveedor_id: '3', usuario_id: '5', metodo_captura: 'digitado', desde: '2026-11-01', hasta: '2026-11-30', page: 2,
    })
    const mas = screen.getByText(/Más filtros/).closest('details')!
    expect(mas.open).toBe(true)
    expect(screen.getByText('Más filtros (3)')).toBeTruthy()
  })

  it('«Más filtros» queda plegado sin filtros y cambiar el tipo consulta con ese tipo', async () => {
    montar()
    await screen.findByRole('table')
    expect(screen.getByText('Más filtros').closest('details')!.open).toBe(false)
    await userEvent.setup().selectOptions(screen.getByLabelText('Tipo'), 'reverso')
    await waitFor(() => expect(llamadasMov().at(-1)![1].params).toMatchObject({ tipo: 'reverso' }))
  })

  it('un error de carga muestra el aviso fijo con Reintentar', async () => {
    get.mockImplementation(async (url: string) => {
      if (url === '/movimientos-inventario') throw new Error('Sin conexión')
      return { data: [] }
    })
    montar()
    const aviso = await screen.findByRole('alert')
    expect(within(aviso).getByRole('button', { name: 'Reintentar' })).toBeTruthy()
  })

  it('sin movimientos con filtros ofrece limpiarlos', async () => {
    get.mockImplementation(async (url: string) => (url === '/movimientos-inventario' ? pagina([]) : { data: [] }))
    montar('/?tipo=baja')
    expect(await screen.findByText(/Nada coincide con estos filtros/)).toBeTruthy()
  })

  it('«Limpiar filtros» vacía también el campo de búsqueda', async () => {
    montar('/?q=ARR&tipo=venta')
    const campo = screen.getByLabelText('Buscar un producto') as HTMLInputElement
    expect(campo.value).toBe('ARR')
    await userEvent.setup().click(screen.getByRole('button', { name: 'Limpiar filtros' }))
    await waitFor(() => expect(campo.value).toBe(''))
  })

  it('«Más filtros» abierto a mano no se cierra solo al elegir un filtro, y se abre si llega uno por la URL', async () => {
    montar('/?metodo=digitado')
    await screen.findByRole('table')
    const mas = screen.getByText(/Más filtros/).closest('details')!
    expect(mas.open).toBe(true)
    const u = userEvent.setup()
    await u.click(mas.querySelector('summary')!)
    await waitFor(() => expect(mas.open).toBe(false))
    await u.selectOptions(screen.getByLabelText('Tipo'), 'reverso')
    await waitFor(() => expect(llamadasMov().at(-1)![1].params).toMatchObject({ tipo: 'reverso' }))
    expect(mas.open).toBe(false)
  })
})
