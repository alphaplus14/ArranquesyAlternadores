import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// RF-26: barra de acciones que pasa a la línea siguiente y tabla de movimientos sin scroll horizontal. jsdom no calcula el diseño:
// se comprueban las reglas de src/index.css (todas las declaraciones de cada selector).
const css = readFileSync('src/index.css', 'utf8')
const regla = (sel: string) => css.split(/\r?\n/).filter((l) => l.startsWith(sel + ' {')).join(' ')

describe('RF-26: barra de acciones y tabla de movimientos sin cortes', () => {
  it('la barra de acciones hace wrap, va a la derecha y no tiene scroll ni recorte', () => {
    const r = regla('.caja-acciones')
    expect(r).toMatch(/flex-wrap:\s*wrap/)
    expect(r).toMatch(/justify-content:\s*flex-end/)
    expect(r).not.toMatch(/overflow/)
    expect(regla('.caja-acciones > button')).toMatch(/white-space:\s*nowrap/)
    // La barra vieja (dentro de la tarjeta, con scroll horizontal) ya no existe.
    expect(css).not.toMatch(/\.caja-panel-movimientos \.recaudo-acciones/)
  })

  it('la tabla tiene columnas fijas y el panel no desplaza en horizontal; los textos largos llevan puntos suspensivos', () => {
    expect(regla('.caja-tabla-movimientos')).toMatch(/table-layout:\s*fixed/)
    expect(regla('.caja-tabla-movimientos')).toMatch(/width:\s*100%/)
    expect(regla('.caja-panel-cuerpo')).toMatch(/overflow-x:\s*hidden/)
    expect(regla('.caja-tabla-movimientos td')).toMatch(/text-overflow:\s*ellipsis/)
    // Cinco columnas: Tipo, Concepto, Cuenta, Valor y Acción suman 100 %.
    const anchos = [1, 2, 3, 4, 5].map((n) => Number(/width:\s*(\d+)%/.exec(regla(`.caja-tabla-movimientos th:nth-child(${n})`))?.[1]))
    expect(anchos.reduce((a, b) => a + b, 0)).toBe(100)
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
