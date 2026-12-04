import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// RF-25 / RF-26: «Registrar gasto» no avisa del «efectivo por debajo de $ 0» con el cuadre por registro (el sistema no sabe cuánto hay en el cajón).
const get = vi.hoisted(() => vi.fn())
const post = vi.hoisted(() => vi.fn())
vi.mock('../../api/cliente', async (original) => {
  const real = await original<typeof import('../../api/cliente')>()
  return { ...real, api: { ...real.api, get, post } }
})

import { DialogoMovimiento } from './cierre/DialogoMovimiento'

const cuentas = [{ id: 1, nombre: 'Efectivo', tipo: 'efectivo', activa: true }]
const categorias = [
  { id: 1, nombre: 'EMPRESA', grupo: 'vario', activa: true },
  { id: 2, nombre: 'ARRIENDO', grupo: 'fijo', activa: true },
  { id: 3, nombre: 'Cuota préstamo', grupo: 'financiero', activa: true },
]

beforeEach(() => {
  get.mockReset(); post.mockReset()
  get.mockImplementation(async (url: string) => {
    if (url === '/cuentas-pago') return { data: { data: cuentas } }
    if (url === '/caja/categorias') return { data: { data: categorias } }
    return { data: [] }
  })
  post.mockResolvedValue({ data: {} })
})
afterEach(() => cleanup())

async function abrir(porRegistro: boolean, esperado: string | null) {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <DialogoMovimiento fecha="2026-12-10" esperado={esperado} porRegistro={porRegistro} onCerrar={vi.fn()} onGuardado={vi.fn()} />
    </QueryClientProvider>,
  )
  await screen.findByRole('option', { name: 'EMPRESA' })
  return userEvent.setup()
}

describe('RF-25: aviso de efectivo por debajo de $ 0', () => {
  it('con el cuadre por registro, un gasto en efectivo de $ 700.000 no muestra ningún aviso ni deja un hueco, en los tres tipos', async () => {
    const user = await abrir(true, '135000')
    for (const [tipo, categoria] of [['Gasto', 'EMPRESA'], ['Gasto fijo', 'ARRIENDO'], ['Cuota bancaria', 'Cuota préstamo']] as const) {
      await user.click(screen.getByRole('radio', { name: tipo }))
      await user.selectOptions(screen.getByRole('combobox', { name: /Categoría/ }), categoria)
      const valor = screen.getByRole('textbox', { name: /Valor/ })
      await user.clear(valor)
      await user.type(valor, '700000')
      expect(document.body.textContent).not.toMatch(/por debajo de/)
      expect(document.querySelectorAll('.aviso')).toHaveLength(0)
      expect(document.querySelectorAll('[role="status"]')).toHaveLength(0)
    }
  })

  it('el modo anterior no cambia: el mismo gasto sí avisa que deja el efectivo esperado por debajo de $ 0', async () => {
    const user = await abrir(false, '135000')
    await user.selectOptions(screen.getByRole('combobox', { name: /Categoría/ }), 'EMPRESA')
    await user.type(screen.getByRole('textbox', { name: /Valor/ }), '700000')
    expect(screen.getByRole('status').textContent).toMatch(/efectivo esperado por debajo de \$ 0/)
  })
})

describe('RF-26: campo Valor sin ayuda permanente', () => {
  it('no muestra «Mayor que 0.» como ayuda; con 0 sale el error en rojo y con un valor válido desaparece', async () => {
    const user = await abrir(true, null)
    expect(screen.queryByText('Mayor que 0.')).toBeNull()
    const valor = screen.getByRole('textbox', { name: /Valor/ })
    await user.type(valor, '0')
    const error = screen.getByRole('alert')
    expect(error.textContent).toBe('Debe ser mayor que 0.')
    expect(error.className).toContain('error')
    await user.clear(valor)
    await user.type(valor, '5000')
    expect(screen.queryByText(/mayor que 0/i)).toBeNull()
  })
})
