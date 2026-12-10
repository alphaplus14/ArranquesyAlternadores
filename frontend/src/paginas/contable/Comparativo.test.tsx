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

// S-147 (RF-29, RF-30) y S-175: pantalla «Comparativo». Solo muestra lo que calcula el servidor.
const get = vi.hoisted(() => vi.fn())
vi.mock('../../api/cliente', async (original) => ({ ...(await original<typeof import('../../api/cliente')>()), api: { get } }))
vi.mock('../../hooks/useAncho', () => ({ useAncho: () => ({ ref: { current: null }, ancho: 600 }) }))
// Hoy es el 10 de diciembre de 2026 (hora de Bogotá): el mes vigente es 2026-12.
vi.mock('../../componentes/fechas', async (original) => ({ ...(await original<typeof import('../../componentes/fechas')>()), hoy: () => '2026-12-10' }))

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

function Ruta() { const l = useLocation(); return <output data-testid="ruta">{l.pathname}{l.search}</output> }
function montar(inicial = '/contable/comparativo') {
  render(
    <MemoryRouter initialEntries={[inicial]}>
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><ComparativoContable /><Ruta /></QueryClientProvider>
    </MemoryRouter>,
  )
  return userEvent.setup()
}
const bloque = (nombre: string) => screen.getByRole('region', { name: nombre })
const ruta = () => screen.getByTestId('ruta').textContent
const ultimoPedido = () => get.mock.calls.at(-1)?.[1]?.params

beforeEach(() => { get.mockReset(); get.mockResolvedValue({ data: respuesta() }) })

