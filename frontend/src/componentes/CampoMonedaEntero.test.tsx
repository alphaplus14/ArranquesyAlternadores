import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it } from 'vitest'
import CampoMoneda from './CampoMoneda'
import { formatearEntero, leerEntero, leerNumero } from './numeros'

// RF-25 / S-158: campo de pesos enteros con puntos de mil mientras se escribe.
function Caja() {
  const [v, setV] = useState('')
  return <><CampoMoneda entero aria-label="Monto" value={v} onChange={(e) => setV(e.target.value)} /><output data-testid="limpio">{String(leerNumero(v))}</output></>
}
const campo = () => screen.getByRole('textbox', { name: 'Monto' }) as HTMLInputElement

describe('CampoMoneda entero', () => {
  it('formatea al escribir, solo dígitos, sin ceros a la izquierda ni negativos, y entrega el entero limpio', async () => {
    const user = userEvent.setup()
    render(<Caja />)
    expect(campo().getAttribute('inputmode')).toBe('numeric')
    await user.type(campo(), '2000000')
    expect(campo().value).toBe('2.000.000')
    expect(screen.getByTestId('limpio').textContent).toBe('2000000')
    await user.clear(campo())
    await user.type(campo(), '-0012abc,5')
    expect(campo().value).toBe('125')
  })

  it('pegar «2.000.000», «2,000,000» o «$ 2 000 000» queda en 2.000.000', () => {
    render(<Caja />)
    for (const pegado of ['2.000.000', '2,000,000', '$ 2 000 000', '2.000.000,50']) {
      fireEvent.change(campo(), { target: { value: '' } })
      fireEvent.paste(campo(), { clipboardData: { getData: () => pegado } })
      expect(campo().value).toBe('2.000.000')
    }
  })

  it('formatearEntero y leerEntero', () => {
    expect(formatearEntero('0001234567')).toBe('1.234.567')
    expect(formatearEntero('-5,5')).toBe('55')
    expect(leerEntero('2,000,000')).toBe(2000000)
    expect(leerEntero('abc')).toBeNull()
  })
})
