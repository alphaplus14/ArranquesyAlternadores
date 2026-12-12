import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

// S-159: el CSS de los textos legales usa solo variables de S-151, definidas para claro y oscuro, con pares AA.
// vitest no procesa CSS: se leen index.css (variables y pie) y legal.css (la página), como en TemaOscuroMenuLogo.test.tsx.
const css = ['src/index.css', 'src/paginas/legal/legal.css'].map((f) => readFileSync(resolve(process.cwd(), f), 'utf8')).join('\n').replace(/\/\*[\s\S]*?\*\//g, '')
const reglas = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ selector: m[1].trim(), cuerpo: m[2] }))
const legales = reglas.filter((r) => /\.(legal|pie-legal)\b/.test(r.selector))

function variables(selector: string): Record<string, string> {
  const cuerpo = reglas.find((r) => r.selector === selector)?.cuerpo ?? ''
  return Object.fromEntries([...cuerpo.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]))
}
const CLARO = variables(':root')
const OSCURO = variables("html[data-tema='oscuro']")

function luminancia(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
function contraste(a: string, b: string) {
  const [x, y] = [luminancia(a), luminancia(b)].sort((p, q) => q - p)
  return (x + 0.05) / (y + 0.05)
}

describe('S-159: estilos de los textos legales (tema claro / oscuro)', () => {
  it('existen las reglas del pie, el menú, el índice y la página', () => {
    const selectores = legales.map((r) => r.selector)
    expect(selectores).toEqual(expect.arrayContaining(['.pie-legal a', '.menu .pie-legal', '.legal', '.legal-cabeza', '.legal-texto blockquote', '.legal-indice', '.legal-pendiente']))
  })

  it('sin colores escritos a mano: solo var(--…) definidas en :root y en el tema oscuro', () => {
    for (const { selector, cuerpo } of legales) {
      expect(cuerpo, selector).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(|\b(white|black|yellow|red|blue|gray|grey)\b/i)
      for (const [, nombre] of cuerpo.matchAll(/var\((--[\w-]+)/g)) {
        expect(CLARO[nombre], `${nombre} en :root (${selector})`).toBeDefined()
        expect(OSCURO[nombre], `${nombre} en el tema oscuro (${selector})`).toBeDefined()
      }
    }
  })

  it('los pares de texto y fondo cumplen AA (4,5:1) en claro y en oscuro', () => {
    const pares: [texto: string, fondo: string][] = [
      ['--texto-suave', '--fondo-app'], // enlaces del pie (Login y páginas legales)
      ['--texto-suave', '--fondo-tarjeta'], // enlaces al final del menú lateral
      ['--texto', '--fondo-tarjeta'], // el texto legal
      ['--alerta', '--aviso-fondo'], // [PENDIENTE: …]
      ['--texto', '--fila-par'], // filas alternas de las tablas
      ['--texto-suave', '--fondo-tarjeta'], // enlaces del índice
      ['--texto', '--encabezado-tabla'], // encabezados de tabla
      ['--texto', '--suave-fondo'], // `código`
    ]
    for (const tema of [CLARO, OSCURO]) {
      for (const [texto, fondo] of pares) {
        expect(contraste(tema[texto], tema[fondo]), `${texto} sobre ${fondo}`).toBeGreaterThanOrEqual(4.5)
      }
    }
  })
})
