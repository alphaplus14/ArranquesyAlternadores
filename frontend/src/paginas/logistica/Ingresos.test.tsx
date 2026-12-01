import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// S-91: filtros de Compras (Proveedor, Estado, Tipo y Orden) en la URL y hacia el servidor.
const get = vi.hoisted(() => vi.fn())
vi.mock('../../api/cliente', async (original) => {
  const real = await original<typeof import('../../api/cliente')>()
  return { ...real, api: { ...real.api, get } }
})
vi.mock('../../auth/AuthProvider', () => ({ useAuth: () => ({ tieneRol: () => true, usuario: { rol: 'logistica' } }) }))

import Ingresos from './Ingresos'

const fila = { id: 1, tipo: 'factura', numero_documento: 'F-100', fecha: '2026-11-20', created_at: '2026-12-01T20:46:05.000000Z', estado: 'confirmado', unidades: '3', proveedor: { nombre: 'Aurora' }, usuario: { name: 'Marta' } }
const pagina = (data: unknown[]) => ({ data: { data, current_page: 1, last_page: 1, per_page: 25, total: data.length, from: 1, to: data.length } })

beforeEach(() => {
  get.mockReset()
  get.mockImplementation(async (url: string) => {
    if (url === '/ingresos') return pagina([fila])
    if (url === '/ingresos/meses') return { data: { data: [] } }
    return { data: [] }
  })
})

function montar(url = '/') {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(<MemoryRouter initialEntries={[url]}><QueryClientProvider client={qc}><Ingresos /></QueryClientProvider></MemoryRouter>)
}
const llamadas = (u: string) => get.mock.calls.filter(([x]) => x === u)

describe('Compras: filtros y orden', () => {
  it('Proveedor, Estado, Tipo y Orden de la URL viajan a /ingresos y los filtros también a /ingresos/meses', async () => {
    montar('/?proveedor=7&estado=borrador&tipo=remision&orden=editados')
    await waitFor(() => expect(llamadas('/ingresos').length).toBeGreaterThan(0))
    expect(llamadas('/ingresos')[0][1].params).toMatchObject({ proveedor_id: '7', estado: 'borrador', tipo: 'remision', orden: 'editados' })
    await waitFor(() => expect(llamadas('/ingresos/meses').length).toBeGreaterThan(0))
    const meses = llamadas('/ingresos/meses')[0][1].params
    expect(meses).toMatchObject({ proveedor_id: '7', estado: 'borrador', tipo: 'remision' })
    expect(meses.orden).toBeUndefined()
    expect(screen.getByText('3 filtros activos')).toBeTruthy() // el orden no es un filtro
  })

  it('por defecto ordena por fecha (sin parámetro orden) y elegir «Más recientemente editados» lo envía', async () => {
    montar()
    await screen.findByText('F-100')
    expect(llamadas('/ingresos')[0][1].params.orden).toBeUndefined()
    const orden = screen.getByLabelText('Orden') as HTMLSelectElement
    expect(orden.value).toBe('fecha')
    await userEvent.setup().selectOptions(orden, 'editados')
    await waitFor(() => expect(llamadas('/ingresos').at(-1)![1].params.orden).toBe('editados'))
    expect(screen.queryByText(/filtros? activos?/)).toBeNull()
  })

  it('elegir Tipo y Estado consulta con esos valores', async () => {
    montar()
    await screen.findByText('F-100')
    const u = userEvent.setup()
    await u.selectOptions(screen.getByLabelText('Tipo'), 'factura')
    await u.selectOptions(screen.getByLabelText('Estado'), 'confirmado')
    await waitFor(() => expect(llamadas('/ingresos').at(-1)![1].params).toMatchObject({ tipo: 'factura', estado: 'confirmado' }))
  })

  it('un error de carga muestra el aviso con Reintentar', async () => {
    get.mockImplementation(async (url: string) => {
      if (url === '/ingresos') throw new Error('Sin conexión')
      return url === '/ingresos/meses' ? { data: { data: [] } } : { data: [] }
    })
    montar()
    const aviso = await screen.findByRole('alert')
    expect(within(aviso).getByRole('button', { name: 'Reintentar' })).toBeTruthy()
  })

  it('el enlace viejo ?borradores=1 se vuelve Estado = Borrador y no se envía borradores', async () => {
    montar('/?borradores=1')
    await waitFor(() => expect((screen.getByLabelText('Estado') as HTMLSelectElement).value).toBe('borrador'))
    await waitFor(() => expect(llamadas('/ingresos').at(-1)![1].params).toMatchObject({ estado: 'borrador' }))
    expect(llamadas('/ingresos').every(([, c]) => c.params.borradores === undefined)).toBe(true)
    expect(screen.queryByRole('checkbox', { name: /Borradores/ })).toBeNull()
  })

  it('con solo orden=editados y sin documentos dice «Aún no hay compras», no «Nada coincide»', async () => {
    get.mockImplementation(async (url: string) => (url === '/ingresos' ? pagina([]) : url === '/ingresos/meses' ? { data: { data: [] } } : { data: [] }))
    montar('/?orden=editados')
    expect(await screen.findByText('Aún no hay compras.')).toBeTruthy()
    expect(screen.queryByText(/Nada coincide/)).toBeNull()
  })

  it('la alineación de la tabla va por clases de columna, no por posición', async () => {
    montar()
    const tabla = await screen.findByRole('table')
    const cab = within(tabla).getAllByRole('columnheader')
    const clase = (t: string) => cab.find((c) => c.textContent === t)!.className
    expect(clase('#')).toContain('col-id')
    expect(clase('Unidades')).toContain('col-unidades')
    expect(clase('Estado')).toContain('col-estado')
    expect(clase('Proveedor')).toContain('col-proveedor')
  })

  it('el estado vacío de Compras lleva el recuadro propio (no es una regla global de p.vacio)', async () => {
    get.mockImplementation(async (url: string) => (url === '/ingresos' ? pagina([]) : url === '/ingresos/meses' ? { data: { data: [] } } : { data: [] }))
    montar()
    const p = (await screen.findByText('Aún no hay compras.')).closest('p')!
    expect(p.className).toContain('vacio-recuadro')
  })
})

