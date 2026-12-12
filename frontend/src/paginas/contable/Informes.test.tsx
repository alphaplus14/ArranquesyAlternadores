import { readFileSync } from 'node:fs'
import { hoyEnBogota } from '../../utilidades/periodos'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { rangoAtajo } from '../../utilidades/atajosPeriodo'

// S-89 / S-97: la barra de Informes es una cuadrícula uniforme y la Vista de Cartera recuperada es un select.
const get = vi.hoisted(() => vi.fn())
vi.mock('../../api/cliente', async (original) => {
  const real = await original<typeof import('../../api/cliente')>()
  return { ...real, api: { ...real.api, get } }
})
vi.mock('../../auth/AuthProvider', () => ({ useAuth: () => ({ tieneRol: () => true, usuario: { rol: 'contable' } }) }))

import Informes from './Informes'

const vacia = {
  data: [], meta: { current_page: 1, last_page: 1, per_page: 50, total: 0 },
  totales: {
    total_recuperado: '0', cantidad_abonos: 0, clientes: 0, total_anulado: '0', cantidad_anulados: 0, por_cuenta: [],
    // S-146: el Recaudo de cartera lee también estos totales.
    abonos: '0', recaudo_sas: '0', cantidad_recaudo_sas: 0, total_recaudado: '0', aplicado_a_facturas: '0', saldo_a_favor: '0',
  },
}

beforeEach(() => {
  get.mockReset()
  get.mockImplementation(async (url: string) => {
    if (url.startsWith('/reportes/')) return { data: vacia }
    if (url === '/cuentas-pago') return { data: { data: [] } }
    return { data: [] }
  })
})

function abrir(ruta: string) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(<QueryClientProvider client={qc}><MemoryRouter initialEntries={[ruta]}><Informes /></MemoryRouter></QueryClientProvider>)
}

