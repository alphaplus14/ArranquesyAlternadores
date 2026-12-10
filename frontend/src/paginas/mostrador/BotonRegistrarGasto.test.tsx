import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// RF-25: «Registrar gasto» en rojo ladrillo con variables propias (--fill-gasto*), en ambos temas.
const css = readFileSync('src/index.css', 'utf8')
const bloque = (sel: string) => [...css.matchAll(/(^|\n)([^{}\n]+) \{([^}]*)}/g)].filter((m) => m[2] === sel).map((m) => m[3]).join(' ')
const fuente = (p: string) => readFileSync(p, 'utf8')

const luminancia = (h: string) => {
  const c = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]
}
const contraste = (a: string, b: string) => (Math.max(luminancia(a), luminancia(b)) + 0.05) / (Math.min(luminancia(a), luminancia(b)) + 0.05)
const corte = css.indexOf("html[data-tema='oscuro'] {")
const variable = (tema: string, nombre: string) => new RegExp(nombre + ': *(#[0-9A-Fa-f]{6})').exec(tema === ':root' ? css.slice(0, corte) : css.slice(corte))?.[1] as string

describe('RF-25: botón «Registrar gasto» en rojo ladrillo', () => {
  it('la barra y el pie de la modal usan .boton-gasto; «+ Registrar ingreso» conserva .primario', () => {
    const barra = fuente('src/paginas/mostrador/CierreDia.tsx')
    expect(barra).toMatch(/className="boton-gasto caja-accion" title="Registrar gasto"/)
    expect(barra).toMatch(/className="primario caja-accion" title="Registrar ingreso"/)
    expect(fuente('src/paginas/mostrador/cierre/DialogoMovimiento.tsx')).toMatch(/className="boton-gasto"/)
  })

  it('.boton-gasto solo usa variables --fill-gasto* / --on-gasto (sin colores fijos) en reposo, hover y pulsado', () => {
    for (const sel of ['.boton-gasto', '.boton-gasto:hover:not(:disabled)', '.boton-gasto:active:not(:disabled)']) {
      expect(bloque(sel), sel).toMatch(/var\(--fill-gasto/)
      expect(bloque(sel), sel).not.toMatch(/#[0-9A-Fa-f]{3,8}\b|rgb\(/)
    }
    expect(bloque('.boton-gasto')).toMatch(/background:\s*var\(--fill-gasto\)/)
    expect(bloque('.boton-gasto')).toMatch(/border-color:\s*var\(--fill-gasto\)/)
    expect(bloque('.boton-gasto')).toMatch(/color:\s*var\(--on-gasto\)/)
  })

  it('valores por tema y contraste del texto blanco ≥ 4,5:1', () => {
    const claro = ':root', oscuro = "html[data-tema='oscuro']"
    expect(variable(claro, '--fill-gasto')).toBe('#B42318')
    expect(variable(claro, '--fill-gasto-hover')).toBe('#912018')
    expect(variable(oscuro, '--fill-gasto')).toBe('#D92D20')
    expect(variable(oscuro, '--fill-gasto-hover')).toBe('#B42318')
    for (const t of [claro, oscuro]) {
      expect(variable(t, '--on-gasto')).toBe('#FFFFFF')
      expect(contraste(variable(t, '--fill-gasto'), '#FFFFFF')).toBeGreaterThanOrEqual(4.5)
      expect(contraste(variable(t, '--fill-gasto-hover'), '#FFFFFF')).toBeGreaterThanOrEqual(4.5)
    }
  })

  it('no se aplica a los montos de gasto ni a .peligro: --peligro* no cambia', () => {
    expect(bloque('.caja-gasto')).not.toMatch(/fill-gasto/)
    expect(bloque('.peligro')).toMatch(/var\(--peligro-relleno\)/)
    expect(variable(':root', '--peligro-relleno')).toBe('#D80808')
  })
})
