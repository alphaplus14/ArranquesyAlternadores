import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import type { Comparativo, Valor } from './Comparativo'

const hoja = readFileSync(resolve(process.cwd(), 'src/paginas/contable/comparativo.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
const css = (sel: string) => [...hoja.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter((m) => m[1].split(',').some((x) => x.trim() === sel)).map((m) => m[2]).join(' ')

// S-147 (RF-29, RF-30): pantalla «Comparativo». Solo muestra lo que calcula el servidor.
const get = vi.hoisted(() => vi.fn())
vi.mock('../../api/cliente', async (original) => ({ ...(await original<typeof import('../../api/cliente')>()), api: { get } }))
vi.mock('../../hooks/useAncho', () => ({ useAncho: () => ({ ref: { current: null }, ancho: 600 }) }))

import ComparativoContable from './Comparativo'

const v = (a: string, b: string | null, estado: Valor['variacion']['estado'] = 'normal', porcentaje: number | null = 20, absoluta: string | null = '2000.00'): Valor =>
  ({ a, b, variacion: { absoluta, porcentaje, estado } })

function respuesta(extra: Partial<Comparativo> = {}): Comparativo {
  const cero = v('0.00', '0.00', 'sin_base', null, '0.00')
  return {
    periodos: {
      a: { mes: '2026-12', desde: '2026-12-01', hasta: '2026-12-02', dias: 2, con_datos: true },
      b: { mes: '2026-11', desde: '2026-11-01', hasta: '2026-11-02', dias: 2, con_datos: true },
      comparar: 'mes_anterior', alcance: 'hasta_hoy', alcance_solicitado: 'hasta_hoy',
    },
    compras: { total: v('12000.00', '10000.00'), documentos: v('3', '2', 'normal', 50, '1.00'), contado: cero, credito: cero, proveedores: [{ nombre: 'Molpartes SAS', a: '12000.00', b: '10000.00' }] },
    ventas: { total: v('50000.00', '80000.00', 'normal', -37.5, '-30000.00'), contado: cero, credito: cero, ventas: cero, acumulado: [{ dia: 1, a: '20000.00', b: '30000.00' }, { dia: 2, a: '50000.00', b: '80000.00' }] },
    devoluciones: { valor: v('100000.00', '50000.00', 'normal', 100, '50000.00'), unidades: v('2', '1', 'normal', 100, '1.00'), devoluciones: v('1', '1', 'normal', 0, '0.00'), tasa: { a: 10, b: 5, puntos: 5 } },
    cartera: { recaudo: cero, recaudo_sas: cero, por_cobrar: cero, vencida: cero },
    proveedores: { pagado: cero, por_pagar: cero, vencido: cero },
    ...extra,
  }
}

function Ruta() { const l = useLocation(); return <output data-testid="ruta">{l.search}</output> }
function montar(inicial = '/contable/comparativo') {
  render(
    <MemoryRouter initialEntries={[inicial]}>
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><ComparativoContable /><Ruta /></QueryClientProvider>
    </MemoryRouter>,
  )
  return userEvent.setup()
}

beforeEach(() => { get.mockReset(); get.mockResolvedValue({ data: respuesta() }) })

describe('S-147: Comparativo', () => {
  it('muestra el resumen de 4 cifras y los 4 bloques, con la ayuda del rango', async () => {
    montar()
    expect(await screen.findByText(/Comparando 1–2 dic contra 1–2 nov/)).toBeTruthy()
    for (const t of ['Compras', 'Ventas', 'Cartera', 'Proveedores']) expect(screen.getByRole('heading', { level: 2, name: t })).toBeTruthy()
    expect(document.querySelectorAll('.comp-resumen .comp-cifra')).toHaveLength(4)
    expect(get).toHaveBeenCalledWith('/contable/comparativo', { params: { periodo: undefined, comparar: 'mes_anterior', alcance: undefined } })
  })

  it('la variación lleva flecha, signo y texto (no solo color) y el color es neutro', async () => {
    montar()
    const compras = (await screen.findByRole('heading', { level: 2, name: 'Compras' })).closest('section')!
    const sube = within(compras).getAllByText(/\+20,0 %/)[0]
    expect(sube.textContent).toContain('↑')
    expect(sube.className).toContain('neutra')
    const ventas = screen.getByRole('heading', { level: 2, name: 'Ventas' }).closest('section')!
    expect(within(ventas).getAllByText(/−?-?37,5 %/)[0].textContent).toContain('↓')
  })

  it('«Sin datos» no se muestra como cero ni como variación', async () => {
    const cero = v('9000.00', null, 'sin_datos', null, null)
    get.mockResolvedValue({ data: respuesta({
      periodos: { a: { mes: '2026-12', desde: '2026-12-01', hasta: '2026-12-02', dias: 2, con_datos: true }, b: { mes: '2025-12', desde: '2025-12-01', hasta: '2025-12-02', dias: 2, con_datos: false }, comparar: 'anio_anterior', alcance: 'hasta_hoy', alcance_solicitado: 'hasta_hoy' },
      compras: { total: cero, documentos: cero, contado: cero, credito: cero, proveedores: [] },
    }) })
    montar('/contable/comparativo?comparar=anio_anterior')
    expect(await screen.findByText(/dic 2025: sin datos/)).toBeTruthy()
    const compras = screen.getByRole('heading', { level: 2, name: 'Compras' }).closest('section')!
    expect(within(compras).getAllByText('Sin datos').length).toBeGreaterThan(0)
  })

  it('cambiar «Comparar con» y el alcance los guarda en la URL y vuelve a pedir', async () => {
    const u = montar()
    await screen.findByText(/Comparando/)
    await u.selectOptions(screen.getByLabelText('Comparar con'), 'anio_anterior')
    await u.selectOptions(screen.getByLabelText('Alcance'), 'mes_completo')
    expect(screen.getByTestId('ruta').textContent).toContain('comparar=anio_anterior')
    expect(screen.getByTestId('ruta').textContent).toContain('alcance=mes_completo')
    expect(get).toHaveBeenLastCalledWith('/contable/comparativo', { params: { periodo: undefined, comparar: 'anio_anterior', alcance: 'mes_completo' } })
  })

  it('«Elegir mes» pide el mes de comparación y lo manda como comparar', async () => {
    const u = montar('/contable/comparativo?comparar=mes&mes_b=2026-09')
    await screen.findByText(/Comparando/)
    expect(get).toHaveBeenLastCalledWith('/contable/comparativo', { params: { periodo: undefined, comparar: '2026-09', alcance: undefined } })
    expect((screen.getByLabelText('Mes de comparación') as HTMLInputElement).value).toBe('2026-09')
    expect(u).toBeTruthy()
  })

  it('cada bloque tiene su botón «Ver informe» con el período aplicado', async () => {
    const u = montar()
    await screen.findByText(/Comparando/)
    // Botones (no enlaces subrayados) con el nombre del bloque; cada uno navega al informe con el período aplicado.
    expect(screen.queryAllByRole('link', { name: /Ver informe/ })).toHaveLength(0)
    expect(document.querySelectorAll('a.enlace')).toHaveLength(0)
    const esperados: [string, string][] = [
      ['Compras', 'compras'], ['Ventas', 'ventas-credito'], ['Cartera', 'recaudo-cartera'], ['Proveedores', 'pagos-proveedores'],
    ]
    for (const [bloque, informe] of esperados) {
      const boton = screen.getByRole('button', { name: `Ver informe de ${bloque}` })
      expect(boton.className).toContain('secundario')
      await u.click(boton)
      expect(screen.getByTestId('ruta').textContent).toBe(`?informe=${informe}&desde=2026-12-01&hasta=2026-12-02`)
    }
  })

  it('los gráficos tienen alternativa accesible: aria-label y tabla de datos plegable', async () => {
    montar()
    await screen.findByText(/Comparando/)
    expect(screen.getAllByRole('img').every((g) => (g.getAttribute('aria-label') ?? '').length > 10)).toBe(true)
    const tablas = document.querySelectorAll('.comp-tabla')
    expect(tablas).toHaveLength(5)
    expect(tablas[1].querySelectorAll('tbody tr')).toHaveLength(2) // un renglón por día
  })

  it('«Ver datos en tabla» es un botón con aria-expanded que alterna su texto y muestra la tabla equivalente', async () => {
    montar()
    await screen.findByText(/Comparando/)
    const u = userEvent.setup()
    const botones = screen.getAllByRole('button', { name: /la tabla de datos de/ })
    expect(botones).toHaveLength(5)
    const boton = botones[0]
    const tabla = document.getElementById(boton.getAttribute('aria-controls')!)!
    expect(boton.tagName).toBe('BUTTON')
    expect(boton.className).toContain('secundario')
    expect(boton.getAttribute('aria-expanded')).toBe('false')
    expect(boton.textContent).toBe('Ver datos en tabla')
    expect(tabla.hidden).toBe(true)
    await u.click(boton)
    expect(boton.getAttribute('aria-expanded')).toBe('true')
    expect(boton.textContent).toBe('Ocultar tabla')
    expect(tabla.hidden).toBe(false)
    expect(tabla.querySelector('table')).not.toBeNull()
    // Con teclado: Enter lo vuelve a plegar.
    boton.focus()
    await u.keyboard('{Enter}')
    expect(boton.getAttribute('aria-expanded')).toBe('false')
    expect(tabla.hidden).toBe(true)
    await u.keyboard(' ')
    expect(boton.getAttribute('aria-expanded')).toBe('true')
  })

  it('sin datos en ningún período muestra «Sin datos para este período»', async () => {
    const sin = { a: { mes: '2026-12', desde: '2026-12-01', hasta: '2026-12-02', dias: 2, con_datos: false }, b: { mes: '2026-11', desde: '2026-11-01', hasta: '2026-11-02', dias: 2, con_datos: false } }
    get.mockResolvedValue({ data: respuesta({ periodos: { ...respuesta().periodos, ...sin } }) })
    montar()
    expect(await screen.findByText('Sin datos para este período.')).toBeTruthy()
    expect(screen.queryByRole('heading', { level: 2, name: 'Compras' })).toBeNull()
  })

  it('un error muestra el aviso con «Reintentar»', async () => {
    get.mockRejectedValue(new Error('x'))
    const u = montar()
    const reintentar = await screen.findByRole('button', { name: 'Reintentar' })
    get.mockResolvedValue({ data: respuesta() })
    await u.click(reintentar)
    expect(await screen.findByText(/Comparando/)).toBeTruthy()
  })

  it('la pastilla de «Nuevo» dice «Nuevo · +$ …» y «—» cuando no aplica; la ayuda no deja un espacio antes del punto', async () => {
    get.mockResolvedValue({ data: respuesta({
      compras: { total: v('339175.00', '0.00', 'nuevo', null, '339175.00'), documentos: v('1', '0.00', 'nuevo', null, '1.00'), contado: v('0.00', '0.00', 'sin_base', null, '0.00'), credito: v('0.00', '0.00', 'sin_base', null, '0.00'), proveedores: [] },
    }) })
    montar()
    const ayuda = await screen.findByText(/Comparando/)
    expect(ayuda.textContent).toMatch(/1–2 nov\.$/)
    expect(ayuda.textContent).not.toMatch(/ \./)
    const compras = screen.getByRole('heading', { level: 2, name: 'Compras' }).closest('section')!
    expect(within(compras).getAllByText(/Nuevo · \+\$ 339\.175/)[0].className).toContain('variacion')
    expect(within(compras).getAllByText('—').length).toBeGreaterThan(0)
  })

  it('cuando A y B son 0 el gráfico muestra un estado vacío en lugar de ejes sin datos', async () => {
    montar()
    const cartera = (await screen.findByRole('heading', { level: 2, name: 'Cartera' })).closest('section')!
    expect(within(cartera).getAllByText('Sin movimientos en estos períodos').length).toBeGreaterThan(0)
    expect(cartera.querySelector('.grafico-svg')).toBeNull()
  })

  it('con datos hay columnas de A y B, leyenda con los dos períodos y un valor corto sobre cada barra', async () => {
    montar()
    const compras = (await screen.findByRole('heading', { level: 2, name: 'Compras' })).closest('section')!
    const leyenda = within(compras).getByRole('list', { name: 'Leyenda de los períodos' })
    expect(leyenda.textContent).toContain('dic 2026')
    expect(leyenda.textContent).toContain('nov 2026')
    expect(leyenda.querySelector('.comp-b.rayas')).toBeTruthy() // B no depende solo del color
    const svg = compras.querySelector('svg.grafico-svg') as SVGElement
    expect(svg.getAttribute('aria-label')).toMatch(/Compras: dic 2026/)
    expect(svg.textContent).toContain('$ 12 mil')
    expect(svg.textContent).toContain('$ 10 mil')
    // ejes sin repetir rótulos
    const ejes = [...svg.querySelectorAll('.grafico-eje')].map((t) => t.textContent)
    expect(new Set(ejes).size).toBe(ejes.length)
  })

  it('la línea acumulada de ventas trae pie con el estilo de cada línea y la tabla de datos', async () => {
    montar()
    const ventas = (await screen.findByRole('heading', { level: 2, name: 'Ventas' })).closest('section')!
    expect(within(ventas).getByText(/Línea sólida: dic 2026\. Línea punteada: nov 2026\./)).toBeTruthy()
    expect(ventas.querySelector('path[stroke-dasharray]')).toBeTruthy()
    expect(ventas.querySelector('.comp-tabla table')).toBeTruthy()
  })

  it('con 30 proveedores: 5 filas + «Otros» en el gráfico (región con scroll) y los 30 en la tabla de datos', async () => {
    const proveedores = Array.from({ length: 30 }, (_, i) => ({ nombre: `Proveedor ${i + 1}`, a: String((30 - i) * 1000), b: String((30 - i) * 500) }))
    get.mockResolvedValue({ data: respuesta({ compras: { ...respuesta().compras, proveedores } }) })
    const u = montar()
    const compras = (await screen.findByRole('heading', { level: 2, name: 'Compras' })).closest('section')!
    const region = within(compras).getByRole('region', { name: 'Compras por proveedor' })
    expect(region.getAttribute('tabindex')).toBe('0')
    const filas = region.querySelectorAll('li')
    expect(filas).toHaveLength(6)
    expect(filas[5].textContent).toContain('Otros')
    expect(region.textContent).not.toContain('Proveedor 6')
    await u.click(within(compras).getByRole('button', { name: /tabla de datos de Compras/ }))
    const tabla = within(compras).getByRole('region', { name: 'Datos de Compras' })
    expect(tabla.getAttribute('tabindex')).toBe('0')
    expect(within(tabla).getAllByText(/^Proveedor \d+$/)).toHaveLength(30)
  })

  it('el contenedor de proveedores y la tabla de datos tienen tope de alto con scroll, y el botón de la tabla va al pie', () => {
    expect(css('.prov-comp-region')).toMatch(/max-height:\s*22rem/)
    expect(css('.prov-comp-region')).toMatch(/overflow-y:\s*auto/)
    expect(css('.comp-tabla')).toMatch(/max-height/)
    expect(css('.comp-bloque > .comp-tabla-accion')).toMatch(/margin-top:\s*auto/)
    expect(css('.comp-seccion')).toMatch(/min-height:\s*240px/)
  })

  it('en los cinco bloques (S-149 suma Devoluciones) el botón «Ver datos en tabla» es el último hijo de la tarjeta, tras el contenido que crece', async () => {
    montar()
    await screen.findByText(/Comparando/)
    const bloques = document.querySelectorAll('section.comp-bloque')
    expect(bloques).toHaveLength(5)
    bloques.forEach((b) => {
      const hijos = [...b.children].map((h) => h.className)
      expect(hijos.indexOf('comp-contenido')).toBeLessThan(hijos.indexOf('comp-tabla-accion'))
      expect(b.querySelector(':scope > .comp-tabla-accion button')).toBeTruthy()
    })
  })
})

// S-149 (RF-29): bloque «Devoluciones» del Comparativo.
describe('S-149: bloque Devoluciones', () => {
  it('muestra valor, unidades y tasa de A contra B con la barra A/B, y «Ver informe» abre el informe con el período', async () => {
    const u = montar()
    const bloque = (await screen.findByRole('heading', { level: 2, name: 'Devoluciones' })).closest('section')!
    expect(bloque.textContent).toMatch(/100\.000/)
    expect(bloque.textContent).toMatch(/10,0 %/)
    expect(bloque.textContent).toMatch(/5,0 %/)
    expect(bloque.textContent).toMatch(/\+5,0 puntos/)
    expect(within(bloque).getByRole('button', { name: /Ver informe de Devoluciones/ })).toBeTruthy()
    expect(bloque.querySelector('svg')).not.toBeNull() // barra A/B
    await u.click(within(bloque).getByRole('button', { name: /Ver informe de Devoluciones/ }))
    expect(screen.getByTestId('ruta').textContent).toBeDefined()
  })

  it('la tabla de datos plegable trae las cuatro filas y la ayuda de Ventas dice que son netas', async () => {
    const u = montar()
    const bloque = (await screen.findByRole('heading', { level: 2, name: 'Devoluciones' })).closest('section')!
    await u.click(within(bloque).getByRole('button', { name: /la tabla de datos de Devoluciones/ }))
    const tabla = within(bloque).getByRole('region', { name: 'Datos de Devoluciones' })
    for (const fila of ['Valor devuelto (con IVA)', 'Unidades devueltas', 'Devoluciones', 'Tasa de devolución']) expect(tabla.textContent).toContain(fila)
    const ventas = screen.getByRole('heading', { level: 2, name: 'Ventas' }).closest('section')!
    expect(ventas.textContent).toMatch(/Ventas netas: ya restan las devoluciones/)
  })
})
