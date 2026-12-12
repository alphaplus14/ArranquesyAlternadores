import { readFileSync } from 'node:fs'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { rangoAtajo } from '../../utilidades/atajosPeriodo'

// RF-30 / S-89 / S-91: totales en un Resumen plegable, filtros en una fila con selects y solo la tabla con scroll.
const get = vi.hoisted(() => vi.fn())
vi.mock('../../api/cliente', async (original) => {
  const real = await original<typeof import('../../api/cliente')>()
  return { ...real, api: { ...real.api, get } }
})
vi.mock('../../auth/AuthProvider', () => ({ useAuth: () => ({ tieneRol: () => true, usuario: { rol: 'contable' } }) }))

import Vencimientos from './Vencimientos'

const respuesta = {
  data: [{
    tipo: 'por_pagar', documento_id: 5, documento: 'Factura 100', titular: { id: 3, nombre: 'Proveedor Uno' },
    vence_el: '2026-11-20', valor: '100000', abonado: '0', pendiente: '100000', estado: 'vencida', dias_vencido: 8, dias_para_vencer: null,
  }],
  meta: { current_page: 1, last_page: 1, per_page: 50, total: 1 },
  aviso_dias: 7,
  totales: {
    vencidas: { cantidad: 1, pendiente: '100000' }, por_vencer: { cantidad: 0, pendiente: '0' }, todas: { cantidad: 1, pendiente: '100000' },
  },
}

beforeEach(() => {
  get.mockReset()
  get.mockResolvedValue({ data: respuesta })
})

function abrir(ruta = '/contable/vencimientos') {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(<QueryClientProvider client={qc}><MemoryRouter initialEntries={[ruta]}><Vencimientos /></MemoryRouter></QueryClientProvider>)
}