describe('S-125: columna «Creado», «Acciones» y «Abrir»', () => {
  it('«Creado» va justo después de Fecha, solo con el día (en hora de Bogotá), y no cambia la columna Fecha', async () => {
    montar()
    await screen.findByText('F-100')
    const encabezados = Array.from(document.querySelectorAll('.tabla-compras thead th')).map((t) => t.textContent)
    expect(encabezados.slice(0, 4)).toEqual(['#', 'Fecha', 'Creado', 'Tipo'])
    const celdas = Array.from(document.querySelectorAll('.tabla-compras tbody tr:first-child td')).map((c) => c.textContent)
    expect(celdas[1]).toBe('2026-11-20') // el día del documento, como siempre
    expect(celdas[2]).toBe('2026-12-01') // sin la hora
    // La hora completa queda en el texto de ayuda de la celda.
    expect(document.querySelector('.tabla-compras tbody tr:first-child td.col-creado')?.getAttribute('title')).toBe('Creado el 2026-12-01 15:46 (hora de Colombia)')
  })

  it('un documento creado de noche muestra el día de Bogotá, no el siguiente (UTC)', async () => {
    // 01:30 UTC del 2 de diciembre = 8:30 p. m. del 1 de diciembre en Bogotá.
    get.mockImplementation(async (url: string) => (url === '/ingresos' ? pagina([{ ...fila, created_at: '2026-12-02T01:30:00.000000Z' }]) : url === '/ingresos/meses' ? { data: { data: [] } } : { data: [] }))
    montar()
    await screen.findByText('F-100')
    expect(document.querySelector('.tabla-compras tbody tr:first-child td.col-creado')?.textContent).toBe('2026-12-01')
  })

  it('un documento sin created_at muestra «—» en Creado', async () => {
    get.mockImplementation(async (url: string) => (url === '/ingresos' ? pagina([{ ...fila, created_at: undefined }]) : url === '/ingresos/meses' ? { data: { data: [] } } : { data: [] }))
    montar()
    await screen.findByText('F-100')
    expect(document.querySelector('.tabla-compras tbody tr:first-child td.col-creado')?.textContent).toBe('—')
  })

  it('la última columna se llama «Acciones» y el botón dice «Abrir» (con icono) y lleva a la factura', async () => {
    montar()
    await screen.findByText('F-100')
    const encabezados = Array.from(document.querySelectorAll('.tabla-compras thead th')).map((t) => t.textContent)
    expect(encabezados.at(-1)).toBe('Acciones')
    expect(document.querySelector('.tabla-compras thead th.col-acciones .solo-lector')).toBeNull() // visible, no solo para el lector
    const abrir = screen.getByRole('link', { name: /Abrir Factura F-100/ })
    expect(abrir.textContent).toContain('Abrir')
    expect(abrir.querySelector('svg')).not.toBeNull()
    expect(abrir.getAttribute('href')).toBe('/logistica/ingresos/1')
  })

  it('«Fecha de creación» en Orden envía orden=creados y queda en la URL', async () => {
    montar()
    await screen.findByText('F-100')
    const orden = screen.getByLabelText('Orden') as HTMLSelectElement
    expect(Array.from(orden.options).map((o) => o.text)).toEqual(['Fecha del documento', 'Fecha de creación', 'Más recientemente editados'])
    await userEvent.setup().selectOptions(orden, 'creados')
    await waitFor(() => expect(llamadas('/ingresos').at(-1)![1].params.orden).toBe('creados'))
    expect((screen.getByLabelText('Orden') as HTMLSelectElement).value).toBe('creados')
    expect(screen.queryByText(/filtros? activos?/)).toBeNull() // el orden no cuenta como filtro
  })
})
