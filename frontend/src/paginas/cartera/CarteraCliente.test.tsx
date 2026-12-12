import { render, screen, waitFor } from '@testing-library/react'
import { readFileSync } from 'node:fs'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, Route, Routes, Link, useLocation } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// RF-18 / S-30 / S-124: detalle de cliente: encabezado en una línea, resumen y antigüedad compactos y scroll solo en la tabla.
const get = vi.hoisted(() => vi.fn())
vi.mock('../../api/cliente', async (original) => {
  const real = await original<typeof import('../../api/cliente')>()
  return { ...real, api: { ...real.api, get } }
})
vi.mock('../../auth/AuthProvider', () => ({ useAuth: () => ({ usuario: { rol: 'mostrador' }, tieneRol: () => true }) }))

import { AvisosProvider } from '../../componentes/Avisos'
import CarteraCliente from './CarteraCliente'

const resumen = {
  cliente: { id: 7, nombre: 'Taller Norte', documento: '900', telefono: null, plazo_dias: 30, activo: true },
  ventas: '800000.00', abonado: '0', saldo: '800000.00', saldo_a_favor: false, vencido: '300000.00', proximo_vencimiento: '2026-12-30', vencida_desde: '2026-11-01',
  antiguedad: { al_dia: '500000.00', d1_30: '300000.00', d31_60: '0', d61_90: '0', mas_90: '0' },
}
const venta = (id: number, extra: object = {}) => ({
  id, factura_contapyme: `F-${id}`, cerrada_at: '2026-12-01T20:45:00Z', vence_el: '2026-12-30', total: '400000.00', aplicado: '0', aplicado_dirigido: '0', aplicado_general: '0',
  pendiente: '400000.00', estado: 'al_dia', estado_texto: 'Al día', dias_vencida: 0, rango: 'al_dia', ...extra,
})
const VENTAS = [venta(1, { estado: 'vencida', estado_texto: 'Vencida hace 5 días', vence_el: '2026-11-01', cerrada_at: '2026-10-01T05:00:00Z' }), venta(2)]
const movimiento = { tipo: 'venta', dia: '2026-12-01', momento: '2026-12-01T10:00:00-05:00', descripcion: 'Venta #1', venta_id: 1, cargo: '400000.00', abono: '0', saldo: '400000.00', anulado: false }

beforeEach(() => {
  localStorage.clear()
  get.mockReset()
  get.mockImplementation(async (url: string, cfg?: { params?: { busqueda?: string } }) => {
    if (url === '/clientes/7/cartera') return { data: { resumen, ventas: cfg?.params?.busqueda ? [VENTAS[1]] : VENTAS, ventas_total: 2, abonos: [] } }
    if (url === '/clientes/7/estado-cuenta') return { data: { saldo_inicial: '0', movimientos: [movimiento], caja_hoy_cerrada: false } }
    return { data: [] }
  })
})

function Ubicacion() {
  const { pathname, search } = useLocation()
  return <p data-testid="ubicacion">{pathname}{search}</p>
}

function abrir(entrada = '/cartera/7') {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><AvisosProvider>
      <MemoryRouter initialEntries={[entrada]}>
        <Ubicacion />
        <Routes>
          <Route path="/cartera" element={<Link to="/cartera/7">Entrar</Link>} />
          <Route path="/cartera/:clienteId" element={<CarteraCliente />} />
        </Routes>
      </MemoryRouter>
    </AvisosProvider></QueryClientProvider>,
  )
  return userEvent.setup()
}
const listo = () => screen.findByRole('heading', { name: 'Taller Norte' })

