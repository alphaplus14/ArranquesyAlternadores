import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// RF-25 / RF-26 / S-157 (provisional): pantalla «Cuadre del día»: papelito, ventas por otras cuentas con captura en lote, anulación en dos pasos.
const get = vi.hoisted(() => vi.fn())
const post = vi.hoisted(() => vi.fn())
const mostrar = vi.hoisted(() => vi.fn())
vi.mock('../../api/cliente', async (original) => {
  const real = await original<typeof import('../../api/cliente')>()
  return { ...real, api: { ...real.api, get, post } }
})
vi.mock('../../componentes/Avisos', () => ({ useAviso: () => ({ mostrar, limpiar: vi.fn() }), useAvisoTexto: () => vi.fn() }))

import { CuadreDelDia } from './cierre/CuadreDelDia'
import type { MovimientoCaja, ResumenCaja } from '../../api/tipos'

const cuentas = [
  { id: 1, nombre: 'Efectivo', tipo: 'efectivo', activa: true },
  { id: 2, nombre: 'Bancolombia', tipo: 'banco', activa: true },
  { id: 3, nombre: 'Datáfono', tipo: 'datafono', activa: true },
]
const mov = (id: number, valor: string, cuenta = cuentas[1], concepto = 'Ingreso de mostrador') => ({
  id, fecha: '2026-12-10', grupo: 'ingreso_mostrador', categoria: { id: 10, nombre: 'Ingreso de mostrador' }, concepto, valor, cuenta,
  usuario: { id: 2, name: 'Caja' }, created_at: '2026-12-10T15:00:00Z', anulacion: null,
}) as unknown as MovimientoCaja
const resumen = (papelito: string, credito = '0.00') => ({ ventas_credito: credito, cuadre_dia: { papelito } }) as unknown as ResumenCaja

beforeEach(() => {
  localStorage.clear()
  get.mockReset(); post.mockReset(); mostrar.mockReset()
  get.mockImplementation(async (url: string) => (url === '/cuentas-pago' ? { data: { data: cuentas } } : { data: [] }))
  post.mockResolvedValue({ data: {} })
})

function montar(movimientos: MovimientoCaja[] = [], r = resumen('0.00')) {
  const onCambio = vi.fn()
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><CuadreDelDia movimientos={movimientos} resumen={r} onCambio={onCambio} /></QueryClientProvider>)
  return { user: userEvent.setup(), onCambio }
}
const campoPapelito = () => screen.getByRole('textbox', { name: /Ventas en efectivo del día \(papelito\)/ }) as HTMLInputElement
const detalle = () => screen.getByRole('textbox', { name: /Detalle/ }) as HTMLInputElement
const valor = () => screen.getByRole('textbox', { name: 'Valor' }) as HTMLInputElement

describe('S-157: Cuadre del día', () => {
  it('papelito: formato es-CO, ayuda con arreglos, revisiones y cablería, y el total se guarda con POST /caja/total-diario', async () => {
    const { user, onCambio } = montar()
    expect(screen.getByText(/incluye arreglos, revisiones y cablería cobrados en efectivo/i)).toBeTruthy()
    const guardar = screen.getByRole('button', { name: 'Guardar total' }) as HTMLButtonElement
    expect(guardar.disabled).toBe(true)
    await user.type(campoPapelito(), '2853600')
    expect(campoPapelito().value).toBe('2.853.600')
    await user.click(guardar)
    await waitFor(() => expect(post).toHaveBeenCalledWith('/caja/total-diario', { valor: 2853600 }))
    await waitFor(() => expect(onCambio).toHaveBeenCalled())
    expect(mostrar).toHaveBeenCalledWith('ok', expect.stringContaining('2.853.600'), undefined, 5000)
  })

  it('corregir el papelito: muestra el guardado, el botón dice «Corregir total» y reenvía el nuevo valor sin pedir motivo', async () => {
    const { user } = montar([], resumen('2000000.00'))
    expect(campoPapelito().value).toBe('2.000.000')
    const corregir = screen.getByRole('button', { name: 'Corregir total' }) as HTMLButtonElement
    expect(corregir.disabled).toBe(true) // sin cambios
    await user.clear(campoPapelito())
    await user.type(campoPapelito(), '2853600')
    expect(screen.queryByRole('textbox', { name: /motivo/i })).toBeNull()
    await user.click(corregir)
    await waitFor(() => expect(post).toHaveBeenCalledWith('/caja/total-diario', { valor: 2853600 }))
  })

  it('captura en lote: Enter agrega la fila, devuelve el foco al detalle y la cuenta recuerda la última usada (sin Efectivo)', async () => {
    const { user } = montar()
    await screen.findByRole('option', { name: 'Datáfono' }, { timeout: 5000 })
    const cuenta = screen.getByRole('combobox', { name: 'Cuenta' }) as HTMLSelectElement
    expect(within(cuenta).queryByRole('option', { name: 'Efectivo' })).toBeNull() // el efectivo va en el papelito
    await user.selectOptions(cuenta, 'Datáfono')
    await user.type(detalle(), 'PTE')
    await user.type(valor(), '120000')
    await user.keyboard('{Enter}')
    await waitFor(() => expect(post).toHaveBeenCalledWith('/caja/ingresos-mostrador', { valor: 120000, cuenta_pago_id: 3, nota: 'PTE' }))
    await waitFor(() => expect(document.activeElement).toBe(detalle()))
    expect(valor().value).toBe('')
    expect((screen.getByRole('combobox', { name: 'Cuenta' }) as HTMLSelectElement).value).toBe('3') // recuerda la última
    expect(localStorage.getItem('caja.cuadre.ultima-cuenta')).toBe('3')
  })

  it('lista las ventas por otras cuentas y Anular pide confirmación en la misma fila antes de llamar al servidor', async () => {
    const { user } = montar([mov(5, '85000.00', cuentas[1], 'facturada el 13')], resumen('0.00', '70000.00'))
    expect(screen.getByText('facturada el 13')).toBeTruthy()
    expect(screen.getByText(/solo lectura/)).toBeTruthy()
    await user.click(screen.getByRole('button', { name: /Anular \$\s85\.000 en Bancolombia/ }))
    expect(post).not.toHaveBeenCalled()
    const grupo = screen.getByRole('group', { name: /¿Anular \$\s85\.000 en Bancolombia\?/ })
    await user.click(within(grupo).getByRole('button', { name: 'Sí' }))
    await waitFor(() => expect(post).toHaveBeenCalledWith('/caja/movimientos/5/anulaciones', { motivo: expect.stringMatching(/.{3,}/) }))
  })
})
