import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// RF-26 / S-158: «Registrar ingreso» con los tres tipos (Por cuenta | Ingreso externo | Otro ingreso) y «Agregar movimiento» solo de egresos.
const get = vi.hoisted(() => vi.fn())
const post = vi.hoisted(() => vi.fn())
vi.mock('../../api/cliente', async (original) => {
  const real = await original<typeof import('../../api/cliente')>()
  return { ...real, api: { ...real.api, get, post } }
})
vi.mock('../../auth/AuthProvider', () => ({ useAuth: () => ({ usuario: { id: 7, name: 'U', rol: 'mostrador' } }) }))
vi.mock('../../componentes/Avisos', () => ({ useAviso: () => ({ mostrar: vi.fn(), limpiar: vi.fn() }), useAvisoTexto: () => vi.fn() }))

import { IngresoRapido } from './cierre/IngresoRapido'
import { DialogoMovimiento } from './cierre/DialogoMovimiento'

const nombres = ['Efectivo', 'Bancolombia', 'Caja Social', 'Datáfono', 'Llave Evelin']
const cuentas = nombres.map((n, i) => ({ id: i + 1, nombre: n, tipo: i === 0 ? 'efectivo' : i <= 2 ? 'banco' : 'billetera', activa: true }))
const categorias = [
  { id: 1, nombre: 'EMPRESA', grupo: 'vario', activa: true },
  { id: 2, nombre: 'ARRIENDO', grupo: 'fijo', activa: true },
  { id: 3, nombre: 'Cuota préstamo', grupo: 'financiero', activa: true },
  { id: 4, nombre: 'CAJA GRAL', grupo: 'ingreso_externo', activa: true },
  { id: 5, nombre: 'Arreglo de arranque', grupo: 'otro_ingreso', activa: true },
  { id: 6, nombre: 'Revisión de arranque', grupo: 'otro_ingreso', activa: true },
  { id: 7, nombre: 'Cablería', grupo: 'otro_ingreso', activa: true },
  { id: 8, nombre: 'OTROS', grupo: 'otro_ingreso', activa: true },
]

beforeEach(() => {
  window.localStorage.clear()
  get.mockReset(); post.mockReset()
  get.mockImplementation(async (url: string) => {
    if (url === '/cuentas-pago') return { data: { data: cuentas } }
    if (url === '/caja/categorias') return { data: { data: categorias } }
    if (url === '/caja/cuentas-mas-usadas') return { data: { data: [4, 2, 3, 5] } }
    return { data: [] }
  })
  post.mockResolvedValue({ data: {} })
})
afterEach(() => cleanup())

const proveedor = (ui: React.ReactNode) => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{ui}</QueryClientProvider>)
const monto = () => screen.getByRole('textbox', { name: /Monto/ }) as HTMLInputElement
const segmento = (n: string) => screen.getByRole('radio', { name: n })

