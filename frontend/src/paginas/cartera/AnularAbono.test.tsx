import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { describe, expect, it, vi } from 'vitest'
import type { MovimientoCuenta } from '../../api/tipos'
import DialogoAnularAbono from '../../componentes/cartera/DialogoAnularAbono'
import { AccionAnularAbono } from './CarteraCliente'

// S-104: «Anular» de un abono según puede_anular (lo decide el servidor) y el diálogo con motivo.
const abono = (extra: Partial<MovimientoCuenta> = {}): MovimientoCuenta => ({
  tipo: 'abono', dia: '2026-11-26', momento: '2026-11-26T10:00:00-05:00', descripcion: 'Abono', abono_id: 7,
  cargo: '0', abono: '10000', saldo: '90000', anulado: false, puede_anular: true, ...extra,
} as MovimientoCuenta)

function accion(m: MovimientoCuenta, cajaCerrada = false, esAdmin = false) {
  const onAnular = vi.fn()
  render(<MemoryRouter><AccionAnularAbono m={m} cajaCerrada={cajaCerrada} esAdmin={esAdmin} onAnular={onAnular} /></MemoryRouter>)
  return onAnular
}

describe('S-104: Anular un abono', () => {
  it('con puede_anular muestra «Anular» y lo abre', async () => {
    const onAnular = accion(abono())
    await userEvent.setup().click(screen.getByRole('button', { name: /Anular el abono/ }))
    expect(onAnular).toHaveBeenCalledTimes(1)
  })

  it('un abono de otro día visto por el mostrador: sin botón, «Solo el administrador puede anularlo»', () => {
    accion(abono({ puede_anular: false, dia: '2026-11-25' }))
    expect(screen.queryByRole('button')).toBeNull()
    expect(screen.getByText('Solo el administrador puede anularlo')).toBeTruthy()
  })

  it('con la caja de hoy cerrada el botón queda deshabilitado con el porqué', () => {
    accion(abono(), true)
    expect((screen.getByRole('button', { name: /la caja de hoy está cerrada/ }) as HTMLButtonElement).disabled).toBe(true)
    expect(screen.getByText('La caja de hoy está cerrada')).toBeTruthy()
  })

  it('un abono anulado no muestra nada', () => {
    accion(abono({ anulado: true }))
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('el diálogo exige motivo de 3 caracteres, cuenta 0/500 y muestra el saldo que vuelve y el aviso de caja', async () => {
    const usuario = userEvent.setup()
    render(
      <QueryClientProvider client={new QueryClient()}>
        <DialogoAnularAbono
          abono={{ id: 7, fecha: '2026-11-26', valor: '10000', medio: 'efectivo', aplicadoA: 'Venta #5 · FE-77' }}
          cliente="Ana"
          saldoActual="90000"
          onAnulado={vi.fn()}
          onCerrar={vi.fn()}
        />
      </QueryClientProvider>,
    )
    expect(screen.getByText(/Abono de \$\s10\.000 a Venta #5 · FE-77 de Ana\./)).toBeTruthy()
    expect(screen.getByText(/El saldo del cliente vuelve a ser \$\s100\.000/)).toBeTruthy()
    expect(screen.getByText('La anulación resta de la caja de hoy.')).toBeTruthy()
    expect(screen.getByText('0/500')).toBeTruthy()
    const anular = screen.getByRole('button', { name: 'Anular abono' }) as HTMLButtonElement
    expect(anular.disabled).toBe(true)
    await usuario.type(screen.getByRole('textbox'), 'Er')
    expect(anular.disabled).toBe(true)
    await usuario.type(screen.getByRole('textbox'), 'r')
    expect(anular.disabled).toBe(false)
    expect(screen.getByText('3/500')).toBeTruthy()
  })
})
