import { render } from '@testing-library/react'
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import BarraAntiguedad from './BarraAntiguedad'

// S-13 / S-79 / S-124: antigüedad compacta con los mismos cinco rangos y cifras del servidor.
const valores = { al_dia: '500000', d1_30: '100000', d31_60: '0', d61_90: '250000', mas_90: '0' }
const texto = (e: Element) => (e.textContent ?? '').replace(/\s+/g, ' ')

describe('S-124: antigüedad compacta', () => {
  it('muestra los cinco rangos con punto, nombre y el monto recibido', () => {
    render(<BarraAntiguedad valores={valores} />)
    const filas = [...document.querySelectorAll('.cartera-antiguedad-rangos li')]
    expect(filas.map((f) => texto(f))).toEqual([
      'Al día$ 500.000', '1-30 días$ 100.000', '31-60 días$ 0', '61-90 días (vencido)$ 250.000', '+90 días$ 0',
    ].map((t) => t.replace('$ ', '$ ')))
    expect(filas.every((f) => f.querySelector('.punto'))).toBe(true)
    expect(document.querySelectorAll('.cartera-antiguedad-barra .tramo')).toHaveLength(3)
  })

  it('solo los rangos de más de 30 días con valor van en advertencia (S-79)', () => {
    render(<BarraAntiguedad valores={valores} />)
    expect([...document.querySelectorAll('.antiguedad-alerta .rango-nombre')].map((e) => e.textContent)).toEqual(['61-90 días (vencido)'])
  })

  it('la barra mide 6 px y, sin `cajas`, los rangos van en una línea (lista de Cartera)', () => {
    const css = readFileSync('src/index.css', 'utf8')
    expect(css).toMatch(/\.cartera-antiguedad-barra \{[^}]*height: 6px/)
    expect(css).toMatch(/\.cartera-antiguedad-rangos \{[^}]*display: flex/)
    expect(css).not.toMatch(/^\.cartera-antiguedad-rangos li \{[^}]*border:/m)
  })

  it('con `cajas`: título a la vista y cinco columnas iguales', () => {
    render(<BarraAntiguedad valores={valores} cajas />)
    expect(document.querySelector('figcaption')?.className).toBe('cartera-antiguedad-titulo')
    expect(document.querySelector('figure')?.className).toContain('en-cajas')
    expect(readFileSync('src/index.css', 'utf8')).toMatch(/\.en-cajas \.cartera-antiguedad-rangos \{ display: grid; grid-template-columns: repeat\(5, minmax\(0, 1fr\)\)/)
  })
})