describe('Informes: barra de filtros', () => {
  it('usa la cuadrícula uniforme en todos los informes', async () => {
    const { container } = abrir('/contable/informes')
    await waitFor(() => expect(get).toHaveBeenCalled())
    expect(container.querySelector('.barra-filtros')?.classList.contains('barra-uniforme')).toBe(true)
    // El selector de proveedor llena su celda (hijo directo del campo de la barra).
    expect(container.querySelector('.barra-uniforme .barra-filtros-campo .selector')).not.toBeNull()
  })

  it('la fila llena el ancho: Buscar y Proveedor pesan más, Tipo de documento conserva su ancho y queda de último', async () => {
    const { container } = abrir('/contable/informes')
    await waitFor(() => expect(get).toHaveBeenCalled())
    const barra = container.querySelector('.barra-uniforme') as HTMLElement
    const campos = Array.from(barra.children).filter((c) => c.classList.contains('barra-filtros-campo'))
    const etiqueta = (c: Element) => c.querySelector('.etiqueta-campo')?.textContent
    expect(campos.map(etiqueta)).toEqual(['Buscar', 'Período', 'Proveedor', 'Forma de pago', 'Tipo de documento'])
    expect(campos[0].classList.contains('barra-filtros-busqueda')).toBe(true)
    expect(campos[2].classList.contains('barra-campo-grande')).toBe(true) // Proveedor
    expect(campos[4].classList.contains('barra-campo-fijo')).toBe(true) // Tipo de documento, de último
    expect(campos[1].classList.contains('barra-campo-grande') || campos[1].classList.contains('barra-campo-fijo')).toBe(false)
    expect(campos[3].classList.contains('barra-campo-grande') || campos[3].classList.contains('barra-campo-fijo')).toBe(false)
  })

  it('la Vista de Cartera recuperada es un select «Vista» (no un control segmentado) y cambia la consulta', async () => {
    const { container } = abrir('/contable/informes?informe=cartera-recuperada')
    const vista = await screen.findByLabelText('Vista') as HTMLSelectElement
    expect(vista.tagName).toBe('SELECT')
    expect(Array.from(vista.options).map((o) => o.text)).toEqual(['Detalle', 'Por cliente'])
    // Solo queda el control segmentado del Informe, no el de Vista.
    expect(container.querySelectorAll('[role="radiogroup"]').length).toBe(1)
    await userEvent.setup().selectOptions(vista, 'por_cliente')
    await waitFor(() => {
      const ultima = get.mock.calls.filter((c) => c[0] === '/reportes/cartera-recuperada').pop()
      expect(ultima?.[1].params.vista).toBe('por_cliente')
    })
  })

  it('Cartera recuperada no tiene filtro «Cliente»: el buscador cubre cliente y documento, y no se envía cliente_id', async () => {
    const { container } = abrir('/contable/informes?informe=cartera-recuperada&cliente=7')
    await screen.findByLabelText('Vista')
    expect(screen.queryByLabelText('Cliente')).toBeNull()
    expect(screen.queryByPlaceholderText('Escriba 2 letras o más')).toBeNull()
    expect(screen.getByPlaceholderText('Cliente, documento, factura, referencia o nota')).toBeTruthy()
    await waitFor(() => {
      const llamada = get.mock.calls.filter((c) => c[0] === '/reportes/cartera-recuperada').pop()
      expect(llamada?.[1].params.cliente_id).toBeUndefined()
    })
    // Barra en una fila: Buscar, Período, Vista, Cuenta, Aplicación y Orden (sin «Estado»: siempre vigentes).
    const etiquetas = Array.from(container.querySelectorAll('.barra-filtros .etiqueta-campo')).map((n) => n.textContent)
    expect(etiquetas).toEqual(['Buscar', 'Período', 'Vista', 'Cuenta', 'Aplicación', 'Orden'])
    expect(container.querySelector('.barra-filtros')?.classList.contains('barra-fila-unica')).toBe(true)
  })

  it('Cartera recuperada pide siempre solo lo vigente (sin `estado`); un enlace viejo con estado se ignora y no cuenta como filtro', async () => {
    abrir('/contable/informes?informe=cartera-recuperada&estado=anulados')
    await screen.findByLabelText('Vista')
    await waitFor(() => expect(get.mock.calls.some((c) => c[0] === '/reportes/cartera-recuperada')).toBe(true))
    const llamada = get.mock.calls.filter((c) => c[0] === '/reportes/cartera-recuperada').pop()
    expect(llamada?.[1].params.estado).toBeUndefined()
    expect(screen.queryByLabelText('Estado')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Limpiar filtros' })).toBeNull()
  })

  it('«Aplicación» sigue en Cartera recuperada y envía tipo_aplicacion (A una factura / General)', async () => {
    abrir('/contable/informes?informe=cartera-recuperada')
    await userEvent.setup().selectOptions(await screen.findByLabelText('Aplicación'), 'general')
    await waitFor(() => expect(get.mock.calls.filter((c) => c[0] === '/reportes/cartera-recuperada').pop()?.[1].params.tipo_aplicacion).toBe('general'))
  })

  it('en Ventas a crédito el filtro «Cliente» sigue', async () => {
    abrir('/contable/informes?informe=ventas-credito')
    await waitFor(() => expect(screen.getByPlaceholderText('Escriba 2 letras o más')).toBeTruthy())
  })
})

describe('S-139: Pagado a proveedores', () => {
  const totales = {
    total_pagado: '300000.00', cantidad_pagos: 3, proveedores: 2, total_anulado: '70000.00', cantidad_anulados: 1,
    por_cuenta: [{ cuenta_id: 1, cuenta: 'Efectivo', tipo: 'efectivo', total: '300000.00', cantidad: 3 }],
    pendiente_actual: '1250000.00',
  }
  const meta = { current_page: 1, last_page: 1, per_page: 50, total: 1 }
  const pago = {
    id: 5, fecha: '2026-10-02', proveedor: { id: 9, nombre: 'Eléctricos del Sur', nit: '900.123.456' }, documento: { ingreso_id: 3, tipo: 'factura', numero: 'FE-77' },
    valor: '100000.00', cuenta: { id: 1, nombre: 'Efectivo', tipo: 'efectivo' }, referencia: 'TRF-1', nota: null, usuario: { id: 2, name: 'Contable' }, anulado: false, anulacion: null, pendiente_documento: '80000.00',
  }
  const pagoAnulado = { ...pago, id: 6, anulado: true, anulacion: { motivo: 'Duplicado', created_at: '2026-10-03T10:00:00Z', usuario: null }, pendiente_documento: null }
  const pagoSaldado = { ...pago, id: 7, documento: { ingreso_id: 4, tipo: 'remision', numero: 'RM-1' }, pendiente_documento: '0.00' }
  const mes = { mes: '2026-10', pagos: 2, pagado: '300000.00', cantidad_anulados: 1, anulado: '70000.00', acumulado: '300000.00', pendiente_cierre: '1400000.00' }
  const proveedor = { proveedor: { id: 9, nombre: 'Eléctricos del Sur', nit: '900.123.456' }, pagos: 2, pagado: '300000.00', anulado: '0.00', ultimo_pago: '2026-10-10', pendiente_actual: '50000.00' }

  beforeEach(() => {
    get.mockImplementation(async (url: string, config?: { params?: { vista?: string } }) => {
      if (url === '/reportes/pagos-proveedores') {
        const vista = config?.params?.vista
        return { data: { data: vista === 'por_mes' ? [mes] : vista === 'por_proveedor' ? [proveedor] : [pago, pagoAnulado, pagoSaldado], meta, totales } }
      }
      return url.startsWith('/reportes/') ? { data: vacia } : { data: [] }
    })
  })

  const ultima = () => get.mock.calls.filter((c) => c[0] === '/reportes/pagos-proveedores').pop()?.[1].params

  it('aparece en el selector de informes, sin botones de exportar ni imprimir', async () => {
    const { container } = abrir('/contable/informes?informe=pagos-proveedores')
    expect(await screen.findByRole('radio', { name: 'Pagado a proveedores' })).toBeTruthy()
    await screen.findByText('Documento pagado')
    expect(screen.queryByRole('button', { name: /exportar|imprimir|excel|descargar/i })).toBeNull()
    expect(container.querySelector('a[download]')).toBeNull()
  })

  it('la barra: buscar, período, proveedor, vista y orden en una fila; sin «Estado» ni «Cuenta»', async () => {
    const { container } = abrir('/contable/informes?informe=pagos-proveedores')
    await screen.findByText('Documento pagado')
    const etiquetas = Array.from(container.querySelectorAll('.barra-filtros .etiqueta-campo')).map((n) => n.textContent)
    expect(etiquetas).toEqual(['Buscar', 'Período', 'Proveedor', 'Vista', 'Orden'])
    expect(screen.queryByLabelText('Cuenta')).toBeNull()
    expect(screen.queryByLabelText('Estado')).toBeNull()
    expect(container.querySelector('.barra-filtros')?.className).toContain('barra-fila-unica')
    expect(screen.getByPlaceholderText('Proveedor, NIT, documento, referencia o nota')).toBeTruthy()
    // Período: este mes, mes anterior, este año y «Todo».
    const periodo = screen.getByLabelText('Período') as HTMLSelectElement
    expect(Array.from(periodo.options).map((o) => o.text)).toEqual(['Este mes', 'Mes anterior', 'Este año', 'Todo', 'Personalizado'])
  })

  it('cambia de vista (Detalle, Por mes, Por proveedor) y cada una pinta su tabla', async () => {
    abrir('/contable/informes?informe=pagos-proveedores')
    const usuario = userEvent.setup()
    const vista = await screen.findByLabelText('Vista') as HTMLSelectElement
    expect(Array.from(vista.options).map((o) => o.text)).toEqual(['Detalle', 'Por mes', 'Por proveedor'])
    await screen.findByText('Documento pagado')

    await usuario.selectOptions(vista, 'por_mes')
    expect(await screen.findByText('Acumulado')).toBeTruthy()
    expect(screen.getByText('Pendiente al cierre')).toBeTruthy()
    expect(screen.getByText(/1\.400\.000/)).toBeTruthy()
    expect(screen.getByText('octubre de 2026')).toBeTruthy()
    // Por mes mira el año en curso.
    await waitFor(() => expect(ultima().vista).toBe('por_mes'))
    expect(ultima().desde).toBe(rangoAtajo('este_anio').desde)

    await usuario.selectOptions(vista, 'por_proveedor')
    expect(await screen.findByText('Saldo pendiente')).toBeTruthy()
    expect(screen.getAllByText(/50\.000/).length).toBeGreaterThan(0)
    // Se puede ordenar por saldo pendiente.
    await usuario.selectOptions(screen.getByLabelText('Orden'), 'saldo_desc')
    await waitFor(() => expect(ultima().orden).toBe('saldo_desc'))
    await waitFor(() => expect(ultima().vista).toBe('por_proveedor'))
    expect(ultima().desde).toBe(rangoAtajo('este_mes').desde)
    expect(screen.getByRole('link', { name: 'Ver cuenta de Eléctricos del Sur' }).getAttribute('href')).toBe('/contable/proveedores/9?pestana=historial')
  })

  it('pide siempre solo lo vigente (sin `estado`); un enlace viejo con estado se ignora y no cuenta como filtro', async () => {
    abrir('/contable/informes?informe=pagos-proveedores&estado=anulados')
    await screen.findByText('Documento pagado')
    await waitFor(() => expect(ultima()).toBeTruthy())
    expect(ultima().estado).toBeUndefined()
    expect(screen.queryByRole('button', { name: 'Limpiar filtros' })).toBeNull()
  })

  it('los filtros viajan a la consulta (búsqueda) y «Limpiar filtros» los quita', async () => {
    abrir('/contable/informes?informe=pagos-proveedores&q=trf')
    await screen.findByText('Documento pagado')
    await waitFor(() => expect(ultima()).toMatchObject({ q: 'trf' }))

    await userEvent.setup().click(screen.getByRole('button', { name: 'Limpiar filtros' }))
    await waitFor(() => {
      const p = ultima()
      expect(p.estado).toBeUndefined()
      expect(p.q).toBeUndefined()
    })
    expect(screen.queryByRole('button', { name: 'Limpiar filtros' })).toBeNull()
  })

  it('«Todo» envía Desde y Hasta vacíos (sin límite de fechas)', async () => {
    abrir('/contable/informes?informe=pagos-proveedores')
    await screen.findByText('Documento pagado')
    await userEvent.setup().selectOptions(screen.getByLabelText('Período'), 'todos')
    await waitFor(() => expect(ultima()).toMatchObject({ desde: '', hasta: '' }))
  })

  it('el resumen muestra total pagado, pagos, proveedores y el anulado aparte, con el total por cuenta', async () => {
    abrir('/contable/informes?informe=pagos-proveedores')
    await screen.findByText('Documento pagado')
    expect(screen.getByRole('list', { name: 'Pagado por cuenta' })).toBeTruthy()
    expect(screen.getByText('Total pagado')).toBeTruthy() // el resumen compacto se ve abierto por defecto
    expect(screen.getByText('Anulado (aparte)')).toBeTruthy()
    expect(screen.getByText('Proveedores')).toBeTruthy()
  })

  it('un enlace antiguo con `cuenta` no falla: no se envía y no cuenta como filtro activo', async () => {
    abrir('/contable/informes?informe=pagos-proveedores&cuenta=4')
    await screen.findByText('Documento pagado')
    await waitFor(() => expect(ultima()).toBeTruthy())
    expect(ultima().cuenta_pago_id).toBeUndefined()
    expect(screen.queryByRole('button', { name: 'Limpiar filtros' })).toBeNull()
  })

  it('el resumen trae «Por pagar hoy» (a hoy, sin importar el período) y el detalle, el pendiente del documento', async () => {
    abrir('/contable/informes?informe=pagos-proveedores')
    await screen.findByText('Documento pagado')
    // El resumen recuerda si quedó plegado (otro test lo plegó): se abre solo si hace falta.
    expect(screen.getByText('Por pagar hoy')).toBeTruthy()
    // RF-29: el aviso va en tooltip (title), no en una segunda línea; las cifras siguen.
    expect(screen.queryByText('A hoy, sin importar el período')).toBeNull()
    expect(screen.getByTitle('A hoy, sin importar el período').textContent).toMatch(/Por pagar hoy/)
    expect(document.querySelector('.resumen-pagado')).not.toBeNull()
    expect(screen.getAllByText(/1\.250\.000/).length).toBeGreaterThan(0)
    // La franja por cuenta sigue.
    expect(screen.getByRole('list', { name: 'Pagado por cuenta' })).toBeTruthy()
    expect(screen.getByText('Pendiente del documento')).toBeTruthy()
    const filas = screen.getAllByRole('row')
    const de = (texto: string) => filas.find((f) => f.textContent?.includes(texto))!.textContent ?? ''
    expect(de('FE-77')).toMatch(/80\.000/)       // con saldo
    expect(de('RM-1')).toContain('Al día')       // saldado: «Al día», no «—»
    expect(de('Anulado')).toContain('—')         // anulado: no aplica
  })
})

describe('RF-29: informe «Remisiones»', () => {
  it('el selector dice «Remisiones» (no «sin facturar») y la clave de la URL no cambia', async () => {
    abrir('/contable/informes?informe=remisiones-pendientes')
    const radio = await screen.findByRole('radio', { name: 'Remisiones' })
    expect(radio.getAttribute('aria-checked')).toBe('true')
    expect(screen.queryByText('Remisiones sin facturar')).toBeNull()
    expect(get).toHaveBeenCalledWith('/reportes/remisiones-pendientes', expect.anything())
  })

  it('ya no muestra el texto descriptivo ni su contenedor, y la consulta no cambia', async () => {
    abrir('/contable/informes?informe=remisiones-pendientes')
    await screen.findByRole('radio', { name: 'Remisiones' })
    expect(screen.queryByText(/todavía no tienen una factura confirmada que las cubra/)).toBeNull()
    expect(document.getElementById('ayuda-remisiones')).toBeNull()
    expect(get).toHaveBeenCalledWith('/reportes/remisiones-pendientes', expect.anything())
  })

  it('los demás informes no ganan ni pierden texto descriptivo por este cambio', async () => {
    abrir('/contable/informes?informe=compras')
    await screen.findByRole('radio', { name: 'Compras' })
    expect(screen.queryByText(/todavía no tienen una factura confirmada que las cubra/)).toBeNull()
  })
})

// S-146 (RF-29, RF-30): pestaña «Recaudo de cartera» (abonos reales + anotaciones «Recaudo SAS»).
const totalesRecaudo = {
  abonos: '800000.00', cantidad_abonos: 1, recaudo_sas: '50000.00', cantidad_recaudo_sas: 1, total_recaudado: '850000.00',
  aplicado_a_facturas: '700000.00', saldo_a_favor: '100000.00', total_anulado: '0.00', cantidad_anulados: 0,
  por_cuenta: [{ cuenta_id: 1, cuenta: 'Efectivo', tipo: 'efectivo', abonos: '800000.00', recaudo_sas: '50000.00', total: '850000.00', cantidad: 2 }],
}
const filaAbono = {
  clave: 'abono-r4', origen: 'abono', id: 9, recibo_id: 4, fecha: '2026-12-01', cliente: { id: 3, nombre: 'Talleres Henry', documento: '900123' },
  valor: '800000.00', cuenta: { id: 1, nombre: 'Efectivo', tipo: 'efectivo' }, referencia: 'TRF-1', nota: null,
  documentos: [{ venta_id: 1, tipo: 'factura', numero: 'FE-1', valor: '300000.00' }, { venta_id: 2, tipo: 'factura', numero: 'FE-2', valor: '400000.00' }],
  documento_contapyme: null, aplicado: '700000.00', saldo_a_favor: '100000.00', usuario: { id: 2, name: 'Ana' }, anulado: false, motivo_anulacion: null,
}
const filaSas = {
  clave: 'sas-5', origen: 'sas', id: 5, recibo_id: null, fecha: '2026-12-02', cliente: null, valor: '50000.00', cuenta: { id: 1, nombre: 'Efectivo', tipo: 'efectivo' },
  referencia: null, nota: 'cobro', documentos: [], documento_contapyme: { tipo: 'factura', numero: 'FE-777' }, aplicado: null, saldo_a_favor: null,
  usuario: { id: 2, name: 'Ana' }, anulado: false, motivo_anulacion: null,
}

describe('S-146: Recaudo de cartera', () => {
  it('el selector tiene «Recaudo de cartera» después de «Cartera recuperada» y antes de «Devoluciones» (S-149)', async () => {
    abrir('/contable/informes')
    const nombres = (await screen.findAllByRole('radio')).map((r) => r.getAttribute('aria-label') ?? r.textContent)
    const i = nombres.findIndex((n) => /Recaudo de cartera/.test(n ?? ''))
    expect(nombres.map((n) => n?.trim())).toEqual(expect.arrayContaining(['Cartera recuperada', 'Recaudo de cartera', 'Pagado a proveedores']))
    expect(nombres[i - 1]).toMatch(/Cartera recuperada/)
    expect(nombres[i + 1]).toMatch(/Devoluciones/)
    expect(nombres[i + 2]).toMatch(/Pagado a proveedores/)
  })

  it('abre con el mes vigente y sin más filtros, y pide /reportes/recaudo-cartera', async () => {
    const mes = rangoAtajo('este_mes')
    abrir('/contable/informes?informe=recaudo-cartera')
    await waitFor(() => expect(get).toHaveBeenCalledWith('/reportes/recaudo-cartera', expect.anything()))
    const params = get.mock.calls.find((c) => c[0] === '/reportes/recaudo-cartera')![1].params
    expect(params).toMatchObject({ desde: mes.desde, hasta: mes.hasta })
    expect(params.origen).toBeUndefined()
    expect(params.estado).toBeUndefined()
  })

  it('la barra queda con Buscar, Período, Origen y Cuenta; sin Estado ni Cliente, y un enlace antiguo con ellos se ignora', async () => {
    const { container } = abrir('/contable/informes?informe=recaudo-cartera&estado=anulados&cliente=7&cliente_nombre=Ana')
    await waitFor(() => expect(get).toHaveBeenCalledWith('/reportes/recaudo-cartera', expect.anything()))
    const etiquetas = Array.from(container.querySelectorAll('.barra-filtros .etiqueta-campo')).map((n) => n.textContent)
    expect(etiquetas).toEqual(['Buscar', 'Período', 'Origen', 'Cuenta'])
    const params = get.mock.calls.find((c) => c[0] === '/reportes/recaudo-cartera')![1].params
    expect(params.estado).toBeUndefined()
    expect(params.cliente_id).toBeUndefined()
    expect(screen.queryByText(/filtros? activos?/)).toBeNull() // los parámetros antiguos no cuentan como filtro
  })

  it('los filtros viven en la URL: origen y período se envían al servidor', async () => {
    abrir('/contable/informes?informe=recaudo-cartera&desde=2026-11-01&hasta=2026-11-30&origen=sas')
    await waitFor(() => expect(get).toHaveBeenCalledWith('/reportes/recaudo-cartera', expect.anything()))
    const params = get.mock.calls.find((c) => c[0] === '/reportes/recaudo-cartera')![1].params
    expect(params).toMatchObject({ desde: '2026-11-01', hasta: '2026-11-30', origen: 'sas' })
    expect((await screen.findByLabelText('Origen') as HTMLSelectElement).value).toBe('sas')
  })

  it('muestra las pastillas de origen, los subtotales separados y el total', async () => {
    get.mockImplementation(async (url: string) => (url === '/reportes/recaudo-cartera'
      ? { data: { data: [filaSas, filaAbono], meta: { current_page: 1, last_page: 1, per_page: 50, total: 2 }, totales: totalesRecaudo } }
      : { data: [] }))
    abrir('/contable/informes?informe=recaudo-cartera')
    expect(await screen.findByText('Recaudo SAS', { selector: '.chip' })).toBeTruthy()
    expect(screen.getByText('Abono', { selector: '.chip' })).toBeTruthy()
    expect(screen.getByText('FE-777', { exact: false })).toBeTruthy() // número de Contapyme como texto
    expect(screen.getByText(/2 documentos/)).toBeTruthy() // un recibo en varias facturas
    expect(screen.getByLabelText('Recaudado por cuenta')).toBeTruthy()
    expect(screen.getByText('Abonos de clientes').closest('li')?.textContent).toMatch(/afecta la cartera/)
    expect(screen.getByText('Recaudo SAS (anotado)').closest('li')?.textContent).toMatch(/no afecta la cartera/)
    expect(screen.getByText('Total recaudado', { selector: '.indicador-etiqueta' }).closest('li')?.textContent).toMatch(/850\.000/)
  })

  it('sin registros muestra «No hay recaudos en este período»', async () => {
    get.mockImplementation(async (url: string) => (url === '/reportes/recaudo-cartera'
      ? { data: { data: [], meta: { current_page: 1, last_page: 1, per_page: 50, total: 0 }, totales: { ...totalesRecaudo, abonos: '0', recaudo_sas: '0', total_recaudado: '0', por_cuenta: [] } } }
      : { data: [] }))
    abrir('/contable/informes?informe=recaudo-cartera')
    expect(await screen.findByText('No hay recaudos en este período')).toBeTruthy()
  })
})


// RF-29: patrón común de tres informes (columnas agrupadas y total al final; S-165 y S-166).
describe('RF-29: jerarquía de Recaudo de cartera, Remisiones y Ventas a crédito', () => {
  const servir = (ruta: string, filas: unknown[], totales: unknown, total = filas.length) => get.mockImplementation(async (url: string) => (url === ruta
    ? { data: { data: filas, meta: { current_page: 1, last_page: 1, per_page: 50, total }, totales } }
    : { data: [] }))
  const montar = async (informe: string) => {
    const { container } = abrir(`/contable/informes?informe=${informe}`)
    await waitFor(() => expect(container.querySelector('.tabla-informe tbody tr')).not.toBeNull())
    return container
  }
  const encabezados = (c: HTMLElement) => Array.from(c.querySelectorAll('.tabla-informe thead th')).map((n) => n.textContent)
  const celdas = (c: HTMLElement, fila = 0) => Array.from(c.querySelectorAll('.tabla-informe tbody tr')[fila].children).map((n) => n.textContent)
  const totales = (c: HTMLElement) => Array.from(c.querySelectorAll('.tabla-informe .fila-total')).map((f) => Array.from(f.children).map((n) => n.textContent))
  const enDias = (n: number) => new Date(Date.parse(hoyEnBogota()) + n * 86_400_000).toISOString().slice(0, 10)
  const venta = (id: number, vence: number, saldo: string, extra = {}) => ({
    id, cliente: { id: 1, nombre: 'Talleres Henry' }, fecha: '2026-12-01', vence_el: enDias(vence), factura_contapyme: 'A1', documento: 'Factura N.º A1',
    items: 0, base: null, iva: null, total: '119000.00', anulada: false, saldo_pendiente: saldo, ...extra,
  })

  it('Recaudo: cuatro columnas y los totales al final de la tabla', async () => {
    servir('/reportes/recaudo-cartera', [filaSas, filaAbono], totalesRecaudo)
    const c = await montar('recaudo-cartera')
    expect(c.querySelector('.total-informe')).toBeNull()
    expect(encabezados(c)).toEqual(['Cliente', 'Documento', 'Cuenta', 'Valor'])
    const [total, subtotal] = totales(c)
    expect(total[0]).toBe('Total recaudado')
    expect(total[1]).toMatch(/850\.000.*Aplicado \$\s*700\.000.*A favor \$\s*100\.000/)
    expect(subtotal[0]).toBe('Abonos de clientes (1) · Recaudo SAS anotado (1)')
    expect(subtotal[1]).toMatch(/800\.000 \+ \$\s*50\.000/)
    expect(celdas(c, 1)[0]).toMatch(/Talleres Henry.*Abono.*900123 · 01\/12\/2026 · Registró Ana/)
    expect(celdas(c, 1)[1]).toMatch(/2 documentos.*Recibo #4/)
    expect(celdas(c, 1)[2]).toBe('EfectivoTRF-1')
    expect(celdas(c, 1)[3]).toMatch(/800\.000.*Aplicado \$\s*700\.000.*A favor \$\s*100\.000/)
    expect(celdas(c, 0)[3]).not.toMatch(/Aplicado/)
  })

  it('Recaudo: si todo se aplicó, «Aplicado» no aparece ni en la fila ni en el total', async () => {
    servir('/reportes/recaudo-cartera', [{ ...filaAbono, aplicado: '800000.00', saldo_a_favor: '0.00' }], { ...totalesRecaudo, aplicado_a_facturas: '800000.00', saldo_a_favor: '0.00' })
    const c = await montar('recaudo-cartera')
    expect(totales(c)[0][1]).not.toMatch(/Aplicado/)
    expect(celdas(c)[3]).not.toMatch(/Aplicado|A favor/)
  })

  it('Recaudo: sigue sin scroll horizontal en escritorio', async () => {
    servir('/reportes/recaudo-cartera', [filaAbono], totalesRecaudo)
    const c = await montar('recaudo-cartera')
    expect(c.querySelector('.tabla-desplazable')?.classList.contains('sin-scroll-x')).toBe(true)
    expect(readFileSync('src/paginas/contable/tablas-informe.css', 'utf8')).toMatch(/\.tabla-viva\.llena\.sin-scroll-x \{ overflow-x: hidden; \}/)
  })

  it('Remisiones: total al final y ámbar desde 30 días', async () => {
    const remision = (id: number, dias: number, borrador: unknown = null) => ({
      id, numero_documento: `R-${id}`, proveedor: { id: 1, nombre: 'Delco Remy' }, fecha: '2026-11-01', forma_pago: 'credito', total: '1000.00', dias, factura_borrador: borrador,
    })
    servir('/reportes/remisiones-pendientes', [remision(1, 30, { id: 9, numero_documento: 'FC-9' }), remision(2, 29)], { total: '90000.00' })
    const c = await montar('remisiones-pendientes')
    expect(encabezados(c)).toEqual(['Proveedor', 'Fecha', 'Antigüedad', 'Valor provisional'])
    expect(celdas(c, 0)[0]).toBe('Delco RemyRemisión R-1 · Factura en borrador FC-9')
    expect(celdas(c, 1)[0]).toBe('Delco RemyRemisión R-2')
    const filas = c.querySelectorAll('.tabla-informe tbody tr')
    expect(filas[0].querySelector('.insignia.por-vencer')?.textContent).toBe('30 días')
    expect(filas[1].querySelector('.insignia')).toBeNull()
    expect(c.querySelector('.total-informe')).toBeNull()
    expect(totales(c)).toEqual([['Total', expect.stringMatching(/90\.000/)]])
  })

  it('Ventas a crédito: sin Base ni IVA, y el plazo alerta solo con saldo pendiente', async () => {
    servir('/reportes/ventas-credito', [
      venta(1, -3, '119000.00'), venta(2, 0, '1.00'), venta(3, 7, '1.00'), venta(4, 8, '1.00'), venta(5, -10, '0.00'),
      venta(6, -10, '0.00', { anulada: true }),
    ], { base: '0.00', iva: '0.00', total: '714000.00' })
    const c = await montar('ventas-credito')
    expect(c.querySelector('.total-informe')).toBeNull()
    expect(totales(c)).toEqual([['Totales', expect.stringMatching(/714\.000/)]])
    expect(encabezados(c)).toEqual(['Cliente', 'Vence', 'Total'])
    expect(celdas(c)[0]).toBe('Talleres HenryVenta #1 · Factura N.º A1 · 01/12/2026')
    const plazo = Array.from(c.querySelectorAll('.tabla-informe tbody tr:not(.fila-total)')).map((f) => [
      f.children[1].textContent!.slice(10), f.querySelector('.insignia')?.classList[2] ?? null,
    ])
    expect(plazo).toEqual([
      ['vencida hace 3 días', 'vencida'], ['vence hoy', 'por-vencer'], ['en 7 días', 'por-vencer'], ['en 8 días', null], ['Sin saldo', null], ['', null],
    ])
    expect(celdas(c, 5)[0]).toMatch(/Anulada/)
  })
})

// S-149 (RF-07, RF-29, RF-30): pestaña «Devoluciones».
const resumenDev = {
  desde: '2026-12-01', hasta: '2026-12-10', unidades: 3, valor: '300000.00', devoluciones: 2, vendido: '3000000.00', tasa: 10,
  valor_contado: '100000.00', valor_credito: '200000.00',
  anterior: { desde: '2026-11-01', hasta: '2026-11-10', unidades: 1, valor: '150000.00', devoluciones: 1, vendido: '1500000.00', tasa: 10 },
  variacion_valor: { absoluta: '150000', porcentaje: 100, estado: 'normal' }, variacion_tasa_puntos: 0,
}
const bloquesDev = {
  por_motivo: [{ motivo: 'Producto defectuoso', unidades: 2, devoluciones: 1, valor: '200000.00' }],
  referencias: [{ id: 1, codigo: 'IM204', descripcion: 'REGULADOR', unidades: 2, valor: '200000.00' }],
  por_proveedor: [{ clave: 1, nombre: 'Delco Remy', unidades: 3, valor: '300000.00', vendido: '1000000.00', tasa: 30 }],
  por_calidad: [{ clave: 'fino', nombre: 'fino', unidades: 3, valor: '300000.00', vendido: '1000000.00', tasa: 30 }],
  por_categoria: [{ clave: 1, nombre: 'Reguladores', unidades: 3, valor: '300000.00', vendido: '1000000.00', tasa: 30 }],
  por_usuario: [{ usuario: 'Ana', devoluciones: 2, valor: '300000.00' }],
  sin_atribuir: { devoluciones: 0, valor: '0.00' },
  evolucion: [{ mes: '2026-07', valor: '0.00', unidades: 0, vendido: '0.00', tasa: null, dias_promedio: null }, { mes: '2026-12', valor: '300000.00', unidades: 3, vendido: '3000000.00', tasa: 10, dias_promedio: 4 }],
  dias_promedio: 4,
}
const filaDev = {
  reverso_id: 7, fecha: '2026-12-05', venta_id: 55, fecha_venta: '2026-12-01', dias: 4, cliente: null, forma_pago: 'contado', tipo: 'devolucion',
  referencia: { id: 1, codigo: 'IM204', descripcion: 'REGULADOR', calidad: 'fino', categoria: 'Reguladores' }, proveedor: 'Delco Remy', cantidad: 2, valor: '200000.00',
  motivo: 'Producto defectuoso', usuario: 'Ana',
}
const respuestaDev = (data: unknown[] = [filaDev]) => ({
  data, meta: { current_page: 1, last_page: 1, per_page: 50, total: data.length }, totales: { unidades: 3, valor: '300000.00', devoluciones: 2 },
  resumen: resumenDev, bloques: bloquesDev, opciones: { motivos: ['Producto defectuoso'], usuarios: [{ id: 2, nombre: 'Ana' }] },
})

describe('S-149: Devoluciones', () => {
  beforeEach(() => {
    vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
  })

  it('abre con el mes vigente y pide /contable/informes/devoluciones; los filtros viven en la URL', async () => {
    const mes = rangoAtajo('este_mes')
    get.mockImplementation(async (url: string) => (url === '/contable/informes/devoluciones' ? { data: respuestaDev() } : { data: [] }))
    abrir('/contable/informes?informe=devoluciones')
    await waitFor(() => expect(get).toHaveBeenCalledWith('/contable/informes/devoluciones', expect.anything()))
    expect(get.mock.calls.find((c) => c[0] === '/contable/informes/devoluciones')![1].params).toMatchObject({ desde: mes.desde, hasta: mes.hasta })

    get.mockClear()
    abrir('/contable/informes?informe=devoluciones&desde=2026-11-01&hasta=2026-11-30&tipo_venta=credito&motivo=Ya%20no%20lo%20necesita&q=IM204')
    await waitFor(() => expect(get).toHaveBeenCalledWith('/contable/informes/devoluciones', expect.anything()))
    expect(get.mock.calls.find((c) => c[0] === '/contable/informes/devoluciones')![1].params)
      .toMatchObject({ desde: '2026-11-01', hasta: '2026-11-30', tipo_venta: 'credito', motivo: 'Ya no lo necesita', q: 'IM204' })
    expect((await screen.findAllByLabelText('Tipo de venta') as HTMLSelectElement[]).at(-1)!.value).toBe('credito')
  })

  it('RF-29: la barra solo tiene Buscar, Período, Vista, Tipo de venta y Motivo (sin Categoría, Calidad, Proveedor, Registrado por ni Cliente)', async () => {
    get.mockImplementation(async (url: string) => (url === '/contable/informes/devoluciones' ? { data: respuestaDev() } : { data: [] }))
    abrir('/contable/informes?informe=devoluciones')
    await screen.findAllByLabelText('Tipo de venta')
    for (const etiqueta of ['Vista', 'Tipo de venta', 'Motivo']) expect(screen.getAllByLabelText(etiqueta).length).toBeGreaterThan(0)
    expect(screen.getByPlaceholderText('Nº de venta o código de referencia')).toBeTruthy()
    for (const quitado of ['Categoría', 'Calidad', 'Proveedor', 'Registrado por', 'Cliente']) expect(screen.queryByLabelText(quitado), quitado).toBeNull()
  })

  it('RF-29: un enlace antiguo con categoría, calidad, proveedor, registrado por o cliente no los envía ni cuenta como filtro', async () => {
    get.mockImplementation(async (url: string) => (url === '/contable/informes/devoluciones' ? { data: respuestaDev() } : { data: [] }))
    abrir('/contable/informes?informe=devoluciones&categoria=3&calidad=fino&proveedor=2&usuario=5&cliente=9&cliente_nombre=Ana')
    await waitFor(() => expect(get).toHaveBeenCalledWith('/contable/informes/devoluciones', expect.anything()))
    const params = get.mock.calls.find((c) => c[0] === '/contable/informes/devoluciones')![1].params
    for (const k of ['categoria_id', 'calidad', 'proveedor_id', 'usuario_id', 'cliente_id']) expect(params, k).not.toHaveProperty(k)
    expect(await screen.findByText(/Total del período/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Limpiar filtros/ })).toBeNull()
  })

  it('RF-29: el buscador crece hasta los filtros (clase barra-devoluciones con flex-grow en el buscador)', async () => {
    const { readFileSync } = await import('node:fs')
    const css = readFileSync('src/index.css', 'utf8')
    expect(css).toMatch(/barra-devoluciones > [.]barra-filtros-campo[.]barra-filtros-busqueda [{] flex: 1 1 18rem; min-width: 18rem; [}]/)
    get.mockImplementation(async (url: string) => (url === '/contable/informes/devoluciones' ? { data: respuestaDev() } : { data: [] }))
    abrir('/contable/informes?informe=devoluciones')
    await screen.findAllByLabelText('Tipo de venta')
    expect(document.querySelector('.barra-devoluciones')).not.toBeNull()
  })

  it('muestra el resumen con la tasa y su denominador, la variación y la tabla con su fila de totales', async () => {
    get.mockImplementation(async (url: string) => (url === '/contable/informes/devoluciones' ? { data: respuestaDev() } : { data: [] }))
    abrir('/contable/informes?informe=devoluciones')
    const tasa = (await screen.findByText('Tasa de devolución', { selector: '.indicador-etiqueta' })).closest('li')!
    await waitFor(() => expect(tasa.textContent).toMatch(/10,0 %/))
    expect(tasa.textContent).toMatch(/3\.000\.000 vendido/) // denominador visible
    expect(screen.getByText('A crédito (bajó cartera)').closest('li')?.textContent).toMatch(/200\.000/)
    expect(screen.getByText('De contado (salió de caja)').closest('li')?.textContent).toMatch(/100\.000/)
    expect(screen.getByRole('status').textContent).toMatch(/\+100,0 %/)
    expect(screen.getByText('#55')).toBeTruthy()
    expect(screen.getByText('Producto defectuoso', { selector: 'td' })).toBeTruthy()
    expect(screen.getByText(/Total del período/).closest('tr')?.textContent).toMatch(/300\.000/)
  })

  it('sin devoluciones muestra «No hay devoluciones en este período» y la tasa «—» si no hubo ventas', async () => {
    get.mockImplementation(async (url: string) => (url === '/contable/informes/devoluciones'
      ? { data: { ...respuestaDev([]), resumen: { ...resumenDev, valor: '0.00', unidades: 0, devoluciones: 0, vendido: '0.00', tasa: null, valor_contado: '0.00', valor_credito: '0.00' } } }
      : { data: [] }))
    abrir('/contable/informes?informe=devoluciones')
    expect(await screen.findByText('No hay devoluciones en este período')).toBeTruthy()
    expect(screen.getByText('Tasa de devolución', { selector: '.indicador-etiqueta' }).closest('li')?.textContent).toMatch(/—/)
    expect(screen.getByText('Sin ventas en el período')).toBeTruthy()
  })

  it('la vista Análisis trae los bloques, cada uno con su botón «Ver datos en tabla» plegable', async () => {
    get.mockImplementation(async (url: string) => (url === '/contable/informes/devoluciones' ? { data: respuestaDev() } : { data: [] }))
    abrir('/contable/informes?informe=devoluciones&vista=analisis')
    for (const t of ['Devoluciones por motivo', 'Referencias más devueltas', 'Por proveedor', 'Por calidad', 'Por categoría', 'Evolución de la tasa de devolución', 'Devoluciones por mostrador']) {
      expect(await screen.findByRole('heading', { name: t })).toBeTruthy()
    }
    const boton = screen.getByRole('button', { name: /Ver la tabla de datos de Por proveedor/ })
    expect(boton.getAttribute('aria-expanded')).toBe('false')
    await userEvent.setup().click(boton)
    expect(boton.getAttribute('aria-expanded')).toBe('true')
    expect(boton.textContent).toMatch(/Ocultar tabla/)
    expect(screen.getByRole('region', { name: 'Datos de Por proveedor' }).textContent).toMatch(/Delco Remy.*30,0 %/)
  })
})

// RF-29: subtítulos de las tarjetas de resumen en una sola línea.
describe('RF-29: subtítulos de las tarjetas de informes', () => {
  it('Devoluciones: textos cortos, y el texto completo original en title', async () => {
    get.mockImplementation(async (url: string) => (url === '/contable/informes/devoluciones' ? { data: respuestaDev() } : { data: [] }))
    abrir('/contable/informes?informe=devoluciones')
    const pie = (etiqueta: string) => screen.getByText(etiqueta, { selector: '.indicador-etiqueta' }).closest('li')!.querySelector('.indicador-sub') as HTMLElement | null
    await screen.findByText('Valor devuelto', { selector: '.indicador-etiqueta' })
    await waitFor(() => expect(pie('Valor devuelto')).not.toBeNull())
    const valor = pie('Valor devuelto')!
    expect(valor.textContent).toBe('2 devoluciones · 3 unidades')
    expect(valor.getAttribute('title')).toBe('2 devoluciones · 3 unidades · con IVA')
    const tasa = pie('Tasa de devolución')!
    expect(tasa.textContent).toMatch(/^Sobre \$\s3\.000\.000 vendido$/)
    expect(tasa.getAttribute('title')).toMatch(/vendido en el período$/)
  })

  it('el subtítulo es de una sola línea (nowrap + ellipsis) en todos los informes con tarjetas', async () => {
    const { readFileSync } = await import('node:fs')
    const css = readFileSync('src/componentes/resumenCompacto.css', 'utf8')
    expect(css).toMatch(/[.]indicador-sub [{][^}]*overflow: hidden; text-overflow: ellipsis; white-space: nowrap;/)
    expect(css).toMatch(/[.]indicador-texto [{] min-width: 0/)
  })
})

// RF-29 (S-97): los resúmenes de los informes usan el componente compartido «ResumenCompacto» (una fila, ocultable).
describe('RF-29: resumen compacto unificado en los informes', () => {
  const porCuenta = [{ cuenta_id: 1, cuenta: 'Efectivo', tipo: 'efectivo', total: '300000.00', cantidad: 3, abonos: '300000.00', recaudo_sas: '0.00' }]
  const meta = { current_page: 1, last_page: 1, per_page: 50, total: 0 }
  const totalesPorUrl: Record<string, unknown> = {
    '/reportes/cartera-recuperada': { total_recuperado: '1200000.00', cantidad_abonos: 12, clientes: 5, total_anulado: '0.00', cantidad_anulados: 0, por_cuenta: porCuenta },
    '/reportes/pagos-proveedores': { total_pagado: '300000.00', cantidad_pagos: 3, proveedores: 2, total_anulado: '0.00', cantidad_anulados: 0, por_cuenta: porCuenta, pendiente_actual: '1250000.00' },
    '/reportes/recaudo-cartera': { abonos: '500000.00', cantidad_abonos: 2, recaudo_sas: '350000.00', cantidad_recaudo_sas: 1, total_recaudado: '850000.00', total_anulado: '0.00', cantidad_anulados: 0, por_cuenta: porCuenta },
  }
  beforeEach(() => {
    localStorage.clear()
    get.mockImplementation(async (url: string) => {
      if (url === '/contable/informes/devoluciones') return { data: respuestaDev() }
      if (url in totalesPorUrl) return { data: { data: [], meta, totales: totalesPorUrl[url] } }
      return { data: url.startsWith('/reportes/') ? vacia : [] }
    })
  })
  const fila = (nombre: string) => screen.getByText(nombre, { selector: '.indicador-etiqueta' }).closest('li')!

  it('Cartera recuperada: «Recuperado» es el principal; «Abonos» y «Clientes» van de apoyo, con las mismas cifras', async () => {
    abrir('/contable/informes?informe=cartera-recuperada')
    await waitFor(() => expect(fila('Recuperado').textContent).toMatch(/1\.200\.000/))
    expect(fila('Recuperado').className).toContain('principal')
    expect(fila('Abonos').className).not.toContain('principal')
    expect(fila('Abonos').textContent).toMatch(/12/)
    expect(fila('Clientes').textContent).toMatch(/5/)
    expect(document.querySelectorAll('.resumen-compacto-indicadores > li')).toHaveLength(3) // una sola fila de tres indicadores
    expect(screen.getByLabelText('Recuperado por cuenta')).toBeTruthy()
  })

  it('Pagado a proveedores, Recaudo de cartera y Devoluciones conservan sus indicadores y cifras', async () => {
    abrir('/contable/informes?informe=pagos-proveedores')
    await waitFor(() => expect(fila('Total pagado').textContent).toMatch(/300\.000/))
    expect(fila('Por pagar hoy').textContent).toMatch(/1\.250\.000/)
    expect(fila('Total pagado').className).toContain('tono-verde')
    expect(fila('Por pagar hoy').className).toContain('tono-rojo')
  })

  it('Recaudo de cartera: el total recaudado es el principal y los subtotales siguen aparte', async () => {
    abrir('/contable/informes?informe=recaudo-cartera')
    await waitFor(() => expect(fila('Total recaudado').textContent).toMatch(/850\.000/))
    expect(fila('Total recaudado').className).toContain('principal')
    expect(fila('Abonos de clientes').textContent).toMatch(/500\.000.*afecta la cartera/)
    expect(fila('Recaudo SAS (anotado)').textContent).toMatch(/350\.000.*no afecta la cartera/)
  })

  it('Devoluciones: «Valor devuelto» principal en rojo, y la variación sigue debajo de la fila', async () => {
    abrir('/contable/informes?informe=devoluciones')
    await waitFor(() => expect(fila('Valor devuelto').textContent).toMatch(/300\.000/))
    expect(fila('Valor devuelto').className).toMatch(/principal/)
    expect(fila('Valor devuelto').className).toContain('tono-rojo')
    expect(screen.getByRole('status').textContent).toMatch(/Contra/)
  })

  it('el botón oculta el resumen en el informe y la elección se recuerda al volver', async () => {
    const u = userEvent.setup()
    const { unmount } = abrir('/contable/informes?informe=cartera-recuperada')
    await u.click(await screen.findByRole('button', { name: 'Ocultar resumen' }))
    expect(document.querySelector('.resumen-compacto-indicadores')).toBeNull()
    unmount()
    abrir('/contable/informes?informe=cartera-recuperada')
    expect(await screen.findByRole('button', { name: 'Mostrar resumen' })).toBeTruthy()
    expect(document.querySelector('.resumen-compacto-indicadores')).toBeNull()
  })
})

describe('S-183: Compras sin resultados explica qué no cuenta', () => {
  it('sin compras avisa que los saldos iniciales de proveedores no son compras y dónde verlos', async () => {
    abrir('/contable/informes?informe=compras')
    expect(await screen.findByText(/No hay compras en el período\. Los saldos iniciales de proveedores cargados desde Contapyme no cuentan como compras; los encuentra en Cuentas por pagar\./)).toBeTruthy()
  })
})
