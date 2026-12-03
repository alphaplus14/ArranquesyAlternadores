import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// S-148 (RF-26, S-76): «Recaudo de cartera SAS» es solo de facturas de Contapyme.
const http = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }))
vi.mock('../../../api/cliente', async (original) => ({ ...(await original<typeof import('../../../api/cliente')>()), api: http }))

import { DialogoRecaudo } from './DialogoRecaudo'

beforeEach(() => {
  http.get.mockReset(); http.post.mockReset()
  http.get.mockResolvedValue({ data: { data: [{ id: 1, nombre: 'Efectivo', tipo: 'efectivo', activa: true }] } })
  http.post.mockResolvedValue({ data: {} })
})

function montar() {
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><DialogoRecaudo fecha="2026-11-20" onCerrar={() => {}} onGuardado={() => {}} /></QueryClientProvider>)
  return userEvent.setup()
}

describe('S-148: DialogoRecaudo', () => {
  it('no tiene selector de tipo ni «Remisión»; el campo es «N.º de factura» y tiene el foco', async () => {
    montar()
    const numero = await screen.findByLabelText(/N\.º de factura/)
    expect(document.activeElement).toBe(numero)
    expect(screen.queryByLabelText(/Tipo de documento/)).toBeNull()
    expect(screen.queryByText(/Remisión/i)).toBeNull()
    expect(screen.queryByRole('option', { name: 'Remisión' })).toBeNull()
    expect(screen.getByText(/Documento: Factura de Contapyme/)).toBeTruthy()
  })

  it('N.º de factura y Cuenta de pago van en la misma fila, y la observación va debajo', async () => {
    montar()
    const numero = await screen.findByLabelText(/N\.º de factura/)
    const cuenta = screen.getByLabelText(/Cuenta de pago/)
    expect(numero.closest('.campos-dos')).toBe(cuenta.closest('.campos-dos'))
    const observacion = screen.getByLabelText(/Observación/)
    expect(numero.compareDocumentPosition(observacion) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('el payload envía tipo_documento = factura de forma explícita', async () => {
    const u = montar()
    await u.type(await screen.findByLabelText(/N\.º de factura/), ' 12345 ')
    await u.type(screen.getByLabelText(/Valor recaudado/), '150000')
    await u.click(screen.getByRole('button', { name: 'Registrar recaudo' }))
    expect(http.post).toHaveBeenCalledWith('/caja/dias/2026-11-20/recaudos', expect.objectContaining({ tipo_documento: 'factura', numero_documento: '12345', valor: 150000 }))
  })
})
