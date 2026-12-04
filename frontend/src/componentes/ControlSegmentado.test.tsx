import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { useState } from 'react'
import ControlSegmentado from './ControlSegmentado'

// fix(ui): el selector segmentado no cambia de tamaño al seleccionar un segmento.
const hoja = readFileSync(resolve(process.cwd(), 'src/index.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
const css = (sel: string) => [...hoja.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter((m) => m[1].split(',').some((x) => x.trim() === sel)).map((m) => m[2]).join(' ')

const OPCIONES = [
  { valor: 'a', texto: 'Salidas', icono: 'salida' as const },
  { valor: 'b', texto: 'Devoluciones de clientes', icono: 'devolucion' as const },
  { valor: 'c', texto: 'Historial' },
]
function Demo() {
  const [v, setV] = useState('a')
  return <ControlSegmentado id="t" etiqueta="Sección" ancho="completo" opciones={OPCIONES} valor={v} onCambio={setV} />
}
const firma = () => screen.getAllByRole('radio').map((b) => [b.className.replace(/\s*elegido/, ''), b.querySelectorAll('.segmento-marca').length, b.querySelectorAll('.segmento-texto').length].join('|'))

describe('ControlSegmentado: tamaño estable', () => {
  it('todos los segmentos reservan la ranura del indicador y la marca no suma elementos', async () => {
    const u = userEvent.setup()
    render(<Demo />)
    const antes = firma()
    expect(antes.every((f) => f.endsWith('|1|1'))).toBe(true)
    await u.click(screen.getByRole('radio', { name: /Devoluciones de clientes/ }))
    expect(firma()).toEqual(antes)
    expect(screen.getByRole('radio', { name: /Devoluciones de clientes/ }).getAttribute('aria-checked')).toBe('true')
    expect(screen.getByRole('radio', { name: /Salidas/ }).getAttribute('aria-checked')).toBe('false')
  })

  it('la elegida muestra solo el ✓ (reemplaza al icono): un único svg por segmento', async () => {
    const u = userEvent.setup()
    render(<Demo />)
    await u.click(screen.getByRole('radio', { name: /Devoluciones de clientes/ }))
    screen.getAllByRole('radio').forEach((b) => expect(b.querySelectorAll('svg').length).toBeLessThanOrEqual(1))
  })

  it('CSS: una línea, peso fijo, misma altura en elegido e inactivo, y scroll horizontal sin ancho', () => {
    expect(css('button.segmento')).toMatch(/white-space:\s*nowrap/)
    expect(css('button.segmento')).toMatch(/font-weight:\s*600/)
    expect(css('button.segmento.elegido')).not.toMatch(/font-weight|padding|height|border-width/)
    expect(css('.campo-segmentado.completo button.segmento')).toMatch(/height:\s*44px/)
    expect(css('.campo-segmentado.completo button.segmento')).toMatch(/white-space:\s*nowrap/)
    expect(css('.segmentado')).toMatch(/overflow-x:\s*auto/)
  })

  it('las flechas cambian la opción', async () => {
    const u = userEvent.setup()
    render(<Demo />)
    screen.getByRole('radio', { name: /Salidas/ }).focus()
    await u.keyboard('{ArrowRight}')
    expect(screen.getByRole('radio', { name: /Devoluciones de clientes/ }).getAttribute('aria-checked')).toBe('true')
  })
})
