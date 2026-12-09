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
    expect(cab.some((c) => c.textContent === '#')).toBe(false)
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
    expect(encabezados.slice(0, 3)).toEqual(['Fecha', 'Creado', 'Tipo'])
    const celdas = Array.from(document.querySelectorAll('.tabla-compras tbody tr:first-child td')).map((c) => c.textContent)
    expect(celdas[0]).toBe('20/11/2026') // el día del documento, en dd/mm/aaaa
    expect(celdas[1]).toBe('01/12/2026') // S-129: solo el día, en hora de Bogotá
    const titulo = document.querySelector('.tabla-compras tbody tr:first-child td.col-creado')!.getAttribute('title')!.replace(/\s/g, ' ')
    expect(titulo).toContain('01/12/2026 3:46') // la hora queda en el tooltip (20:46 UTC)
  })

  it('un documento sin created_at muestra «—» en Creado', async () => {
    get.mockImplementation(async (url: string) => (url === '/ingresos' ? pagina([{ ...fila, created_at: undefined }]) : url === '/ingresos/meses' ? { data: { data: [] } } : { data: [] }))
    montar()
    await screen.findByText('F-100')
    expect(document.querySelector('.tabla-compras tbody tr:first-child td.col-creado')?.textContent).toBe('—')
  })

  it('la última columna se llama «Acciones» y cada fila tiene un solo chevron que lleva al documento', async () => {
    montar()
    await screen.findByText('F-100')
    const encabezados = Array.from(document.querySelectorAll('.tabla-compras thead th')).map((t) => t.textContent)
    expect(encabezados.at(-1)).toBe('Acciones')
    expect(document.querySelector('.tabla-compras thead th.col-acciones .solo-lector')).toBeNull() // visible, no solo para el lector
    const abrir = screen.getByRole('link', { name: 'Abrir documento F-100' })
    expect(abrir.textContent).toBe('')
    expect(document.querySelectorAll('.tabla-compras tbody tr:first-child a, .tabla-compras tbody tr:first-child button')).toHaveLength(1)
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

describe('Compras: jerarquía de la tabla y de la barra', () => {
  const conFilas = (filas: unknown[]) => get.mockImplementation(async (url: string) => (url === '/ingresos' ? pagina(filas) : url === '/ingresos/meses' ? { data: { data: [] } } : { data: [] }))

  it('«Solo corregidas» es un chip que se activa, envía corregidos=1 y se puede desactivar', async () => {
    montar()
    await screen.findByText('F-100')
    const u = userEvent.setup()
    expect(screen.queryByRole('checkbox', { name: 'Solo corregidas' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Solo corregidas' }).getAttribute('aria-pressed')).toBe('false')
    await u.click(screen.getByRole('button', { name: 'Solo corregidas' }))
    await waitFor(() => expect(llamadas('/ingresos').at(-1)![1].params.corregidos).toBe(1))
    expect(screen.getByRole('button', { name: 'Solo corregidas' }).getAttribute('aria-pressed')).toBe('true')
    await u.click(screen.getByRole('button', { name: 'Solo corregidas' }))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Solo corregidas' }).getAttribute('aria-pressed')).toBe('false'))
  })

  it('S-169: un saldo inicial muestra la insignia «Saldo inicial» en Tipo (no «Factura»), una sola insignia en Estado y «—» en Unidades', async () => {
    const proveedor = { nombre: 'COMERCIALIZADORA INTERNACIONAL DE LLANTAS S.A.S' }
    conFilas([{ ...fila, id: 5, numero_documento: 'FP-9', saldo_inicial: true, unidades: null, proveedor }, { ...fila, id: 6, numero_documento: 'F-1', unidades: '0' }])
    montar()
    const filaSaldo = (await screen.findByText('FP-9')).closest('tr')!
    const tipo = filaSaldo.querySelector('td.col-tipo')!
    expect(within(tipo as HTMLElement).getByText('Saldo inicial').className).toContain('insignia')
    expect(tipo.textContent).not.toContain('Factura')
    // Estado: una sola insignia, «Confirmado» (la de Saldo inicial vive en Tipo).
    const estado = filaSaldo.querySelector('td.col-estado')!
    expect(estado.querySelectorAll('.insignia')).toHaveLength(1)
    expect(estado.textContent).toBe('Confirmado')
    // Unidades: «—» tenue, no «0»; el documento normal sigue mostrando su 0.
    const unidades = filaSaldo.querySelector('td.col-unidades')!
    expect(unidades.textContent).toBe('—')
    expect(unidades.className).toContain('cero')
    const normal = screen.getByText('F-1').closest('tr')!
    expect(normal.querySelector('td.col-unidades')!.textContent).toBe('0')
    expect(within(normal.querySelector('td.col-tipo') as HTMLElement).queryByText('Saldo inicial')).toBeNull()
    expect(normal.querySelector('td.col-tipo')!.textContent).toBe('Factura')
    // Proveedor: el nombre completo en el title de la celda.
    expect(filaSaldo.querySelector('td.col-proveedor')!.getAttribute('title')).toBe('COMERCIALIZADORA INTERNACIONAL DE LLANTAS S.A.S')
  })

  it('el estado usa la insignia compartida: Borrador en ámbar y Confirmado en verde', async () => {
    conFilas([{ ...fila, id: 1, estado: 'borrador', numero_documento: 'B-1' }, { ...fila, id: 2, estado: 'confirmado', numero_documento: 'C-1' }])
    montar()
    await screen.findByText('B-1')
    expect(screen.getByText('Borrador', { selector: '.insignia' }).className).toContain('por-vencer')
    expect(screen.getByText('Confirmado', { selector: '.insignia' }).className).toContain('al-dia')
  })

  it('«Corregida» va debajo del número, las unidades en 0 quedan tenues', async () => {
    conFilas([{ ...fila, corregido: true, unidades: null }])
    montar()
    await screen.findByText('F-100')
    expect(Array.from(document.querySelector('.celda-documento')!.children).map((h) => h.textContent)).toEqual(['F-100', 'Corregida'])
    expect(document.querySelector('td.col-unidades.cero')?.textContent).toBe('0')
  })

  it('el conteo va solo en el pie, con el total filtrado del servidor y no con las filas de la página', async () => {
    get.mockImplementation(async (url: string, o?: { params?: Record<string, unknown> }) => {
      if (url === '/ingresos/meses') return { data: { data: [{ mes: '2026-11', total: 40 }] } }
      if (url !== '/ingresos') return { data: [] }
      const total = o?.params?.corregidos ? 3 : 40
      return { data: { data: [fila], current_page: 1, last_page: 2, per_page: 25, total, from: 1, to: 1 } }
    })
    montar('/?q=F-1&proveedor=7&estado=confirmado&tipo=factura&mes=2026-11')
    expect(await screen.findByText('40 registros')).toBeTruthy()
    expect(llamadas('/ingresos')[0][1].params).toMatchObject({ q: 'F-1', proveedor_id: '7', estado: 'confirmado', tipo: 'factura', mes: '2026-11' })
    expect(screen.queryByText(/de [\d.]+ documentos/)).toBeNull()
    await userEvent.setup().click(screen.getByRole('button', { name: 'Solo corregidas' }))
    expect(await screen.findByText('3 registros')).toBeTruthy()
  })

  it('con rango personalizado el pie muestra el total de ese rango', async () => {
    montar('/?desde=2026-11-01&hasta=2026-11-30')
    expect(await screen.findByText('1 registro')).toBeTruthy()
    expect(llamadas('/ingresos')[0][1].params).toMatchObject({ desde: '2026-11-01', hasta: '2026-11-30' })
  })
})