describe('S-147: Comparativo', () => {
  it('muestra el resumen de 5 cifras y los 5 bloques, con el rango para lectores de pantalla', async () => {
    montar()
    expect(await screen.findByText(/Comparando 1–2 dic contra 1–2 nov/)).toBeTruthy()
    for (const t of ['Ventas', 'Devoluciones', 'Cartera', 'Compras', 'Proveedores']) expect(screen.getByRole('heading', { level: 3, name: t })).toBeTruthy()
    expect(document.querySelectorAll('.comp-resumen .comp-cifra')).toHaveLength(5)
    expect(get).toHaveBeenCalledWith('/contable/comparativo', { params: { periodo: undefined, comparar: 'mes_anterior', alcance: undefined } })
  })

  it('la variación lleva flecha, signo y texto (no solo color) y el color es neutro', async () => {
    montar()
    const compras = (await screen.findByRole('heading', { level: 3, name: 'Compras' })).closest('section')!
    const sube = within(compras).getAllByText(/\+20,0 %/)[0]
    expect(sube.textContent).toContain('↑')
    expect(sube.className).toContain('neutra')
    expect(within(bloque('Ventas')).getAllByText(/−?-?37,5 %/)[0].textContent).toContain('↓')
  })

  it('«Sin datos» no se muestra como cero ni como variación, y se avisa a la vista', async () => {
    const cero = v('9000.00', null, 'sin_datos', null, null)
    get.mockResolvedValue({ data: respuesta({
      periodos: { a: { mes: '2026-12', desde: '2026-12-01', hasta: '2026-12-02', dias: 2, con_datos: true }, b: { mes: '2025-12', desde: '2025-12-01', hasta: '2025-12-02', dias: 2, con_datos: false }, comparar: 'anio_anterior', alcance: 'hasta_hoy', alcance_solicitado: 'hasta_hoy' },
      compras: { total: cero, documentos: cero, contado: cero, credito: cero, proveedores: [] },
    }) })
    montar('/contable/comparativo?comparar=anio_anterior')
    const aviso = await screen.findByText(/dic 2025: sin datos/)
    expect(aviso.closest('.solo-lector')).toBeNull()
    const compras = bloque('Compras')
    expect(within(compras).getAllByText('Sin datos').length).toBeGreaterThan(0)
    // Sin dato de B no hay barra de B (ni una en cero).
    expect(compras.querySelector('.comp-cifra-principal .comp-par-b')).toBeNull()
  })

  it('cada bloque tiene su enlace «Ver informe de …» (con forma de botón) con el período aplicado', async () => {
    const u = montar()
    await screen.findByText(/Comparando/)
    const esperados: [string, string, string][] = [
      ['Ventas', 'ventas a crédito', 'ventas-credito'], ['Devoluciones', 'devoluciones', 'devoluciones'], ['Cartera', 'recaudo de cartera', 'recaudo-cartera'],
      ['Compras', 'compras', 'compras'], ['Proveedores', 'pagos a proveedores', 'pagos-proveedores'],
    ]
    for (const [nombre, informe, clave] of esperados) {
      const enlace = within(bloque(nombre)).getByRole('link', { name: `Ver informe de ${informe}` })
      expect(enlace.className).toContain('boton')
      expect(enlace.className).toContain('secundario')
      expect(enlace.getAttribute('href')).toBe(`/contable/informes?informe=${clave}&desde=2026-12-01&hasta=2026-12-02`)
    }
    await u.click(within(bloque('Compras')).getByRole('link', { name: 'Ver informe de compras' }))
    expect(ruta()).toBe('/contable/informes?informe=compras&desde=2026-12-01&hasta=2026-12-02')
  })

  it('los gráficos tienen alternativa accesible: aria-label y tabla de datos plegable', async () => {
    montar()
    await screen.findByText(/Comparando/)
    expect(screen.getAllByRole('img').every((g) => (g.getAttribute('aria-label') ?? '').length > 10)).toBe(true)
    expect(document.querySelectorAll('.comp-tabla')).toHaveLength(5)
    expect(bloque('Ventas').querySelectorAll('.comp-tabla tbody tr')).toHaveLength(2) // un renglón por día
  })

  it('«Ver datos en tabla» es un botón con aria-expanded que alterna su texto y muestra la tabla equivalente', async () => {
    const u = montar()
    await screen.findByText(/Comparando/)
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

  it('un error muestra el aviso con «Reintentar»', async () => {
    get.mockRejectedValue(new Error('x'))
    const u = montar()
    const reintentar = await screen.findByRole('button', { name: 'Reintentar' })
    get.mockResolvedValue({ data: respuesta() })
    await u.click(reintentar)
    expect(await screen.findByText(/Comparando/)).toBeTruthy()
  })

  it('la pastilla de «Nuevo» dice «Nuevo · +$ …» y «—» cuando no aplica; la frase del rango no deja un espacio antes del punto', async () => {
    get.mockResolvedValue({ data: respuesta({
      compras: { total: v('339175.00', '0.00', 'nuevo', null, '339175.00'), documentos: v('1', '0.00', 'nuevo', null, '1.00'), contado: v('0.00', '0.00', 'sin_base', null, '0.00'), credito: v('0.00', '0.00', 'sin_base', null, '0.00'), proveedores: [] },
    }) })
    montar()
    const ayuda = await screen.findByText(/Comparando/)
    expect(ayuda.textContent).toMatch(/1–2 nov\.$/)
    expect(ayuda.textContent).not.toMatch(/ \./)
    const compras = bloque('Compras')
    expect(within(compras).getAllByText(/Nuevo · \+\$ 339\.175/)[0].className).toContain('variacion')
    expect(within(compras).getAllByText('—').length).toBeGreaterThan(0)
  })

  it('la línea acumulada de ventas trae su leyenda, el pie con el estilo de cada línea y la tabla de datos', async () => {
    montar()
    const ventas = (await screen.findByRole('heading', { level: 3, name: 'Ventas' })).closest('section')!
    expect(within(ventas).getByRole('heading', { level: 4, name: 'Acumulado por día' })).toBeTruthy()
    expect(within(ventas).getByRole('list', { name: 'Leyenda de los períodos' })).toBeTruthy()
    expect(within(ventas).getByText(/Línea sólida: dic 2026\. Línea punteada: nov 2026\./)).toBeTruthy()
    expect(ventas.querySelector('path[stroke-dasharray]')).toBeTruthy()
    expect(ventas.querySelector('.comp-tabla table')).toBeTruthy()
  })

  it('con 30 proveedores: 5 filas + «Otros» en el gráfico (región con scroll) y los 30 en la tabla de datos', async () => {
    const proveedores = Array.from({ length: 30 }, (_, i) => ({ nombre: `Proveedor ${i + 1}`, a: String((30 - i) * 1000), b: String((30 - i) * 500) }))
    get.mockResolvedValue({ data: respuesta({ compras: { ...respuesta().compras, proveedores } }) })
    const u = montar()
    const compras = (await screen.findByRole('heading', { level: 3, name: 'Compras' })).closest('section')!
    const region = within(compras).getByRole('region', { name: 'Compras por proveedor' })
    expect(region.getAttribute('tabindex')).toBe('0')
    const filas = region.querySelectorAll('li')
    expect(filas).toHaveLength(6)
    expect(filas[5].textContent).toContain('Otros')
    expect(region.textContent).not.toContain('Proveedor 6')
    expect(within(compras).getByRole('list', { name: 'Leyenda de los períodos' }).querySelector('.comp-b.rayas')).toBeTruthy()
    await u.click(within(compras).getByRole('button', { name: /tabla de datos de Compras/ }))
    const tabla = within(compras).getByRole('region', { name: 'Datos de Compras' })
    expect(tabla.getAttribute('tabindex')).toBe('0')
    expect(within(tabla).getAllByText(/^Proveedor \d+$/)).toHaveLength(30)
  })

  it('el contenedor de proveedores y la tabla de datos tienen tope de alto con scroll; las secciones no reservan alto vacío', () => {
    expect(css('.prov-comp-region')).toMatch(/max-height:\s*22rem/)
    expect(css('.prov-comp-region')).toMatch(/overflow-y:\s*auto/)
    expect(css('.comp-tabla')).toMatch(/max-height/)
    expect(css('.comp-seccion')).not.toMatch(/min-height/)
    expect(css('.comp-bloque-pie')).toMatch(/margin-top:\s*auto/)
  })
})

// S-175: controles del período, a la vista y sin errores que corregir.
describe('S-175: controles del Comparativo', () => {
  it('el mes se elige con flechas (con nombre en palabras) o en una lista en español; no hay mes siguiente al actual', async () => {
    const u = montar()
    await screen.findByText(/Comparando/)
    const lista = screen.getByLabelText('Mes') as HTMLSelectElement
    expect(lista.tagName).toBe('SELECT')
    expect(lista.value).toBe('2026-12')
    expect(lista.selectedOptions[0].textContent).toBe('Diciembre 2026')
    expect([...lista.querySelectorAll('optgroup')].map((g) => g.label).slice(0, 2)).toEqual(['2026', '2025'])
    expect([...lista.options].some((o) => o.value > '2026-12')).toBe(false) // nada futuro
    const siguiente = screen.getByRole('button', { name: /Ver el mes siguiente/ })
    expect(siguiente).toHaveProperty('disabled', true)
    const anterior = screen.getByRole('button', { name: 'Ver el mes anterior: Noviembre 2026' })
    expect(anterior.getAttribute('title')).toBe('Ver el mes anterior: Noviembre 2026')
    expect(anterior.textContent).toBe('') // solo icono: el nombre va en aria-label y title
    await u.click(anterior)
    expect(ruta()).toContain('periodo=2026-11')
    expect(ultimoPedido()).toEqual({ periodo: '2026-11', comparar: 'mes_anterior', alcance: undefined })
  })

  it('«Volver a este mes» solo se ofrece lejos del mes actual y deja el período por defecto', async () => {
    const u = montar('/contable/comparativo?periodo=2026-09')
    await screen.findByText(/Comparando/)
    expect((screen.getByLabelText('Mes') as HTMLSelectElement).value).toBe('2026-09')
    await u.click(screen.getByRole('button', { name: 'Ver el mes siguiente: Octubre 2026' }))
    expect(ruta()).toContain('periodo=2026-10')
    await u.click(screen.getByRole('button', { name: 'Volver a este mes' }))
    expect(ruta()).not.toContain('periodo=')
    // En el mes actual no se ofrece. Va en la línea del rótulo «Mes», así que aparecer o desaparecer no mueve los controles.
    expect(screen.queryByRole('button', { name: 'Volver a este mes' })).toBeNull()
    expect(document.querySelector('.comp-campo-mes-cabeza label')!.textContent).toBe('Mes')
    expect(css('.comp-campo-mes-cabeza')).toMatch(/min-height:\s*30px/)
    expect(css('.comparativo .comp-boton-hoy')).toMatch(/min-height:\s*28px/)
  })

  it('«Comparar con» y «Días que se comparan» son opciones a la vista: cambian la URL y vuelven a pedir', async () => {
    const u = montar()
    await screen.findByText(/Comparando/)
    const comparar = screen.getByRole('radiogroup', { name: 'Comparar con' })
    expect(within(comparar).getAllByRole('radio').map((r) => r.textContent)).toEqual(['Mes anterior', 'Mismo mes del año pasado', 'Otro mes'])
    expect(within(comparar).getByRole('radio', { name: 'Mes anterior' }).getAttribute('aria-checked')).toBe('true')
    await u.click(within(comparar).getByRole('radio', { name: 'Mismo mes del año pasado' }))
    const dias = screen.getByRole('radiogroup', { name: 'Días que se comparan' })
    expect(within(dias).getByRole('radio', { name: 'Hasta el día 10' }).getAttribute('aria-checked')).toBe('true')
    await u.click(within(dias).getByRole('radio', { name: 'Mes completo' }))
    expect(ruta()).toContain('comparar=anio_anterior')
    expect(ruta()).toContain('alcance=mes_completo')
    expect(ultimoPedido()).toEqual({ periodo: undefined, comparar: 'anio_anterior', alcance: 'mes_completo' })
    await u.click(within(screen.getByRole('radiogroup', { name: 'Días que se comparan' })).getByRole('radio', { name: 'Hasta el día 10' }))
    expect(ruta()).not.toContain('alcance=')
  })

  it('en un mes cerrado no se ofrecen los días: se dice que se comparan los meses completos', async () => {
    montar('/contable/comparativo?periodo=2026-10')
    await screen.findByText(/Comparando/)
    expect(screen.queryByRole('radiogroup', { name: 'Días que se comparan' })).toBeNull()
    expect(screen.getByText('Mes cerrado: se comparan los meses completos.')).toBeTruthy()
  })

  it('«Otro mes» conserva el mes que ya se comparaba (las cifras no saltan) y su lista no ofrece el mes principal', async () => {
    const u = montar()
    await screen.findByText(/Comparando/)
    await u.click(screen.getByRole('radio', { name: 'Otro mes' }))
    expect(ruta()).toContain('comparar=mes')
    expect(ruta()).toContain('mes_b=2026-11')
    expect(ultimoPedido()).toEqual({ periodo: undefined, comparar: '2026-11', alcance: undefined })
    const listaB = screen.getByLabelText('Mes de comparación') as HTMLSelectElement
    expect(listaB.value).toBe('2026-11')
    expect([...listaB.options].map((o) => o.value)).not.toContain('2026-12')
    await u.selectOptions(listaB, '2026-09')
    expect(ultimoPedido()).toEqual({ periodo: undefined, comparar: '2026-09', alcance: undefined })
  })

  it('con «Otro mes», mover el mes principal al mismo de la comparación corre la comparación un mes atrás', async () => {
    const u = montar('/contable/comparativo?periodo=2026-10&comparar=mes&mes_b=2026-09')
    await screen.findByText(/Comparando/)
    expect(ultimoPedido()).toEqual({ periodo: '2026-10', comparar: '2026-09', alcance: undefined })
    await u.click(screen.getByRole('button', { name: 'Ver el mes anterior: Septiembre 2026' }))
    expect(ultimoPedido()).toEqual({ periodo: '2026-09', comparar: '2026-08', alcance: undefined })
  })

  it('mientras llegan las cifras de otro mes, las anteriores se atenúan y se avisa «Actualizando las cifras…»', async () => {
    const u = montar()
    await screen.findByText(/Comparando/)
    let responder: (r: { data: Comparativo }) => void = () => {}
    get.mockImplementation(() => new Promise((s) => { responder = s }))
    await u.click(screen.getByRole('button', { name: /Ver el mes anterior/ }))
    expect(await screen.findByText('Actualizando las cifras…')).toBeTruthy()
    expect(document.querySelector('.comp-resultados')!.getAttribute('data-actualizando')).toBe('true')
    expect(document.querySelector('.comp-resultados')!.getAttribute('aria-busy')).toBe('true')
    expect(css('.comp-resultados[data-actualizando]')).toMatch(/opacity/)
    responder({ data: respuesta() })
    await screen.findByText(/Comparando/)
    await vi.waitFor(() => expect(screen.queryByText('Actualizando las cifras…')).toBeNull())
    expect(document.querySelector('.comp-resultados')!.hasAttribute('data-actualizando')).toBe(false)
  })

  it('mientras carga por primera vez el mes ya se ve en la lista y hay cajas con la forma de la pantalla', async () => {
    get.mockImplementation(() => new Promise(() => {}))
    montar('/contable/comparativo?periodo=2026-08')
    expect((screen.getByLabelText('Mes') as HTMLSelectElement).value).toBe('2026-08')
    expect(screen.getByText('Cargando el comparativo…')).toBeTruthy()
    expect(document.querySelectorAll('.comp-esqueleto .comp-resumen .comp-esqueleto-caja')).toHaveLength(5)
  })

  it('un error de validación del servidor se muestra con su texto (no uno genérico)', async () => {
    get.mockRejectedValue(Object.assign(new (await import('axios')).AxiosError('422'), { response: { status: 422, data: { message: 'x', errors: { comparar: ['Elija un mes distinto del período.'] } } }, request: {} }))
    montar()
    const aviso = await screen.findByRole('alert')
    expect(aviso.textContent).toContain('Elija un mes distinto del período.')
    expect(within(aviso).getByRole('button', { name: 'Reintentar' })).toBeTruthy()
  })

  it('sin datos en ningún período lo dice con los meses y ofrece volver al mes actual', async () => {
    const sin = { a: { mes: '2026-03', desde: '2026-03-01', hasta: '2026-03-31', dias: 31, con_datos: false }, b: { mes: '2026-02', desde: '2026-02-01', hasta: '2026-02-28', dias: 28, con_datos: false } }
    get.mockResolvedValue({ data: respuesta({ periodos: { ...respuesta().periodos, ...sin } }) })
    const u = montar('/contable/comparativo?periodo=2026-03')
    expect(await screen.findByText('Sin datos para este período.')).toBeTruthy()
    expect(screen.getByText(/No hay registros en Marzo 2026 ni en Febrero 2026/)).toBeTruthy()
    expect(screen.queryByRole('heading', { level: 3, name: 'Compras' })).toBeNull()
    await u.click(within(document.querySelector<HTMLElement>('.comp-vacio')!).getByRole('button', { name: 'Volver a este mes' }))
    expect(ruta()).not.toContain('periodo=')
  })

  it('«¿Cómo leer este comparativo?» es una ayuda plegable que explica las marcas y la variación neutra', async () => {
    montar()
    await screen.findByText(/Comparando/)
    const ayuda = screen.getByText('¿Cómo leer este comparativo?').closest('details')!
    expect(ayuda.open).toBe(false)
    expect(ayuda.textContent).toMatch(/Cuadro lleno:.*el mes principal/)
    expect(ayuda.textContent).toMatch(/No dicen si el cambio es bueno o malo/)
    expect(ayuda.textContent).toMatch(/Sin datos:.*anterior al primer registro/)
  })

  it('los textos visibles no muestran códigos internos ni palabras en inglés', async () => {
    montar()
    await screen.findByText(/Comparando/)
    const texto = document.body.textContent ?? ''
    expect(texto).not.toMatch(/\b(RF|S)-\d+/)
    expect(texto).not.toMatch(/\b(loading|error|report|table|chart)\b/i)
  })
})

// S-147 y S-175: identidad fija de cada mes (no solo color) y de cada bloque, y jerarquía de lectura.
describe('S-175: diseño del Comparativo', () => {
  it('arriba hay una leyenda de texto con los dos meses y sus días: el principal (cuadro lleno) y el de comparación (a rayas)', async () => {
    montar()
    const leyenda = await screen.findByRole('list', { name: 'Meses que se comparan' })
    const [a, b] = within(leyenda).getAllByRole('listitem')
    expect(a.textContent).toBe('Diciembre 2026Período principal · del 1 al 2')
    expect(b.textContent).toBe('frente aNoviembre 2026Se compara con · del 1 al 2')
    expect(b.querySelector('.comp-periodo-frente')!.getAttribute('aria-hidden')).toBe('true')
    expect(a.querySelector('.comp-muestra-a[aria-hidden="true"]')).toBeTruthy()
    expect(b.querySelector('.comp-muestra-b[aria-hidden="true"]')).toBeTruthy()
    expect(leyenda.closest('section')).toBeNull() // es de toda la pantalla, no de un bloque
    // La marca de B no es solo otro color: es una trama a rayas; la de A es un relleno liso.
    expect(css('.comp-muestra-b')).toMatch(/repeating-linear-gradient/)
    expect(css('.comp-muestra-a')).toMatch(/background:\s*var\(--grafico-a\)/)
    expect(css('.comparativo .grafico-muestra.comp-b.rayas')).toMatch(/repeating-linear-gradient/)
  })

  it('los bloques van en dos grupos, «Ventas y cobros» y «Compras y pagos», en ese orden', async () => {
    montar()
    await screen.findByText(/Comparando/)
    const grupos = [...document.querySelectorAll('.comp-grupo')]
    expect(grupos.map((g) => g.querySelector('h2')!.textContent)).toEqual(['Ventas y cobros', 'Compras y pagos'])
    expect(grupos.map((g) => [...g.querySelectorAll('section.comp-bloque')].map((s) => s.getAttribute('data-area')))).toEqual([['ventas', 'devoluciones', 'cartera'], ['compras', 'proveedores']])
  })

  it('el resumen sigue el mismo orden, con el icono y el acento del área, y cada tarjeta lleva a su bloque', async () => {
    const u = montar()
    await screen.findByText(/Comparando/)
    const tarjetas = [...document.querySelectorAll('.comp-resumen .comp-cifra')]
    expect(tarjetas.map((t) => t.getAttribute('data-area'))).toEqual(['ventas', 'devoluciones', 'cartera', 'compras', 'proveedores'])
    expect(tarjetas.map((t) => t.querySelector('.comp-area-icono svg')?.getAttribute('data-icono'))).toEqual(['venta', 'devolucion', 'billetera', 'ingreso', 'edificio'])
    expect(tarjetas.every((t) => t.className.includes('comp-cifra-resumen'))).toBe(true)
    const enlace = screen.getByRole('link', { name: 'Recaudo de cartera: ir al detalle' })
    expect(enlace.getAttribute('href')).toBe('#comp-bloque-cartera')
    await u.click(enlace)
    expect(document.activeElement).toBe(bloque('Cartera'))
    expect(bloque('Cartera').getAttribute('tabindex')).toBe('-1')
  })

  it('la misma marca de cada mes acompaña las cifras, las filas del detalle, su encabezado y las columnas de la tabla', async () => {
    montar()
    await screen.findByText(/Comparando/)
    const compras = bloque('Compras')
    for (const cifra of document.querySelectorAll('.comp-cifra')) {
      expect(cifra.querySelector('.comp-cifra-a .comp-muestra-a')).toBeTruthy()
      expect(cifra.querySelector('.comp-cifra-b .comp-muestra-b')).toBeTruthy()
    }
    const detalle = compras.querySelector<HTMLElement>('.comp-detalle')!
    const cabeza = detalle.querySelector('.comp-detalle-cabeza')!
    expect(cabeza.getAttribute('aria-hidden')).toBe('true') // solo visual: cada valor ya dice su mes
    expect(cabeza.textContent).toBe('dic 2026nov 2026Cambio')
    const fila = within(detalle).getByText('Documentos').closest('li')!
    expect(fila.querySelector('.comp-fila-a .comp-muestra-a')).toBeTruthy()
    expect(fila.querySelector('.comp-fila-b .comp-muestra-b')).toBeTruthy()
    // Para lectores de pantalla cada valor del detalle dice de qué mes es.
    expect(fila.querySelector('.comp-fila-a')!.textContent).toBe('dic 2026: 3')
    expect(fila.querySelector('.comp-fila-b')!.textContent).toBe('nov 2026: 2')
    const columnas = [...compras.querySelectorAll('.comp-tabla thead th')]
    expect(columnas.map((th) => th.textContent)).toEqual(['Concepto', 'dic 2026', 'nov 2026'])
    expect(columnas[1].querySelector('.comp-muestra-a')).toBeTruthy()
    expect(columnas[2].querySelector('.comp-muestra-b')).toBeTruthy()
  })

  it('cada bloque tiene su cabecera con icono propio, nombre accesible, qué mide, y su acento de área', async () => {
    montar()
    await screen.findByText(/Comparando/)
    const esperados: [string, string, string][] = [
      ['Ventas', 'ventas', 'venta'], ['Devoluciones', 'devoluciones', 'devolucion'], ['Cartera', 'cartera', 'billetera'],
      ['Compras', 'compras', 'ingreso'], ['Proveedores', 'proveedores', 'edificio'],
    ]
    for (const [nombre, area, icono] of esperados) {
      const region = bloque(nombre)
      expect(region.getAttribute('data-area')).toBe(area)
      expect(region.id).toBe(`comp-bloque-${area}`)
      const titulo = within(region).getByRole('heading', { level: 3, name: nombre })
      expect(region.getAttribute('aria-labelledby')).toBe(titulo.id)
      const marca = titulo.querySelector('.comp-area-icono')!
      expect(marca.getAttribute('aria-hidden')).toBe('true')
      expect(marca.querySelector(`svg[data-icono="${icono}"]`)).toBeTruthy()
      expect(region.querySelector('.comp-bloque-descripcion')!.textContent!.length).toBeGreaterThan(20)
      expect(css(`.comparativo [data-area='${area}']`)).toMatch(/--comp-area:\s*var\(--comp-/)
    }
    expect(css('.comparativo .comp-bloque[data-area]')).toMatch(/border-top:\s*3px solid var\(--comp-area\)/)
  })

  it('cada bloque tiene una sola cifra principal, con las barras de los dos meses, y las secundarias en «Detalle»', async () => {
    montar()
    await screen.findByText(/Comparando/)
    const principales: Record<string, string> = { Ventas: 'Total vendido (con IVA)', Devoluciones: 'Valor devuelto', Cartera: 'Recaudo (abonos)', Compras: 'Total comprado', Proveedores: 'Pagado' }
    for (const [nombre, titulo] of Object.entries(principales)) {
      const region = bloque(nombre)
      const destacadas = region.querySelectorAll('.comp-cifra-principal')
      expect(destacadas).toHaveLength(1)
      expect(destacadas[0].querySelector('.comp-cifra-titulo')!.textContent).toBe(titulo)
      expect(destacadas[0].querySelectorAll('.comp-par-pista[aria-hidden="true"]')).toHaveLength(2)
      expect(within(region).getByRole('heading', { level: 4, name: 'Detalle' })).toBeTruthy()
    }
    // Las barras usan la misma escala: el mayor llena la pista; Compras 12.000 contra 10.000.
    const barras = [...bloque('Compras').querySelectorAll<HTMLElement>('.comp-cifra-principal .comp-par-barra')]
    expect(barras.map((b) => b.style.width)).toEqual(['100%', `${(10000 / 12000) * 100}%`])
    // Con los dos en cero no hay barras (solo las pistas vacías).
    expect(bloque('Cartera').querySelectorAll('.comp-cifra-principal .comp-par-barra')).toHaveLength(0)
  })

  it('la variación sigue neutra (sin colores de bueno o malo) y en las cifras grandes dice contra qué mes compara', async () => {
    montar()
    await screen.findByText(/Comparando/)
    for (const sel of ['.variacion', '.variacion-dif', '.comp-cambio', '.comp-cambio-ref', '.comp-par-a', '.comp-par-b']) {
      expect(css(sel)).not.toBe('') // la regla existe
      expect(css(sel)).not.toMatch(/var\(--(exito|ok|peligro|error|alerta|aviso|fill-gasto|vencida|grafico-alerta)\b/)
    }
    const compras = document.querySelector('.comp-resumen [data-area="compras"]')!
    expect(compras.querySelector('.comp-cambio-ref')!.textContent).toBe('frente a nov 2026')
    // Sin variación que leer («—»), no se agrega la referencia.
    const cartera = document.querySelector('.comp-resumen [data-area="cartera"]')!
    expect(cartera.querySelector('.variacion')!.textContent).toBe('—')
    expect(cartera.querySelector('.comp-cambio-ref')).toBeNull()
  })

  it('en los cinco bloques el pie es el último hijo y reúne «Ver datos en tabla» y «Ver informe de …»; la tabla se abre justo encima', async () => {
    montar()
    await screen.findByText(/Comparando/)
    const bloques = document.querySelectorAll('section.comp-bloque')
    expect(bloques).toHaveLength(5)
    bloques.forEach((b) => {
      const pie = b.lastElementChild!
      expect(pie.className).toBe('comp-bloque-pie')
      expect(within(pie as HTMLElement).getByRole('button', { name: /la tabla de datos de/ })).toBeTruthy()
      expect(within(pie as HTMLElement).getByRole('link', { name: /^Ver informe de / })).toBeTruthy()
      expect(pie.previousElementSibling!.className).toBe('comp-tabla')
    })
  })

  it('los controles y las acciones tienen alto táctil, y no hay nombres de fuente en la hoja', () => {
    expect(css('.comparativo .comp-paso-boton')).toMatch(/width:\s*var\(--comp-alto-control\)/)
    expect(hoja).toMatch(/--comp-alto-control:\s*48px/)
    expect(css('.comparativo .comp-bloque-pie .boton-fila')).toMatch(/min-height:\s*44px/)
    expect(css('.comp-como-leer summary')).toMatch(/min-height:\s*44px/)
    expect(hoja).not.toMatch(/font-family/)
    // Movimiento: todo lo que gira, brilla o se desvanece respeta «reducir movimiento».
    expect(hoja).toMatch(/prefers-reduced-motion: reduce\)\s*\{[^}]*\.comp-girando, \.comp-esqueleto-caja \{ animation: none; \}/)
  })
})

// S-149 (RF-29): bloque «Devoluciones» del Comparativo.
describe('S-149: bloque Devoluciones', () => {
  it('muestra valor, número, unidades y tasa de A contra B con sus barras, y «Ver informe» abre el informe con el período', async () => {
    const u = montar()
    const devoluciones = (await screen.findByRole('heading', { level: 3, name: 'Devoluciones' })).closest('section')!
    expect(devoluciones.textContent).toMatch(/100\.000/)
    expect(devoluciones.textContent).toMatch(/10,0 %/)
    expect(devoluciones.textContent).toMatch(/5,0 %/)
    expect(devoluciones.textContent).toMatch(/\+5,0 puntos/)
    expect(within(devoluciones).getByText('Devoluciones', { selector: '.comp-fila-nombre' })).toBeTruthy()
    expect(devoluciones.querySelectorAll('.comp-par-barra')).toHaveLength(2) // barras A/B
    await u.click(within(devoluciones).getByRole('link', { name: 'Ver informe de devoluciones' }))
    expect(ruta()).toBe('/contable/informes?informe=devoluciones&desde=2026-12-01&hasta=2026-12-02')
  })

  it('la tabla de datos plegable trae las cuatro filas y la ayuda de Ventas dice que son netas', async () => {
    const u = montar()
    const devoluciones = (await screen.findByRole('heading', { level: 3, name: 'Devoluciones' })).closest('section')!
    await u.click(within(devoluciones).getByRole('button', { name: /la tabla de datos de Devoluciones/ }))
    const tabla = within(devoluciones).getByRole('region', { name: 'Datos de Devoluciones' })
    for (const fila of ['Valor devuelto (con IVA)', 'Unidades devueltas', 'Devoluciones', 'Tasa de devolución']) expect(tabla.textContent).toContain(fila)
    expect(bloque('Ventas').textContent).toMatch(/Ventas netas: ya restan las devoluciones/)
  })
})