describe('Vencimientos', () => {
  it('muestra los totales en un Resumen plegable y la página de alto fijo', async () => {
    const { container } = abrir()
    await screen.findByText('Proveedor Uno')
    expect(container.querySelector('.pagina-compacta.pagina-tabla-fija')).not.toBeNull()
    const boton = screen.getByRole('button', { name: /Resumen/ })
    expect(boton.getAttribute('aria-expanded')).toBe('false')
    expect(container.querySelector('.medidas')).toBeNull()
    await userEvent.setup().click(boton)
    expect(container.querySelectorAll('.medidas .medida').length).toBe(3)
  })

  it('RF-30: columnas fijas, insignia corta, documento en dos líneas y jerarquía; no se pierde ningún dato', async () => {
    const fila = respuesta.data[0]
    get.mockResolvedValue({ data: { ...respuesta, data: [
      { ...fila, documento: 'Factura N.º FVE2633', dias_vencido: 163 },
      { ...fila, documento_id: 6, tipo: 'por_cobrar', documento: 'Venta #9', estado: 'por_vencer', dias_vencido: 0, dias_para_vencer: 3 },
      { ...fila, documento_id: 7, documento: 'Remisión sin número' },
    ] } })
    const { container } = abrir()
    await screen.findAllByText('Proveedor Uno')
    expect(container.querySelector('table.tabla-vencimientos')?.querySelectorAll('colgroup col')).toHaveLength(8)
    expect(screen.getAllByRole('columnheader').map((c) => c.textContent)).toEqual(['Estado', 'Tipo', 'Proveedor o cliente', 'Documento', 'Vence', 'Valor', 'Pendiente', 'Acciones'])
    expect(screen.getByText('Vencida · 163 d').closest('.insignia')?.getAttribute('title')).toBe('Vencida hace 163 días')
    expect(Array.from(container.querySelectorAll('.documento-vencimiento')).map((d) => Array.from(d.children).map((e) => e.textContent))).toEqual([
      ['FVE2633', 'Factura'], ['Venta #9'], ['Sin número', 'Remisión'],
    ])
    expect(container.querySelector('.documento-vencimiento')?.getAttribute('title')).toBe('Factura N.º FVE2633')
    expect(screen.getAllByText('Proveedor Uno')[0].getAttribute('title')).toBe('Proveedor Uno')
    const filas = screen.getAllByRole('row').slice(1)
    expect(filas[0].querySelector('.col-vence')?.className).toContain('fecha-vencida')
    expect(filas[1].querySelector('.col-vence')?.className).not.toContain('fecha-vencida')
    expect(within(filas[0]).getByRole('button', { name: /^Pagar Factura N\.º FVE2633/ })).toBeTruthy()
    expect(within(filas[1]).queryByRole('button', { name: /^Pagar/ })).toBeNull()
    expect(within(filas[1]).getByRole('link', { name: 'Ver cuenta de Proveedor Uno' }).getAttribute('href')).toBe('/contable/clientes/3')
    // S-124: el ojo abre el documento (sin salir de la bandeja); el nombre lleva a la cuenta.
    const bandeja = get.getMockImplementation()!
    get.mockImplementation(async (url: string, cfg: unknown) => String(url).startsWith('/documentos/')
      ? { data: { clase: 'ingreso', id: 1, tipo: 'factura', numero: 'FVE2633', estado: 'vencida', forma_pago: 'credito', fecha: '2026-06-01', titular: { nombre: 'Proveedor Uno', documento: '900' }, vence_el: '2026-07-01', usuario: 'Logística', total: '1.00', pagado: '0.00', pendiente: '1.00', saldo_inicial: false, corregida: false, cubierta_por: null, items: null } }
      : bandeja(url, cfg as never))
    const ojo = within(filas[0]).getByRole('button', { name: /^Ver .* de Proveedor Uno/ })
    expect(ojo.textContent).toBe('')
    expect(ojo.getAttribute('title')).toBe('Ver factura')
    await userEvent.click(ojo)
    expect(await screen.findByRole('dialog', { name: /^Compra #/ })).toBeTruthy()
    expect(get.mock.calls.some(([url]) => String(url).startsWith('/documentos/ingresos/'))).toBe(true)
    const css = readFileSync('src/paginas/contable/vencimientos.css', 'utf8')
    expect(css).toMatch(/\.tabla-vencimientos \{ table-layout: fixed; width: 100%; \}/)
    expect(css).toMatch(/\.tabla-vencimientos \.insignia \{ white-space: nowrap;/)
  })

  it('los filtros son una sola fila con selects en el orden Buscar, Tipo, Estado, Período, Orden', async () => {
    const { container } = abrir()
    await screen.findByText('Proveedor Uno')
    expect(container.querySelector('[role="radiogroup"]')).toBeNull()
    const etiquetas = Array.from(container.querySelectorAll('.barra-filtros .etiqueta-campo')).map((n) => n.textContent)
    expect(etiquetas).toEqual(['Buscar', 'Tipo', 'Estado', 'Período', 'Orden'])
    expect(container.querySelector('.barra-filtros')?.className).toContain('barra-lista')
    expect(container.querySelector('.tabla-viva.llena')).not.toBeNull()
  })

  it('mantiene los parámetros de la URL: tipo y estado salen como tipo= y estado= en la consulta', async () => {
    abrir()
    await screen.findByText('Proveedor Uno')
    const usuario = userEvent.setup()
    await usuario.selectOptions(screen.getByLabelText('Tipo'), 'por_pagar')
    await usuario.selectOptions(screen.getByLabelText('Estado'), 'vencidas')
    await waitFor(() => {
      const ultima = get.mock.calls[get.mock.calls.length - 1][1].params
      expect(ultima.tipo).toBe('por_pagar')
      expect(ultima.estado).toBe('vencidas')
    })
  })

  it('el período ofrece Todos (por defecto) y los atajos de vencimiento; Desde y Hasta solo en Personalizado', async () => {
    abrir()
    await screen.findByText('Proveedor Uno')
    const periodo = screen.getByLabelText('Período') as HTMLSelectElement
    expect(periodo.value).toBe('todos')
    expect(Array.from(periodo.options).map((o) => o.text)).toEqual([
      'Todos', 'Este mes', 'Mes anterior', 'Próximo mes', 'Esta semana', 'Próximos 7 días', 'Próximos 30 días', 'Personalizado',
    ])
    expect(screen.queryByLabelText('Desde')).toBeNull()
    expect(get.mock.calls.every(([, o]) => o.params.vence_desde === undefined && o.params.vence_hasta === undefined)).toBe(true)
    const usuario = userEvent.setup()
    await usuario.selectOptions(periodo, 'este_mes')
    expect(screen.queryByLabelText('Desde')).toBeNull()
    await usuario.selectOptions(periodo, 'personalizado')
    expect(screen.getByLabelText('Desde')).toBeTruthy()
    expect(screen.getByLabelText('Hasta')).toBeTruthy()
  })

  it('un atajo envía vence_desde y vence_hasta (los mismos parámetros de siempre)', async () => {
    abrir()
    await screen.findByText('Proveedor Uno')
    await userEvent.setup().selectOptions(screen.getByLabelText('Período'), 'este_mes')
    const r = rangoAtajo('este_mes')
    await waitFor(() => {
      const p = get.mock.calls[get.mock.calls.length - 1][1].params
      expect(p.vence_desde).toBe(r.desde)
      expect(p.vence_hasta).toBe(r.hasta)
    })
  })

  it('Desde posterior a Hasta avisa y no consulta ese rango', async () => {
    abrir('/contable/vencimientos?vence_desde=2026-12-10&vence_hasta=2026-12-01')
    await screen.findByText('Proveedor Uno')
    expect(screen.getByRole('alert').textContent).toContain('no puede ser posterior')
    expect(get.mock.calls.every(([, o]) => o.params.vence_desde === undefined)).toBe(true)
  })

  it('Vencidas y Por vencer del resumen no dependen del período: salen de la consulta sin filtros', async () => {
    get.mockImplementation(async (_url: string, o: { params: Record<string, unknown> }) => ({
      data: o.params.vence_desde
        ? { ...respuesta, totales: { vencidas: { cantidad: 0, pendiente: '0' }, por_vencer: { cantidad: 0, pendiente: '0' }, todas: { cantidad: 0, pendiente: '0' } } }
        : respuesta,
    }))
    const { container } = abrir('/contable/vencimientos?vence_desde=2026-12-01&vence_hasta=2026-12-31')
    await waitFor(() => expect(container.textContent).toMatch(/Vencidas\s*1/))
    expect(container.textContent).toContain('Pendiente (filtrado)')
  })
})
