import { readFileSync } from 'node:fs'
import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { MovimientoCaja, ResumenCaja } from '../../api/tipos'
import { BarraAccionesCaja } from './CierreDia'
import { ListaMovimientos } from './cierre/ListaMovimientos'

// RF-26: barra de acciones que pasa a la línea siguiente y tabla de movimientos sin scroll horizontal. jsdom no calcula el diseño:
// se comprueban las reglas de src/index.css (todas las declaraciones de cada selector).
const css = readFileSync('src/index.css', 'utf8')
const regla = (sel: string) => css.split(/\r?\n/).filter((l) => l.startsWith(sel + ' {')).join(' ')

describe('RF-26: barra de acciones y tabla de movimientos sin cortes', () => {
  it('la barra de acciones hace wrap, va a la derecha y no tiene scroll ni recorte', () => {
    const r = regla('.caja-acciones')
    expect(r).toMatch(/flex-wrap:\s*wrap/)
    expect(r).not.toMatch(/overflow/)
    // RF-26: cinco botones del mismo alto que llenan el ancho (flex 1 1 auto) y nunca más angostos que su texto (sin ellipsis).
    const b = regla('.caja-acciones > button')
    expect(b).toMatch(/flex:\s*1 1 auto/)
    expect(b).toMatch(/min-width:\s*max-content/)
    expect(b).toMatch(/height:\s*44px/)
    expect(regla('.caja-acciones')).toMatch(/width:\s*100%/)
    expect(regla('.caja-acciones .caja-accion-texto')).not.toMatch(/ellipsis|overflow:\s*hidden/)
    expect(regla('.caja-acciones .caja-accion-texto')).toMatch(/white-space:\s*nowrap/)
    // La barra vieja (dentro de la tarjeta, con scroll horizontal) ya no existe.
    expect(css).not.toMatch(/\.caja-panel-movimientos \.recaudo-acciones/)
  })

  it('la tabla tiene columnas fijas y el panel no desplaza en horizontal; los textos largos llevan puntos suspensivos', () => {
    expect(regla('.caja-tabla-movimientos')).toMatch(/table-layout:\s*fixed/)
    expect(regla('.caja-tabla-movimientos')).toMatch(/width:\s*100%/)
    expect(regla('.caja-panel-cuerpo')).toMatch(/overflow-x:\s*hidden/)
    expect(regla('.caja-tabla-movimientos td')).toMatch(/text-overflow:\s*ellipsis/)
    // Anchos definidos: Tipo 16 %, Cuenta 15 %, Valor 14 % y Acciones 56 px; Concepto (2) se queda con el resto.
    const ancho = (n: number) => /width:\s*([\d.]+(?:%|px))/.exec(regla(`.caja-tabla-movimientos th:nth-child(${n})`))?.[1]
    expect([1, 2, 3, 4, 5].map(ancho)).toEqual(['16%', undefined, '15%', '14%', '56px'])
    expect(regla('.caja-tabla-movimientos tbody td')).toMatch(/height:\s*64px/)
    // El encabezado fijo se compensa para que ninguna fila (tampoco la primera) quede tapada, y hay aire antes del pie.
    expect(regla('.caja-tabla-scroll')).toMatch(/scroll-padding-top:\s*var\(--alto-encabezado-mov\)/)
    expect(regla('.caja-tabla-scroll tbody tr')).toMatch(/scroll-margin-top:\s*var\(--alto-encabezado-mov\)/)
    expect(regla('.caja-tabla-scroll')).toMatch(/padding-bottom:\s*12px/)
  })
})