describe('S-158: tipos de ingreso dentro de «Registrar ingreso»', () => {
  async function abrir() {
    proveedor(<IngresoRapido onCerrar={vi.fn()} onCambio={vi.fn()} />)
    await screen.findByRole('button', { name: 'Datáfono' }, { timeout: 5000 })
    return userEvent.setup()
  }

  it('abre con «Por cuenta»; las flechas cambian entre segmentos y cada uno muestra sus campos', async () => {
    const user = await abrir()
    expect(segmento('Por cuenta').getAttribute('aria-checked')).toBe('true')
    expect(screen.getAllByRole('radio').map((r) => r.textContent?.trim())).toEqual(['Por cuenta', 'Ingreso externo', 'Otro ingreso'])
    expect(screen.queryByRole('button', { name: 'Efectivo' })).toBeNull()

    segmento('Por cuenta').focus()
    await user.keyboard('{ArrowRight}')
    expect(segmento('Ingreso externo').getAttribute('aria-checked')).toBe('true')
    // Ingreso externo: Efectivo fijo y de solo lectura, Concepto/nota y Referencia.
    expect(screen.getByText('Este tipo solo se registra en efectivo')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Datáfono' })).toBeNull()
    expect(screen.getByText('Concepto / nota (opcional)')).toBeTruthy()
    expect(screen.getByText('Referencia (opcional)')).toBeTruthy()

    await user.keyboard('{ArrowRight}')
    expect(segmento('Otro ingreso').getAttribute('aria-checked')).toBe('true')
    for (const c of ['Arreglo de arranque', 'Revisión', 'Cablería', 'Otro']) expect(screen.getByRole('button', { name: c })).toBeTruthy()
    // Aquí SÍ se ofrece Efectivo (S-52).
    expect(screen.getByRole('button', { name: 'Efectivo' })).toBeTruthy()
    expect(screen.queryByText('Referencia (opcional)')).toBeNull()
  })

  it('ingreso externo: resumen «como ingreso externo en efectivo» y POST a /caja/movimientos con Efectivo', async () => {
    const user = await abrir()
    await user.click(segmento('Ingreso externo'))
    await user.type(monto(), '2000000')
    expect(monto().value).toBe('2.000.000')
    expect(screen.getByText('Se registrará $ 2.000.000 como ingreso externo en efectivo')).toBeTruthy()
    await user.type(screen.getByRole('textbox', { name: /Referencia/ }), 'REC-9')
    await user.click(screen.getByRole('button', { name: 'Registrar ingreso' }))
    await waitFor(() => expect(post).toHaveBeenCalled())
    expect(post).toHaveBeenCalledWith('/caja/movimientos', { categoria_caja_id: 4, concepto: 'CAJA GRAL', valor: 2000000, cuenta_pago_id: 1, referencia: 'REC-9' })
  })

  it('otro ingreso: categoría + cuenta (puede ser Efectivo) + monto; resumen y POST', async () => {
    const user = await abrir()
    await user.click(segmento('Otro ingreso'))
    await user.click(screen.getByRole('button', { name: 'Cablería' }))
    await user.type(monto(), '85000')
    expect(screen.getByText('Se registrará $ 85.000 como Cablería en Efectivo')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Registrar ingreso' }))
    await waitFor(() => expect(post).toHaveBeenCalled())
    expect(post).toHaveBeenCalledWith('/caja/movimientos', { categoria_caja_id: 7, concepto: 'Cablería', valor: 85000, cuenta_pago_id: 1, referencia: null })
  })

  it('«Registrar otro» conserva el segmento, la cuenta y la categoría; limpia monto y nota', async () => {
    const user = await abrir()
    await user.click(segmento('Otro ingreso'))
    await user.click(screen.getByRole('button', { name: 'Revisión' }))
    await user.click(screen.getByRole('button', { name: 'Bancolombia' }))
    await user.click(screen.getByRole('checkbox', { name: 'Registrar otro' }))
    await user.type(monto(), '40000')
    await user.click(screen.getByRole('button', { name: 'Registrar ingreso' }))
    await waitFor(() => expect(post).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(monto().value).toBe(''))
    expect(screen.getByRole('dialog', { name: 'Registrar ingreso' })).toBeTruthy()
    expect(segmento('Otro ingreso').getAttribute('aria-checked')).toBe('true')
    expect(screen.getByRole('button', { name: 'Revisión' }).getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByRole('button', { name: 'Bancolombia' }).getAttribute('aria-pressed')).toBe('true')
  })
})

describe('S-158: «Registrar gasto»', () => {
  async function abrir() {
    proveedor(<DialogoMovimiento fecha="2026-12-04" esperado={null} onCerrar={vi.fn()} onGuardado={vi.fn()} />)
    await screen.findByRole('option', { name: 'EMPRESA' })
    return userEvent.setup()
  it('la modal se titula «Registrar gasto», su botón de guardar también (en rojo de gasto) y no queda «Agregar movimiento»', async () => {
    await abrir()
    expect(screen.getByRole('dialog', { name: 'Registrar gasto' })).toBeTruthy()
    const guardar = screen.getByRole('button', { name: 'Registrar gasto' })
    expect(guardar.className).toContain('peligro')
    expect(screen.queryByText('Agregar movimiento')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Guardar' })).toBeNull()
  })

  }

  it('solo ofrece Gasto, Gasto fijo y Cuota bancaria (sin ingreso externo ni otro ingreso)', async () => {
    await abrir()
    expect(screen.getAllByRole('radio').map((r) => r.textContent?.trim())).toEqual(['Gasto', 'Gasto fijo', 'Cuota bancaria'])
  })

  it('en gasto fijo el concepto no lleva asterisco y se guarda sin él; en los demás tipos sigue obligatorio', async () => {
    const user = await abrir()
    const etiqueta = () => screen.getByText(/^Concepto/).closest('label') as HTMLElement
    expect(etiqueta().querySelector('.obligatorio')).not.toBeNull()
    await user.click(screen.getByRole('radio', { name: 'Gasto fijo' }))
    expect(etiqueta().querySelector('.obligatorio')).toBeNull()
    await user.selectOptions(screen.getByRole('combobox', { name: /Categoría/ }), 'ARRIENDO')
    await user.type(screen.getByRole('textbox', { name: /Valor/ }), '1500000')
    expect((screen.getByRole('textbox', { name: /Valor/ }) as HTMLInputElement).value).toBe('1.500.000')
    const guardar = screen.getByRole('button', { name: 'Registrar gasto' }) as HTMLButtonElement
    expect(guardar.disabled).toBe(false)
    await user.click(guardar)
    await waitFor(() => expect(post).toHaveBeenCalled())
    expect(post.mock.calls[0][1]).toMatchObject({ categoria_caja_id: 2, valor: 1500000 })
    expect(post.mock.calls[0][1].concepto).toBeUndefined()
    // Gasto: sin concepto no se puede guardar.
    await user.click(screen.getByRole('radio', { name: 'Gasto' }))
    await user.selectOptions(screen.getByRole('combobox', { name: /Categoría/ }), 'EMPRESA')
    expect((screen.getByRole('button', { name: 'Registrar gasto' }) as HTMLButtonElement).disabled).toBe(true)
  })
})
