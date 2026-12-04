import { fireEvent, render, screen, waitFor, within, act } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// RF-26 / RF-25 / S-157 (provisional): barra de «Ingreso rápido» de la caja.
const get = vi.hoisted(() => vi.fn())
const post = vi.hoisted(() => vi.fn())
const mostrar = vi.hoisted(() => vi.fn())
vi.mock('../../api/cliente', async (original) => {
  const real = await original<typeof import('../../api/cliente')>()
  return { ...real, api: { ...real.api, get, post } }
})
vi.mock('../../componentes/Avisos', () => ({ useAviso: () => ({ mostrar, limpiar: vi.fn() }), useAvisoTexto: () => vi.fn() }))

import { IngresoRapido } from './cierre/IngresoRapido'
import type { MovimientoCaja } from '../../api/tipos'

const cuentas = [
  { id: 1, nombre: 'Efectivo', tipo: 'efectivo', activa: true },
  { id: 2, nombre: 'Bancolombia', tipo: 'banco', activa: true },
  { id: 3, nombre: 'Datáfono', tipo: 'datafono', activa: true },
]
const mov = (id: number, valor: string, cuenta = cuentas[0], extra: Partial<MovimientoCaja> = {}) => ({
  id, fecha: '2026-12-10', grupo: 'ingreso_mostrador', grupo_nombre: 'Ingreso de mostrador', categoria: { id: 10, nombre: 'Ingreso de mostrador' },
  concepto: 'Ingreso de mostrador', valor, cuenta, referencia: null, usuario: { id: 2, name: 'Caja' }, created_at: '2026-12-10T15:00:00Z', anulacion: null, ...extra,
}) as unknown as MovimientoCaja

beforeEach(() => {
  get.mockReset(); post.mockReset(); mostrar.mockReset()
  get.mockImplementation(async (url: string) => {
    if (url === '/cuentas-pago') return { data: { data: cuentas } }
    if (url === '/caja/cuentas-mas-usadas') return { data: { data: [3, 2] } } // Datáfono primero, luego Bancolombia
    return { data: [] }
  })
  post.mockResolvedValue({ data: {} })
})

function montar(movimientos: MovimientoCaja[] = [], onCambio = vi.fn()) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(<QueryClientProvider client={qc}><IngresoRapido movimientos={movimientos} onCambio={onCambio} /></QueryClientProvider>)
  return { user: userEvent.setup(), onCambio }
}
const campoMonto = () => screen.getByRole('textbox', { name: /Monto/ }) as HTMLInputElement
const esperarCuentas = () => screen.findByRole('radio', { name: 'Datáfono' }, { timeout: 5000 })

describe('S-157: Ingreso rápido (solo cuentas que no son efectivo)', () => {
  it('no ofrece Efectivo ni «Otros ingresos»: queda seleccionada la cuenta más usada, el monto enfocado y el separador es-CO', async () => {
    const { user } = montar()
    const primera = await esperarCuentas()
    expect(screen.queryByRole('radio', { name: 'Efectivo' })).toBeNull()
    expect(screen.queryByText(/Otros ingresos/)).toBeNull()
    expect(screen.queryByRole('button', { name: 'Arreglo de arranque' })).toBeNull()
    expect(primera.textContent).toBe('Datáfono')                 // el servidor la manda primero
    expect(primera.getAttribute('aria-checked')).toBe('true')
    expect(screen.getAllByRole('radio').filter((r) => r.getAttribute('aria-checked') === 'true')).toHaveLength(1)
    expect(screen.getByText('Ventas por banco, datáfono, llaves o transferencia. El efectivo se cuenta al cerrar el día.')).toBeTruthy()
    expect(document.activeElement).toBe(campoMonto())
    await user.type(campoMonto(), '85000')
    expect(campoMonto().value).toBe('85.000')
  })

  it('Enter registra en la cuenta elegida, la conserva, limpia el monto, devuelve el foco y avisa 5 s; al reabrir vuelve a la más usada', async () => {
    const { user, onCambio } = montar()
    await esperarCuentas()
    await user.click(screen.getByRole('radio', { name: 'Bancolombia' }))
    expect(screen.getAllByRole('radio').filter((r) => r.getAttribute('aria-checked') === 'true')).toHaveLength(1) // exactamente una
    await user.type(campoMonto(), '120000')
    await user.type(screen.getByRole('textbox', { name: /Nota/ }), 'Regulador Mazda')
    await user.click(campoMonto())
    await user.keyboard('{Enter}')
    await waitFor(() => expect(post).toHaveBeenCalledWith('/caja/ingresos-mostrador', { valor: 120000, cuenta_pago_id: 2, nota: 'Regulador Mazda' }))
    await waitFor(() => expect(mostrar).toHaveBeenCalledWith('ok', expect.stringContaining('Bancolombia'), undefined, 5000))
    await waitFor(() => expect(document.activeElement).toBe(campoMonto()))
    expect(campoMonto().value).toBe('')
    expect((screen.getByRole('textbox', { name: /Nota/ }) as HTMLInputElement).value).toBe('')
    expect(screen.getByRole('radio', { name: 'Bancolombia' }).getAttribute('aria-checked')).toBe('true') // conserva la cuenta
    expect(onCambio).toHaveBeenCalled()
  })

  it('al cerrar y volver a abrir, la selección vuelve a la cuenta más usada', async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    const vista = (ver: boolean) => <QueryClientProvider client={qc}>{ver && <IngresoRapido movimientos={[]} onCambio={vi.fn()} />}</QueryClientProvider>
    const { rerender } = render(vista(true))
    const user = userEvent.setup()
    await esperarCuentas()
    await user.click(screen.getByRole('radio', { name: 'Bancolombia' }))
    rerender(vista(false))
    rerender(vista(true))
    expect((await esperarCuentas()).textContent).toBe('Datáfono')
    expect(screen.getByRole('radio', { name: 'Datáfono' }).getAttribute('aria-checked')).toBe('true')
  })

  it('sin monto o con 0 no registra; el botón queda deshabilitado', async () => {
    const { user } = montar()
    await esperarCuentas()
    const boton = screen.getByRole('button', { name: 'Registrar ingreso' }) as HTMLButtonElement
    expect(boton.disabled).toBe(true)
    await user.type(campoMonto(), '0')
    expect(boton.disabled).toBe(true)
    await user.keyboard('{Enter}')
    expect(post).not.toHaveBeenCalled()
  })

  it('un error del servidor se muestra y no borra lo digitado', async () => {
    post.mockRejectedValueOnce({ isAxiosError: true, response: { status: 422, data: { message: 'La caja de hoy ya está cerrada.' } } })
    const { user } = montar()
    await esperarCuentas()
    await user.type(campoMonto(), '50000')
    await user.keyboard('{Enter}')
    expect(await screen.findByRole('alert')).toBeTruthy()
    expect(campoMonto().value).toBe('50.000')
  })
})