describe('RF-26: reparto de ancho de la Caja y filtros sin cortes', () => {
  it('grid de dos columnas minmax(0, 1fr) + 400 px (440 px desde 1700 px), una columna bajo 1100 px', () => {
    expect(css).toMatch(/@media \(min-width: 1100px\) \{\s*\.caja-zona \{ grid-template-columns: minmax\(0, 1fr\) 400px;/)
    expect(css).toMatch(/@media \(min-width: 1700px\) \{\s*\.caja-zona \{ grid-template-columns: minmax\(0, 1fr\) 440px;/)
    expect(css).toMatch(/@media \(max-width: 1099px\) \{\s*\.caja-zona \{ grid-template-columns: minmax\(0, 1fr\);/)
    expect(css).not.toMatch(/grid-template-columns: minmax\(0, 1fr\) (4[5-9]\d|[5-9]\d\d)px/)
  })

  it('cada segmento del filtro es flex 1 con min-width 0, conteo arriba y monto pequeño debajo, sin scroll', () => {
    const seg = regla('.caja-filtro .segmentado > [role="radio"]')
    expect(seg).toMatch(/flex:\s*1 1 0/)
    expect(seg).toMatch(/min-width:\s*0/)
    expect(regla('.caja-filtro .segmentado')).toMatch(/overflow:\s*hidden/)
    expect(regla('.caja-filtro .segmento-texto')).toMatch(/flex-direction:\s*column/)
    expect(regla('.caja-filtro .caja-filtro-monto')).toMatch(/font-size:\s*0\.75rem/)
  })
})

describe('RF-26 / RF-25: sin scroll de ventana; scroll solo dentro de las tarjetas', () => {
  const bloque = css.slice(css.indexOf('@media (min-width: 1100px) and (min-height: 601px) {\n  /* El marco mide la ventana'))

  it('la página mide el alto libre y no se desplaza; la fila del grid ocupa el resto con min-height 0', () => {
    expect(bloque).toMatch(/\.marco:has\(\.caja-vista-pantalla\) \{[^}]*height: 100dvh;[^}]*overflow: hidden;/)
    expect(bloque).toMatch(/\.marco \.caja > \[role="tabpanel"\] > \.caja-vista-pantalla \{ flex: 1 1 0; min-height: 0; \}/) // sin restar números fijos (franja incluida)
    expect(bloque).toContain('.caja-vista-pantalla { min-height: 0; overflow: hidden; }')
    expect(bloque).toMatch(/\.caja-zona \{ flex: 1 1 auto; min-height: 0; grid-template-rows: minmax\(0, 1fr\)/)
    expect(bloque).toMatch(/\.caja-medidas \{ flex: none; \}/)   // tarjetas superiores fijas
    expect(bloque).toMatch(/\.caja-acciones \{ flex: none; \}/)   // barra de acciones fija
    expect(bloque).toMatch(/\.caja-panel-movimientos \{ flex: 1 1 auto; min-height: 0; overflow: hidden; \}/)
    expect(bloque).toMatch(/\.caja-panel-cierre \{ position: static; min-height: 0; overflow: hidden; \}/)
    // Respaldo: ventana baja (≤ 600 px) o angosta (< 1100 px): las reglas de alto fijo no aplican y la página hace scroll normal.
    expect(css).toMatch(/@media \(min-width: 1100px\) and \(min-height: 601px\)/)
  })

  it('las zonas centrales tienen overflow-y auto (tabla de movimientos y «Cómo se calcula»); los pies no', () => {
    expect(regla('.caja-tabla-scroll')).toMatch(/overflow-y:\s*auto/)
    expect(regla('.caja-tabla-scroll')).toMatch(/overflow-x:\s*hidden/)
    expect(regla('.caja-tabla-scroll thead th')).toMatch(/position:\s*sticky/)
    expect(bloque).toMatch(/\.cuadre-zona-scroll \{ flex: 1 1 auto; min-height: 0; overflow-y: auto;/)
    expect(regla('.caja-totales-caja')).toMatch(/flex:\s*none/)
    expect(regla('.caja-totales-caja')).not.toMatch(/overflow-y:\s*auto/)
    expect(regla('.caja-cierre-pie')).toMatch(/flex:\s*none/)
  })

  it('con 40 movimientos los totales y los filtros quedan fuera de la zona con scroll', () => {
    const movs = Array.from({ length: 40 }, (_, i) => ({
      id: i + 1, grupo: 'vario', grupo_nombre: 'Gastos varios', categoria: { id: 1, nombre: 'EMPRESA' }, concepto: `Concepto ${i + 1}`, referencia: null, valor: '1000.00',
      cuenta: { id: 1, nombre: 'Efectivo', tipo: 'efectivo' }, usuario: { id: 1, name: 'U' }, created_at: '2026-12-10T15:00:00Z', anulacion: null,
    })) as unknown as MovimientoCaja[]
    const totales = { gastos: { cantidad: 40, total: '40000.00' }, ingresos: { cantidad: 0, total: '0' }, recaudos: { cantidad: 0, total: '0' }, empleados: { prestamos: { cantidad: 0, total: '0' }, abonos_caja: { cantidad: 0, total: '0' }, abonos_nomina: { cantidad: 0, total: '0' } } } as unknown as ResumenCaja['totales_movimientos']
    render(<ListaMovimientos movimientos={movs} recaudos={[]} abonos={[]} movimientosEmpleado={[]} totales={totales} onAnular={() => {}} />)
    const zona = document.querySelector('.caja-tabla-scroll') as HTMLElement
    expect(within(zona).getAllByRole('row')).toHaveLength(41) // encabezado + 40 filas
    const totalesTabla = screen.getByLabelText('Totales de movimientos')
    expect(zona.contains(totalesTabla)).toBe(false)
    expect(within(totalesTabla).getByText('Total gastos')).toBeTruthy()
    expect(zona.contains(screen.getByRole('radiogroup', { name: 'Mostrar' }))).toBe(false)
    expect(zona.scrollWidth).toBeLessThanOrEqual(zona.clientWidth) // sin scroll horizontal
  })

  it('los cinco botones de acciones son hermanos en un mismo contenedor, con el mismo estilo de ancho', () => {
    render(<BarraAccionesCaja onEmpleados={() => {}} onRecaudo={() => {}} onHenry={() => {}} onIngreso={() => {}} onAgregar={() => {}} />)
    const barra = screen.getByRole('group', { name: 'Acciones de la caja' })
    const botones = within(barra).getAllByRole('button')
    expect(botones).toHaveLength(5)
    expect(new Set(botones.map((x) => x.className.includes('primario')))).toEqual(new Set([true, false]))
    expect(botones.filter((x) => x.className.includes('primario') || x.className.includes('boton-gasto')).map((x) => x.textContent)).toEqual(['+ Registrar ingreso', '+ Registrar gasto'])
    expect(new Set(botones.map((x) => x.offsetWidth)).size).toBe(1) // jsdom: todos 0; en el navegador flex 1 1 0 los iguala
    expect(botones.reduce((a, x) => a + x.offsetWidth, 0)).toBeLessThanOrEqual(barra.clientWidth + botones.length * 0)
    expect(botones.every((x) => x.querySelector('.caja-accion-texto') && x.getAttribute('title'))).toBe(true)
  })

  it('tarjetas: tres partes iguales en la columna izquierda, con ellipsis, icono oculto bajo 1280 px; botones sin truncar', () => {
    expect(regla('.caja-columna-izquierda > .caja-medidas')).toMatch(/repeat\(3, minmax\(0, 1fr\)\)/)
    expect(regla('.caja-columna-izquierda .caja-medidas .medida-pie,')).toBeDefined()
    expect(css).toMatch(/@media \(max-width: 1279px\) \{\s*\.caja-columna-izquierda \.caja-medidas \.medida-icono \{ display: none; \}/)
    expect(css).toMatch(/\.caja-columna-izquierda \.caja-medidas \.medida-pie \{ display: block; max-width: 100%; overflow: hidden; text-overflow: ellipsis/)
    // «Cuadre y cierre» no cambia de ancho (400 px / 440 px).
    expect(css).toMatch(/\.caja-zona \{ grid-template-columns: minmax\(0, 1fr\) 400px;/)
  })

  it('ningún botón de la barra está truncado (scrollWidth <= clientWidth)', () => {
    render(<BarraAccionesCaja onEmpleados={() => {}} onRecaudo={() => {}} onHenry={() => {}} onIngreso={() => {}} onAgregar={() => {}} />)
    for (const b of within(screen.getByRole('group', { name: 'Acciones de la caja' })).getAllByRole('button')) expect(b.scrollWidth).toBeLessThanOrEqual(b.clientWidth)
  })
})
