import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { Ingreso } from '../../api/tipos'
import { CifrasIngreso } from './IngresoDetalle'

// RF-09, S-96: el total de una compra confirmada se muestra una sola vez, como «Total».
const totales = {
  subtotal_bruto: '700000.00', descuento_lineas: '0.00', descuento_documento: '0.00', descuento_aplicado: '0.00', descuento_pendiente: '0.00',
  base_gravada: '607500.00', base_sin_iva: '0.00', iva: '115425.00', lineas_sin_iva: 0, total: '722925.00', total_visible: '722925.00',
}
const ingreso = { id: 1, estado: 'confirmado', total: '722925.00', totales } as unknown as Ingreso

describe('RF-09, S-96: totales del documento confirmado', () => {
  it('muestra «Total» y no «Total guardado al confirmar»', () => {
    render(<CifrasIngreso ingreso={ingreso} borrador={false} />)
    expect(screen.getByText('Total')).toBeTruthy()
    expect(screen.queryByText('Total guardado al confirmar')).toBeNull()
    expect(screen.getAllByText(/722\.925/)).toHaveLength(1)
  })
})