describe('S-124: detalle de cartera de un cliente', () => {
  it('sin miga suelta: «Regresar» vuelve a la lista con su estado', async () => {
    const u = abrir('/cartera?vencidos=1&q=taller')
    await u.click(screen.getByRole('link', { name: 'Entrar' }))
    await listo()
    expect(document.querySelector('.migas')).toBeNull()
    await u.click(screen.getByRole('button', { name: 'Regresar a Cartera' }))
    expect(screen.getByTestId('ubicacion').textContent).toBe('/cartera?vencidos=1&q=taller')
  })

  it('encabezado, resumen en una línea y antigüedad compacta con los datos del servidor', async () => {
    abrir()
    await listo()
    expect(screen.getByText('Doc. 900 · Plazo 30 días')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Registrar abono' }).closest('.cuenta-encabezado')).not.toBeNull()
    expect(document.querySelector('.resumen-titulo')).toBeNull()
    const linea = (document.querySelector('.resumen-linea')?.textContent ?? '').replace(/\s+/g, ' ')
    expect(linea).toContain('Saldo $ 800.000')
    expect(linea).toContain('Vencido $ 300.000')
    expect(linea).toContain('Próximo vencimiento 30/12/2026')
    const rangos = [...document.querySelectorAll('.cartera-antiguedad-rangos strong')].map((e) => (e.textContent ?? '').replace(/\s+/g, ' '))
    expect(rangos).toEqual(['$ 500.000', '$ 300.000', '$ 0', '$ 0', '$ 0'])
  })

  it('resumen abierto a media altura: las cuatro tarjetas con su icono y sus textos de apoyo', async () => {
    const u = abrir()
    await listo()
    await u.click(screen.getByRole('button', { name: /Próximo vencimiento/ }))
    expect(document.querySelector('.resumen')?.className).toContain('resumen-bajo')
    expect(document.querySelector('.resumen-barra .resumen-datos')).not.toBeNull()
    const tarjetas = [...document.querySelectorAll('.resumen .medida')]
    expect(tarjetas.map((m) => (m.textContent ?? '').replace(/\s+/g, ' '))).toEqual([
      'Saldo$ 800.000Ventas $ 800.000 · abonos $ 0', 'Vencido$ 300.000desde 01/11/2026', 'Próximo vencimiento30/12/2026', 'Ventas a crédito2',
    ])
    expect(tarjetas.every((m) => m.querySelector('.medida-icono svg'))).toBe(true)
    const css = readFileSync('src/index.css', 'utf8')
    expect(css).toMatch(/\.resumen\.resumen-bajo \.medida-icono \{[^}]*width: 26px; height: 26px/)
    expect(css).toMatch(/\.resumen\.resumen-bajo \.medida-numero \{[^}]*font-size: 19px[^}]*font-weight: 500/)
  })

  it('el buscador ocupa el espacio libre y los controles miden 34 px, con sus etiquetas encima', async () => {
    abrir()
    await listo()
    expect(document.querySelector('.fila-seccion')?.className).toContain('fila-detalle')
    expect(screen.getByText('Sección')).toBeTruthy()
    const css = readFileSync('src/index.css', 'utf8')
    expect(screen.getByText('Buscar')).toBeTruthy()
    expect(css).toMatch(/\.fila-detalle \.filtros-ventas-cartera > \.campo-buscar \{ order: 0; flex: 1 1 12rem; \}/)
    expect(css).toMatch(/\.fila-detalle \.segmentado \{[^}]*height: 34px/)
    expect(css).toMatch(/\.fila-detalle \.filtros-ventas-cartera select,[^{]*\{[^}]*height: 34px/)
  })

  it('la ventana no hace scroll: página de alto fijo y tabla desplazable; selector y filtros en la misma fila', async () => {
    abrir()
    await listo()
    expect(document.querySelector('.pagina-tabla-fija.detalle-cuenta')).not.toBeNull()
    expect(screen.getByRole('region', { name: 'Cuenta del cliente (desplazable)' }).className).toContain('tabla-viva llena')
    const fila = document.querySelector('.fila-seccion') as HTMLElement
    expect(fila.contains(screen.getByRole('radio', { name: 'Ventas a crédito' }))).toBe(true)
    expect(fila.contains(screen.getByLabelText('Estado'))).toBe(true)
    expect(fila.contains(screen.getByLabelText('Período'))).toBe(true)
  })

  it('el recuento vive solo en el pie y sigue a los filtros', async () => {
    const u = abrir()
    await listo()
    expect(screen.queryByText(/de 2 ventas/)).toBeNull()
    expect(screen.getByText('2 registros').closest('.paginacion')).not.toBeNull()
    await u.type(screen.getByLabelText('Buscar por número de venta o factura de Contapyme'), 'F-2')
    await waitFor(() => expect(screen.getByText('1 registro')).toBeTruthy())
    await u.click(screen.getByRole('button', { name: 'Limpiar los filtros' }))
    await waitFor(() => expect(screen.getByText('2 registros')).toBeTruthy())
  })

  it('«Cierre» sin hora (también en los saldos cargados), insignia de estado y vencida en rojo', async () => {
    abrir()
    await listo()
    expect([...document.querySelectorAll('td[data-etiqueta="Cierre"]')].map((td) => td.textContent)).toEqual(['01/10/2026', '01/12/2026'])
    expect(screen.getByText('Vencida hace 5 días').className).toContain('insignia vencida')
    expect(document.querySelector('td.fecha-vencida')?.textContent).toBe('01/11/2026')
  })

  it('«Estado de cuenta» usa la misma fila, tabla desplazable y pie', async () => {
    const u = abrir()
    await listo()
    await u.click(screen.getByRole('radio', { name: 'Estado de cuenta' }))
    expect(await screen.findByText('1 movimiento')).toBeTruthy()
    expect((document.querySelector('.fila-seccion') as HTMLElement).contains(screen.getByLabelText('Período'))).toBe(true)
    expect(screen.getByRole('region', { name: 'Cuenta del cliente (desplazable)' }).className).toContain('tabla-viva llena')
  })

  it('los filtros llegan al borde de la tabla y el resumen comparte sus márgenes', () => {
    const css = readFileSync('src/index.css', 'utf8')
    expect(css).toMatch(/\.limpiar-reserva:has\(> \[hidden\]\) \{ display: none; \}/)
    expect(css).toMatch(/> \.limpiar-reserva \{ order: 1; width: auto;/)
    expect(css).toMatch(/\.resumen-linea\.resumen-bajo \.resumen-barra \{ padding-left: 20px; padding-right: 20px; \}/)
    expect(css).toMatch(/\.resumen\.resumen-bajo\.abierto \.medidas \{ padding: 8px 20px 12px;/)
    expect(css).toMatch(/\.detalle-cuenta > \.tarjeta-tabla \{ padding-left: 20px; padding-right: 20px; \}/)
  })

  it('S-73: «Documento» es la primera columna y la paginación pide la página al servidor', async () => {
    abrir()
    await listo()
    expect([...document.querySelectorAll('.tabla-documentos th')].map((th) => th.textContent)).toEqual(['Documento', 'Cierre', 'Total (IVA incl.)', 'Aplicado', 'Pendiente', 'Vence', 'Estado', 'Acciones'])
    expect(document.querySelector('.doc-cartera')?.textContent).toMatch(/F-1/)
    expect(screen.getByRole('button', { name: 'Página siguiente' })).toBeTruthy()
    expect(get.mock.calls.some(([u, cfg]) => u === '/clientes/7/cartera' && cfg?.params?.por_pagina === 25 && cfg?.params?.page === 1)).toBe(true)
    expect(screen.getByPlaceholderText('N.º de factura o remisión')).toBeTruthy()
  })

  it('antigüedad en cinco cajitas con su título a la vista', async () => {
    abrir()
    await listo()
    expect(screen.getByText('Antigüedad de la cartera').className).toBe('cartera-antiguedad-titulo')
    expect(document.querySelectorAll('.cartera-antiguedad.en-cajas .cartera-antiguedad-rangos li')).toHaveLength(5)
  })
})

describe('S-124: estado de cuenta paginado', () => {
  const conPaginas = () => get.mockImplementation(async (url: string, cfg?: { params?: { page?: number } }) => {
    if (url === '/clientes/7/cartera') return { data: { resumen, ventas: VENTAS, ventas_total: 2, abonos: [] } }
    if (url === '/clientes/7/estado-cuenta') {
      const page = cfg?.params?.page ?? 1
      return { data: { saldo_inicial: '0', movimientos: [{ ...movimiento, saldo: page === 1 ? '400000.00' : '900000.00' }], caja_hoy_cerrada: false, paginacion: { current_page: page, last_page: 2, per_page: 25, total: 26 } } }
    }
    return { data: [] }
  })

  it('pide la página al servidor, la guarda en la URL y vuelve a la 1 al cambiar el período', async () => {
    conPaginas()
    const usuario = userEvent.setup()
    abrir('/cartera/7?vista=cuenta')

    expect(await screen.findByText('26 movimientos')).toBeTruthy()
    await usuario.click(screen.getByRole('button', { name: 'Página 2' }))
    expect(await screen.findByText(/900\.000/)).toBeTruthy()
    expect(screen.getByTestId('ubicacion').textContent).toContain('ec_pagina=2')
    expect(get).toHaveBeenCalledWith('/clientes/7/estado-cuenta', { params: { desde: undefined, hasta: undefined, page: 2, por_pagina: 25 } })

    await usuario.selectOptions(screen.getByLabelText('Período'), 'personalizado')
    expect(screen.getByTestId('ubicacion').textContent).toContain('ec_periodo=personalizado')
    expect(screen.getByTestId('ubicacion').textContent).not.toContain('ec_pagina')
  })
})

describe('S-124: «Ver» abre la venta sin salir de la cuenta', () => {
  it('desde las ventas y desde el estado de cuenta, conservando la URL', async () => {
    const base = get.getMockImplementation()!
    get.mockImplementation(async (url: string, cfg?: unknown) => url === '/documentos/ventas/1'
      ? { data: { clase: 'venta', id: 1, tipo: 'factura', numero: 'F-1', estado: 'vigente', forma_pago: 'credito', fecha: '2026-10-01', titular: { nombre: 'Taller Norte', documento: '900' }, vence_el: null, usuario: 'Mostrador', total: '400000.00', pagado: '0.00', pendiente: '400000.00', saldo_inicial: false, corregida: false, cubierta_por: null, items: null } }
      : base(url, cfg as never))
    const usuario = userEvent.setup()
    abrir('/cartera/7?vista=cuenta')

    await usuario.click(await screen.findByRole('button', { name: 'Ver la venta #1' }))
    expect(await screen.findByRole('dialog', { name: 'Venta #1 · F-1' })).toBeTruthy()
    expect(screen.getByTestId('ubicacion').textContent).toBe('/cartera/7?vista=cuenta&doc=1')

    await usuario.keyboard('{Escape}')
    expect(screen.getByTestId('ubicacion').textContent).toBe('/cartera/7?vista=cuenta')
    await usuario.click(screen.getByRole('radio', { name: 'Ventas a crédito' }))
    await usuario.click((await screen.findAllByRole('button', { name: /^Ver la venta / }))[0])
    expect(await screen.findByRole('dialog')).toBeTruthy()
    expect(screen.getByTestId('ubicacion').textContent).toBe('/cartera/7?doc=1')
  })
})
