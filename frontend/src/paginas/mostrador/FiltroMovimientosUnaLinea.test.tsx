import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import type { ResumenCaja } from '../../api/tipos'
import { ListaMovimientos } from './cierre/ListaMovimientos'

// RF-26: el selector Todos / Gastos / Ingresos / Recaudos / Empleados va en UNA sola línea (jsdom no calcula layout: se leen las reglas).
const css = readFileSync('src/index.css', 'utf8')
const regla = (sel: string) => {
  const i = css.indexOf(`
${sel} {`)
  return i < 0 ? '' : css.slice(i, css.indexOf('}', i))
}
const totales = {
  gastos: { cantidad: 2, total: '50000.00' }, ingresos: { cantidad: 1, total: '85000.00' }, recaudos: { cantidad: 0, total: '0.00' },
  empleados: { prestamos: { cantidad: 0, total: '0' }, abonos_caja: { cantidad: 0, total: '0' }, abonos_nomina: { cantidad: 0, total: '0' } },
} as unknown as ResumenCaja['totales_movimientos']

describe('RF-26: selector de movimientos en una sola línea', () => {
  it('trae las 5 opciones con sus conteos y totales del servidor, en un solo grupo accesible', () => {
    render(<ListaMovimientos movimientos={[]} recaudos={[]} abonos={[]} movimientosEmpleado={[]} totales={totales} />)
    const grupo = screen.getByRole('radiogroup', { name: 'Mostrar' })
    const opciones = within(grupo).getAllByRole('radio')
    expect(opciones).toHaveLength(5)
    expect(opciones.map((o) => o.textContent?.replace(/\s+/g, ' ').trim())).toEqual([
      'Todos (3)', 'Gastos (2) · −$ 50.000', 'Ingresos (1) · +$ 85.000', 'Recaudos (0) · $ 0', 'Empleados (0)',
    ])
    expect(grupo.querySelector('.caja-gasto')).toBeTruthy() // colores de gastos e ingresos intactos
    expect(grupo.querySelector('.caja-ingreso')).toBeTruthy()
  })

  it('elegir una opción no cambia las demás ni la estructura (el ✓ ocupa la ranura reservada)', async () => {
    render(<ListaMovimientos movimientos={[]} recaudos={[]} abonos={[]} movimientosEmpleado={[]} totales={totales} />)
    const u = userEvent.setup()
    const antes = screen.getAllByRole('radio').map((o) => o.querySelectorAll('.segmento-marca').length)
    await u.click(screen.getByRole('radio', { name: /Gastos/ }))
    expect(screen.getByRole('radio', { name: /Gastos/ }).getAttribute('aria-checked')).toBe('true')
    expect(screen.getAllByRole('radio').map((o) => o.querySelectorAll('.segmento-marca').length)).toEqual(antes) // la marca siempre existe
    expect(screen.getAllByRole('radio').filter((o) => o.getAttribute('aria-checked') === 'true')).toHaveLength(1)
    await u.keyboard('{ArrowRight}') // foco y selección por teclado
    expect(screen.getByRole('radio', { name: /Ingresos/ }).getAttribute('aria-checked')).toBe('true')
  })

  it('el CSS no deja pasar opciones a otra fila: nowrap, ancho completo y scroll interno sin barra visible', () => {
    const grupo = regla('.caja-filtro .segmentado')
    expect(grupo).toMatch(/flex-wrap:\s*nowrap/)
    expect(grupo).toMatch(/overflow-x:\s*auto/)
    expect(grupo).toMatch(/scrollbar-width:\s*none/)
    expect(regla('.caja-filtro .campo-segmentado, .caja-filtro .segmentado')).toMatch(/width:\s*100%/)
    const opcion = regla('.caja-filtro .segmentado > [role="radio"]')
    expect(opcion).toMatch(/flex:\s*1 1 auto/)
    expect(opcion).toMatch(/white-space:\s*nowrap/)
    expect(opcion).toMatch(/padding:\s*4px 10px/)
    expect(css).not.toMatch(/\.caja-filtro \.segmentado \{ flex-wrap: wrap/)
    // Elegir no cambia el peso ni el tamaño: el elegido solo cambia de fondo y borde (regla general del segmentado).
    expect(regla('button.segmento.elegido')).not.toMatch(/font-weight|width|padding/)
  })
})