describe('S-157: lista del día y Anular en dos pasos', () => {
  it('muestra los ingresos del día; Anular pregunta en la misma fila y «Sí» anula con motivo', async () => {
    const { user, onCambio } = montar([mov(5, '85000.00'), mov(6, '40000.00', cuentas[1])])
    await esperarCuentas()
    const lista = screen.getByRole('list', { name: 'Ingresos del día' })
    expect(within(lista).getAllByRole('listitem')).toHaveLength(2)
    await user.click(within(lista).getByRole('button', { name: /Anular el ingreso de \$\s85\.000 en Efectivo/ }))
    const grupo = within(lista).getByRole('group', { name: /¿Anular el ingreso de \$\s85\.000/ })
    expect(grupo.closest('li')).toBeTruthy() // en la misma fila, sin modal
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(document.activeElement).toBe(within(grupo).getByRole('button', { name: 'Sí' }))
    expect(post).not.toHaveBeenCalled()
    await user.click(within(grupo).getByRole('button', { name: 'Sí' }))
    await waitFor(() => expect(post).toHaveBeenCalledWith('/caja/movimientos/5/anulaciones', { motivo: expect.stringMatching(/.{3,}/) }))
    await waitFor(() => expect(onCambio).toHaveBeenCalled())
  })

  it('No, Escape y 4 s cancelan la anulación sin llamar al servidor', async () => {
    const { user } = montar([mov(5, '85000.00')])
    await esperarCuentas()
    const abrir = () => user.click(screen.getByRole('button', { name: /Anular el ingreso/ }))
    await abrir()
    await user.click(screen.getByRole('button', { name: 'No' }))
    expect(screen.queryByRole('group', { name: /¿Anular/ })).toBeNull()
    await abrir()
    fireEvent.keyDown(screen.getByRole('group', { name: /¿Anular/ }), { key: 'Escape' })
    expect(screen.queryByRole('group', { name: /¿Anular/ })).toBeNull()
    const espia = vi.spyOn(globalThis, 'setTimeout')
    await abrir()
    const plazo = espia.mock.calls.find((c) => c[1] === 4000)
    expect(plazo).toBeTruthy()
    act(() => { (plazo![0] as () => void)() })
    expect(screen.queryByRole('group', { name: /¿Anular/ })).toBeNull()
    espia.mockRestore()
    expect(post).not.toHaveBeenCalled()
  })

  it('un ingreso anulado sigue visible con su motivo y sin botón Anular', async () => {
    montar([mov(7, '30000.00', cuentas[0], { anulacion: { motivo: 'Digité mal', created_at: '2026-12-10T16:00:00Z', usuario: null } })])
    await esperarCuentas()
    expect(screen.getByText(/Digité mal/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Anular el ingreso/ })).toBeNull()
  })
})
