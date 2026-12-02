import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import type { Referencia } from '../../api/tipos'
import { CeldaUltimoCosto } from './CeldaUltimoCosto'

// S-130: el costo inicial con el que se creó una referencia se ve en Inventario, marcado «inicial» y sin enlace, hasta que haya compras.
const ref = (ultimo: unknown) => ({ id: 7, codigo_referencia: 'RG-9', ultimo_costo: ultimo }) as unknown as Referencia
const montar = (r: Referencia, conEnlace: boolean) => render(<MemoryRouter><CeldaUltimoCosto r={r} conEnlace={conEnlace} /></MemoryRouter>)

describe('CeldaUltimoCosto con costo inicial (S-130)', () => {
  it('muestra el valor con la marca «inicial» y sin enlace ni botón, para logística y para el mostrador', () => {
    for (const conEnlace of [true, false]) {
      const { unmount } = montar(ref({ valor: '45000.00', inicial: true }), conEnlace)
      expect(screen.getByText('inicial')).toBeTruthy()
      expect(screen.getByLabelText('Costo inicial de RG-9: $ 45.000')).toBeTruthy()
      expect(screen.queryByRole('link')).toBeNull()
      expect(screen.queryByRole('button')).toBeNull()
      unmount()
    }
  })

  it('un costo de compra sigue siendo el enlace (o el botón del mostrador), sin marca «inicial»', () => {
    montar(ref({ valor: '52000.00', ingreso_id: 3, tipo: 'factura', numero_documento: 'F-1' }), true)
    expect(screen.getByRole('link', { name: '$ 52.000' })).toBeTruthy()
    expect(screen.queryByText('inicial')).toBeNull()
  })

  it('sin costo de compra ni inicial muestra el guion de siempre', () => {
    montar(ref(null), true)
    expect(screen.getByTitle('Sin compras confirmadas').textContent).toBe('—')
  })
})
