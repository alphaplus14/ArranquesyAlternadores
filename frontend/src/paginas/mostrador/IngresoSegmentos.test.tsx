import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// RF-26 / S-158: «Registrar ingreso» con dos tipos (Por cuenta | Ingreso externo; S-160 retiró «Otro ingreso») y «Registrar gasto» solo de egresos.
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

  it('abre con «Por cuenta»; las flechas cambian de segmento y cada uno muestra sus campos (S-159)', async () => {
    const user = await abrir()
    expect(segmento('Por cuenta').getAttribute('aria-checked')).toBe('true')
    expect(screen.getAllByRole('radio').map((r) => r.textContent?.trim())).toEqual(['Por cuenta', 'Ingreso externo'])
    expect(screen.queryByText('Otro ingreso')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Efectivo' })).toBeNull()

    segmento('Por cuenta').focus()
    await user.keyboard('{ArrowRight}')
    expect(segmento('Ingreso externo').getAttribute('aria-checked')).toBe('true')
    // Ingreso externo: una línea informativa; sin cuenta, sin chip de Efectivo y sin referencia.
    expect(screen.getByText('Caja General · en efectivo')).toBeTruthy()
    expect(screen.queryByText('Este tipo solo se registra en efectivo')).toBeNull()
    expect(screen.queryByRole('group', { name: 'Cuenta' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Efectivo' })).toBeNull()
    expect(screen.queryByText(/Referencia/)).toBeNull()
    expect(screen.getByText('Nota (opcional)')).toBeTruthy()

  })

  it('en ningún tipo aparece «Escriba el monto.» y el botón está deshabilitado sin monto; el resumen solo sale con monto', async () => {
    const user = await abrir()
    for (const t of ['Por cuenta', 'Ingreso externo']) {
      await user.click(segmento(t))
      expect(document.body.textContent).not.toMatch(/Escriba el monto/)
      expect((screen.getByRole('button', { name: 'Registrar ingreso' }) as HTMLButtonElement).disabled).toBe(true)
      expect(document.body.textContent).not.toMatch(/Se registrará/)
      await user.type(monto(), '1000')
      expect((screen.getByRole('button', { name: 'Registrar ingreso' }) as HTMLButtonElement).disabled).toBe(false)
      expect(document.body.textContent).toMatch(/Se registrará \$\s1\.000/)
      await user.clear(monto())
    }
  })

  it('ingreso externo: resumen y POST a /caja/ingresos-externos solo con monto y nota (sin cuenta ni referencia)', async () => {
    const user = await abrir()
    await user.click(segmento('Ingreso externo'))
    await user.type(monto(), '2000000')
    expect(monto().value).toBe('2.000.000')
    expect(screen.getByText('Se registrará $ 2.000.000 como ingreso externo en efectivo')).toBeTruthy()
    await user.type(screen.getByRole('textbox', { name: /Nota/ }), 'Para vueltos')
    await user.click(screen.getByRole('button', { name: 'Registrar ingreso' }))
    await waitFor(() => expect(post).toHaveBeenCalled())
    expect(post).toHaveBeenCalledWith('/caja/ingresos-externos', { valor: 2000000, nota: 'Para vueltos' })
  })

  it('«Registrar otro» conserva el tipo y la cuenta; limpia monto y nota', async () => {
    const user = await abrir()
    await user.click(screen.getByRole('button', { name: 'Bancolombia' }))
    await user.click(screen.getByRole('checkbox', { name: 'Registrar otro' }))
    await user.type(monto(), '40000')
    await user.click(screen.getByRole('button', { name: 'Registrar ingreso' }))
    await waitFor(() => expect(post).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(monto().value).toBe(''))
    expect(screen.getByRole('dialog', { name: 'Registrar ingreso' })).toBeTruthy()
    expect(segmento('Por cuenta').getAttribute('aria-checked')).toBe('true')
    expect(post).toHaveBeenCalledWith('/caja/ingresos-mostrador', { valor: 40000, cuenta_pago_id: 2, nota: null })
    expect(screen.getByRole('button', { name: 'Bancolombia' }).getAttribute('aria-pressed')).toBe('true')
  })
})

describe('S-158: «Registrar gasto»', () => {
  async function abrir() {
    proveedor(<DialogoMovimiento fecha="2026-12-04" esperado={null} onCerrar={vi.fn()} onGuardado={vi.fn()} />)
    await screen.findByRole('option', { name: 'EMPRESA' })
    return userEvent.setup()
  }

  it('la modal se titula «Registrar gasto», su botón de guardar también (en rojo de gasto) y no queda «Agregar movimiento»', async () => {
    await abrir()
    expect(screen.getByRole('dialog', { name: 'Registrar gasto' })).toBeTruthy()
    const guardar = screen.getByRole('button', { name: 'Registrar gasto' })
    expect(guardar.className).toContain('boton-gasto')
    expect(screen.queryByText('Agregar movimiento')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Guardar' })).toBeNull()
  })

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
