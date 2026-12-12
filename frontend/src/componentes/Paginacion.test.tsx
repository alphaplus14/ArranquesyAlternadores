import { render, screen } from '@testing-library/react'
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { ConteoRegistros } from './Paginacion'

// S-124: recuento en el pie y detalle de alto fijo.
describe('S-124: pie de conteo y detalle de alto fijo', () => {
  it.each([[0, 'Sin registros'], [1, '1 registro'], [1500, '1.500 registros']])('%i → %s', (total, esperado) => {
    render(<ConteoRegistros total={total as number} />)
    expect(screen.getByText(esperado as string).closest('.paginacion')).not.toBeNull()
  })

  it('la ventana no hace scroll: la página toma el alto libre y solo la tabla se desplaza, con encabezado fijo', () => {
    const css = readFileSync('src/index.css', 'utf8')
    expect(css).toMatch(/\.marco:has\(\.contenido > \.pagina-tabla-fija\) \{[^}]*height: 100dvh/)
    expect(css).toMatch(/\.marco \.contenido > \.franja-caja \{ flex: none; \}/) // la franja resta su alto sin números fijos
    expect(css).toMatch(/\.pagina-tabla-fija \.flujo \{[^}]*min-height: 0/)
    expect(css).toMatch(/\.tabla-viva\.llena \{[^}]*overflow: auto/)
    expect(css).toMatch(/\.tabla-viva thead th \{[^}]*position: sticky; top: 0/)
    expect(css).toMatch(/position: sticky; top: 0; z-index: 1;\s*background: var\(--panel\)/) // fondo sólido del encabezado
  })
})
