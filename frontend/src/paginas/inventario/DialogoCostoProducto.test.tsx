import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Referencia } from '../../api/tipos'

// S-120: el mostrador abre el detalle de costo en solo lectura.
const get = vi.hoisted(() => vi.fn())
vi.mock('../../api/cliente', async (original) => {
  const real = await original<typeof import('../../api/cliente')>()
  return { ...real, api: { ...real.api, get } }
})

import { CeldaUltimoCosto } from './CeldaUltimoCosto'

const compra = (valor: string, fecha: string, doc: string, descuento = '0.00') => ({
  valor, costo_factura: valor, descuento_porcentaje: descuento, proveedor: 'Proveedor Uno', fecha, tipo: 'factura', numero_documento: doc,
})
const ref = { id: 7, codigo_referencia: 'ARR-1', ultimo_costo: { valor: '110000.00' } } as unknown as Referencia

function abrir(r: Referencia, conEnlace = false) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(<QueryClientProvider client={qc}><MemoryRouter><CeldaUltimoCosto r={r} conEnlace={conEnlace} /></MemoryRouter></QueryClientProvider>)
  return userEvent.setup()
}

beforeEach(() => get.mockReset())

describe('S-120: detalle de costo para el mostrador', () => {
  it('muestra último y anterior con proveedor, fecha, documento, descuento y variación, sin enlaces', async () => {
    get.mockResolvedValue({ data: { referencia_id: 7, ultimo: compra('110000.00', '2026-11-01', 'F-2', '5.00'), anterior: compra('100000.00', '2026-10-01', 'F-1'), variacion: { valor: '10000.00', porcentaje: '10.0' } } })
    const u = abrir(ref)
    await u.click(screen.getByRole('button', { name: /detalle del costo de ARR-1/ }))
    expect(await screen.findByText('Factura F-2')).toBeTruthy()
    expect(screen.getByText('Factura F-1')).toBeTruthy()
    expect(screen.getByText('Descuento aplicado')).toBeTruthy()
    expect(screen.getByText(/\+10 %/)).toBeTruthy()
    expect(get).toHaveBeenCalledWith('/referencias/7/costo')
    expect(screen.queryByRole('link')).toBeNull()
  })

  it('con una sola compra dice «Sin costo anterior»', async () => {
    get.mockResolvedValue({ data: { referencia_id: 7, ultimo: compra('110000.00', '2026-11-01', 'F-2'), anterior: null, variacion: null } })
    const u = abrir(ref)
    await u.click(screen.getByRole('button', { name: /detalle del costo/ }))
    expect(await screen.findByText('Sin costo anterior')).toBeTruthy()
  })

  it('sin compras no hay botón: queda el guion', () => {
    abrir({ ...ref, ultimo_costo: null })
    expect(screen.queryByRole('button')).toBeNull()
    expect(screen.getByText('—')).toBeTruthy()
  })

  it('logística conserva el enlace al historial de costos', () => {
    abrir(ref, true)
    expect(screen.getByRole('link').getAttribute('href')).toContain('referencia=7')
    expect(screen.queryByRole('button')).toBeNull()
  })
})
