import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { AxiosError } from 'axios'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// S-110 (RF-17, RF-24, RF-29): el pago a un proveedor solo sale de Efectivo, Bancolombia o Caja Social.
const get = vi.hoisted(() => vi.fn())
const post = vi.hoisted(() => vi.fn())
const put = vi.hoisted(() => vi.fn())
vi.mock('../api/cliente', async (original) => {
  const real = await original<typeof import('../api/cliente')>()
  return { ...real, api: { ...real.api, get, post, put } }
})

import { AvisosProvider } from './Avisos'
import CatalogosCaja from '../paginas/admin/CatalogosCaja'
import { DialogoMovimiento } from './Cartera'

const cuenta = (id: number, nombre: string, tipo: string, paga: boolean) => ({ id, nombre, tipo, activa: true, paga_proveedores: paga, propietario: null })
const HABILITADAS = [cuenta(1, 'Efectivo', 'efectivo', true), cuenta(2, 'Bancolombia', 'banco', true), cuenta(3, 'Caja Social', 'banco', true)]
const DOCUMENTO = { id: 9, nombre: 'Factura F-9', valor: '500000.00', abonado: '0.00', pendiente: '500000.00' }

function conConsultas(hijo: React.ReactNode) {
  return <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}><AvisosProvider>{hijo}</AvisosProvider></QueryClientProvider>
}

function abrir() {
  render(conConsultas(<DialogoMovimiento titulo="Pagar" titular="Autopartes" ruta="/proveedores/1/pagos" documento={DOCUMENTO} onGuardado={() => {}} onCerrar={() => {}} />))
  return userEvent.setup()
}

beforeEach(() => {
  get.mockReset()
  post.mockReset()
  put.mockReset()
  get.mockResolvedValue({ data: { data: HABILITADAS } })
})

describe('S-110: diálogo de pago a proveedor', () => {
  it('muestra exactamente tres opciones con Efectivo marcado y pide solo las cuentas habilitadas', async () => {
    abrir()
    const grupo = await screen.findByRole('radiogroup', { name: 'Cuenta de donde sale el pago' })
    const opciones = within(grupo).getAllByRole('radio')
    expect(opciones.map((o) => o.textContent?.replace('✓ ', ''))).toEqual(['Efectivo', 'Bancolombia', 'Caja Social'])
    expect(opciones[0].getAttribute('aria-checked')).toBe('true')
    expect(opciones[1].getAttribute('aria-checked')).toBe('false')
    expect(get).toHaveBeenCalledWith('/cuentas-pago', { params: { para: 'pago_proveedor' } })
    expect(screen.queryByLabelText(/Nota/)).toBeNull()
  })

  it('la referencia solo aparece con una cuenta de banco', async () => {
    const usuario = abrir()
    const grupo = await screen.findByRole('radiogroup')
    expect(screen.queryByLabelText(/transferencia o comprobante/)).toBeNull()
    await usuario.click(within(grupo).getByRole('radio', { name: /Caja Social/ }))
    expect(screen.getByLabelText('N.º de transferencia o comprobante (opcional)')).toBeTruthy()
    await usuario.click(within(grupo).getByRole('radio', { name: /Efectivo/ }))
    expect(screen.queryByLabelText(/transferencia o comprobante/)).toBeNull()
  })

  it('sin cuentas habilitadas avisa y deja el botón deshabilitado', async () => {
    get.mockResolvedValue({ data: { data: [] } })
    abrir()
    expect(await screen.findByText(/No hay cuentas habilitadas para pagar a proveedores/)).toBeTruthy()
    expect((screen.getByRole('button', { name: 'Registrar' }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('el 422 de la cuenta se muestra bajo el grupo y se envía la cuenta elegida', async () => {
    const respuesta = { status: 422, statusText: '', headers: {}, config: {} as never, data: { message: 'x', errors: { cuenta_pago_id: ['Esa cuenta no se usa para pagar a proveedores. Elija una de la lista.'] } } }
    post.mockRejectedValue(new AxiosError('x', 'ERR_BAD_REQUEST', undefined, undefined, respuesta))
    const usuario = abrir()
    await screen.findByRole('radiogroup')
    await usuario.click(screen.getByRole('button', { name: 'Registrar' }))
    await waitFor(() => expect(post).toHaveBeenCalled())
    expect(post.mock.calls[0][1]).toMatchObject({ cuenta_pago_id: 1, ingreso_id: 9, valor: 500000 })
    expect(await screen.findByText('Esa cuenta no se usa para pagar a proveedores. Elija una de la lista.')).toBeTruthy()
  })
})

describe('S-110: casilla «Paga a proveedores» en Catálogos de caja', () => {
  it('solo aparece en cuentas de efectivo y banco y envía el cambio', async () => {
    get.mockImplementation(async (url: string) => {
      if (url === '/cuentas-pago') return { data: { data: [...HABILITADAS, cuenta(4, 'Nequi', 'billetera', false), cuenta(5, 'Datáfono', 'datafono', false)] } }
      return { data: { data: [] } }
    })
    put.mockResolvedValue({ data: {} })
    render(conConsultas(<CatalogosCaja />))
    const casillas = await screen.findAllByRole('checkbox', { name: /Paga a proveedores/ })
    expect(casillas).toHaveLength(3)
    expect(screen.queryByRole('checkbox', { name: /Nequi/ })).toBeNull()
    expect(screen.queryByRole('checkbox', { name: /Datáfono/ })).toBeNull()

    await userEvent.setup().click(screen.getByRole('checkbox', { name: 'Paga a proveedores: Caja Social' }))
    expect(put).toHaveBeenCalledWith('/cuentas-pago/3', { paga_proveedores: false })
  })
})
