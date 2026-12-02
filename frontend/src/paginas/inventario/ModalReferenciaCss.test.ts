import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

// S-128 / S-133: la modal «Nueva referencia» es una grilla de 2 columnas de ~760 px, con 92vh como máximo y cabecera y pie fijos; con una
// categoría que admite código universal el bloque del universal ocupa una sola fila para que quepa a 1920×1080 y a 1366×768.
const css = readFileSync(join(process.cwd(), 'src', 'index.css'), 'utf8').replace(/\r\n/g, '\n')
const dialogo = readFileSync(join(process.cwd(), 'src', 'componentes', 'Dialogo.tsx'), 'utf8')
const formulario = readFileSync(join(process.cwd(), 'src', 'paginas', 'inventario', 'FormularioReferencia.tsx'), 'utf8')

describe('modal «Nueva referencia»: tamaño y grilla', () => {
  it('usa una variante propia del marco compartido (no pisa el CSS global) con ancho de 760 px y 92vh de alto máximo', () => {
    expect(dialogo).toMatch(/referencia: 'modal-caja cuenta-modal ficha-modal referencia-modal'/)
    expect(formulario).toContain('variante="referencia"')
    expect(css).toMatch(/\.ficha-modal\.referencia-modal \{ max-width: 760px; max-height: 92vh;/)
  })

  it('cabecera y pie quedan fijos (sticky) aunque el contenido se desplace', () => {
    expect(css).toMatch(/\.ficha-modal \.modal-cabeza,\n\.ficha-modal \.modal-pie \{ position: sticky; z-index: 1; \}/)
    expect(css).toContain('.ficha-modal .modal-pie { bottom: 0; }')
  })

  it('la grilla tiene dos columnas y vuelve a una por debajo de 720 px', () => {
    expect(css).toMatch(/\.referencia-grilla \{ display: grid; grid-template-columns: 1fr 1fr;/)
    expect(css).toMatch(/@media \(max-width: 719px\) \{[\s\S]*?\.referencia-grilla \{ grid-template-columns: 1fr; \}/)
  })

  it('el código universal va en una sola fila: selector a la izquierda y, a su derecha, el enlace de crear y su ayuda', () => {
    expect(css).toMatch(/\.referencia-modal \.selector-universal \{ display: grid; grid-template-columns: minmax\(0, 1fr\) minmax\(0, 1fr\);/)
    expect(css).toMatch(/\.referencia-modal \.selector-universal > label \{ grid-column: 1; grid-row: 1 \/ span 2; \}/)
    expect(css).toMatch(/\.referencia-modal \.selector-universal > button\.enlace \{ grid-column: 2; grid-row: 1;/)
    // Solo dentro de la modal: el selector se usa también en otras pantallas y no cambia.
    expect(css).toContain('.selector-universal { display: flex; flex-direction: column; gap: 4px; min-width: 0; }')
  })
})
