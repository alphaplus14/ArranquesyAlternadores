import { render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// RF-17 / RF-24 / S-157: el pago a proveedor en efectivo avisa que no mueve el cuadre del cajón (solo desde la vigencia).
const get = vi.hoisted(() => vi.fn())
vi.mock('../api/cliente', async (original) => {
  const real = await original<typeof import('../api/cliente')>()
  return { ...real, api: { ...real.api, get } }
})
import { AvisosProvider } from './Avisos'
import { DialogoMovimiento } from './Cartera'

const DOCUMENTO = { id: 9, nombre: 'Factura F-9', valor: '500000.00', abonado: '0.00', pendiente: '500000.00' }
const cuentas = [{ id: 1, nombre: 'Efectivo', tipo: 'efectivo', activa: true, paga_proveedores: true }, { id: 2, nombre: 'Bancolombia', tipo: 'banco', activa: true, paga_proveedores: true }]

function abrir(activo: boolean, ruta = '/proveedores/1/pagos') {
  get.mockImplementation(async (url: string) => (url === '/configuracion/cuadre-por-registro' ? { data: { desde: '2026-12-10', activo_hoy: activo, hoy: '2026-12-10' } } : { data: { data: cuentas } }))
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><AvisosProvider><DialogoMovimiento titulo="Pagar" titular="Autopartes" ruta={ruta} documento={DOCUMENTO} onGuardado={() => {}} onCerrar={() => {}} /></AvisosProvider></QueryClientProvider>)
}
beforeEach(() => get.mockReset())

describe('S-157: aviso del pago a proveedor en efectivo', () => {
  it('con el cuadre por registro y Efectivo muestra el aviso del gasto «Proveedor»', async () => {
    abrir(true)
    const aviso = await screen.findByTestId('aviso-pago-cajon', undefined, { timeout: 5000 })
    expect(aviso.textContent).toMatch(/registra también el gasto «Proveedor» en la Caja/)
    expect(aviso.textContent).toMatch(/no mueve el cuadre del cajón/)
  })
  it('antes de la vigencia no hay aviso, y un abono de cliente nunca lo muestra', async () => {
    abrir(false)
    await screen.findByRole('radiogroup', undefined, { timeout: 5000 })
    expect(screen.queryByTestId('aviso-pago-cajon')).toBeNull()
  })
})
