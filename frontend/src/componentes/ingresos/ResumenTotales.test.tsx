import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import ResumenTotales from './ResumenTotales'

// RF-09 / RF-28: el resumen de totales es una cuadrícula; con «antes» todas las columnas reservan esa fila.
const conceptos = [
  { clave: 'a', etiqueta: 'Subtotal', valor: '$ 100', antes: 'antes $ 90, +$ 10' },
  { clave: 'b', etiqueta: 'Descuento del documento', valor: '$ 0', antes: null },
]
const total = { clave: 'total', etiqueta: 'Total', valor: '$ 100', antes: null }

describe('ResumenTotales', () => {
  it('con «antes», todos los conceptos (también los que no cambiaron y el Total) tienen etiqueta, valor y fila de «antes»', () => {
    render(<ResumenTotales etiqueta="Resumen de la corrección" grupo conAntes conceptos={conceptos} total={total} />)
    const grupo = screen.getByRole('group', { name: 'Resumen de la corrección' })
    const columnas = Array.from(grupo.querySelectorAll('.resumen-totales-concepto'))
    expect(columnas).toHaveLength(3)
    for (const c of columnas) expect(Array.from(c.children).map((e) => e.tagName)).toEqual(['SPAN', 'STRONG', 'SMALL'])
    // Solo el que cambió dice «antes»; los demás reservan la fila sin texto y fuera del lector de pantalla.
    expect(grupo.textContent?.match(/antes/g)).toHaveLength(1)
    expect(columnas[1].querySelector('small')?.getAttribute('aria-hidden')).toBe('true')
    expect(columnas.map((c) => (c as HTMLElement).style.getPropertyValue('--col'))).toEqual(['1', '2', '3'])
    expect((grupo as HTMLElement).style.getPropertyValue('--filas')).toBe('3')
  })

  it('sin «antes» (borrador) hay solo etiqueta y valor, y el Total va en la última columna', () => {
    render(<ResumenTotales etiqueta="Totales del documento" conceptos={conceptos} total={total} />)
    const caja = screen.getByLabelText('Totales del documento')
    for (const c of Array.from(caja.querySelectorAll('.resumen-totales-concepto'))) expect(Array.from(c.children).map((e) => e.tagName)).toEqual(['SPAN', 'STRONG'])
    expect(caja.querySelector('.resumen-totales-total')?.textContent).toContain('Total')
    expect((caja.querySelector('.resumen-totales-total') as HTMLElement).style.getPropertyValue('--col')).toBe('3')
    expect(caja.getAttribute('role')).toBeNull()
  })

  it('un concepto en cero se marca para pintarlo en gris claro (sin esconderlo) y el Total en cero también', () => {
    const c = [
      { clave: 'a', etiqueta: 'Subtotal', valor: '$ 100', numero: 100 },
      { clave: 'b', etiqueta: 'Descuento del documento', valor: '$ 0', numero: 0 },
    ]
    render(<ResumenTotales etiqueta="R" conceptos={c} total={{ clave: 'total', etiqueta: 'Total', valor: '$ 0', numero: 0 }} />)
    const caja = screen.getByLabelText('R')
    expect(Array.from(caja.querySelectorAll('.resumen-totales-concepto')).map((e) => e.classList.contains('es-cero'))).toEqual([false, true, true])
    expect(caja.textContent).toContain('$ 0') // se ve, solo más claro
  })

  it('la diferencia lleva su signo y una clase de tono: baja en verde, sube en ámbar', () => {
    const c = [
      { clave: 'a', etiqueta: 'Subtotal', valor: '$ 90', numero: 90, antes: 'antes $ 100,', diferencia: '−$ 10', sentido: 'baja' as const },
      { clave: 'b', etiqueta: 'IVA', valor: '$ 30', numero: 30, antes: 'antes $ 20,', diferencia: '+$ 10', sentido: 'sube' as const },
    ]
    render(<ResumenTotales etiqueta="R" grupo conAntes conceptos={c} total={{ clave: 'total', etiqueta: 'Total', valor: '$ 120', numero: 120 }} />)
    const baja = screen.getByText('−$ 10')
    const sube = screen.getByText('+$ 10')
    expect(baja.classList.contains('baja')).toBe(true)
    expect(sube.classList.contains('sube')).toBe(true)
    expect(baja.closest('small')?.textContent).toBe('antes $ 100, −$ 10') // el valor de antes en gris y la diferencia con su signo
  })

  it('la fila secundaria se reserva en TODAS las columnas (vacía y oculta al lector) si hay una nota, y no se reserva si no hay nada', () => {
    const sin = [{ clave: 'a', etiqueta: 'Subtotal', valor: '$ 1', numero: 1 }]
    const { rerender } = render(<ResumenTotales etiqueta="R" conceptos={sin} total={{ clave: 'total', etiqueta: 'Total', valor: '$ 1', numero: 1 }} />)
    expect(document.querySelectorAll('.resumen-totales small')).toHaveLength(0)
    expect((screen.getByLabelText('R') as HTMLElement).style.getPropertyValue('--filas')).toBe('2')

    const con = [{ clave: 'a', etiqueta: 'Subtotal', valor: '$ 1', numero: 1 }, { clave: 'b', etiqueta: 'Base sin IVA', valor: '$ 0', numero: 0, nota: '1 ítem sin IVA' }]
    rerender(<ResumenTotales etiqueta="R" conceptos={con} total={{ clave: 'total', etiqueta: 'Total', valor: '$ 1', numero: 1 }} />)
    const pequenos = Array.from(document.querySelectorAll('.resumen-totales small'))
    expect(pequenos).toHaveLength(3) // una por columna
    expect(pequenos.filter((p) => p.classList.contains('vacia')).every((p) => p.getAttribute('aria-hidden') === 'true')).toBe(true)
    expect(pequenos[1].textContent).toBe('1 ítem sin IVA')
    expect((screen.getByLabelText('R') as HTMLElement).style.getPropertyValue('--filas')).toBe('3')
  })
})
