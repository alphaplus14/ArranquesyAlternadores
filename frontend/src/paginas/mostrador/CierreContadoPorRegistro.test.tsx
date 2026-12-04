import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// RF-24 / RF-06 / RF-07 / S-157 (provisional): desde la vigencia del cuadre por registro, la venta de contado se cierra sin pagos.
const get = vi.hoisted(() => vi.fn())
vi.mock('../../api/cliente', async (original) => {
  const real = await original<typeof import('../../api/cliente')>()
  return { ...real, api: { ...real.api, get } }
})
vi.mock('../../componentes/Avisos', () => ({ useAviso: () => ({ mostrar: vi.fn(), limpiar: vi.fn() }), useAvisoTexto: () => vi.fn() }))

import DialogoCerrarVenta from './venta/DialogoCerrarVenta'
import { DialogoReverso } from './venta/DialogoReverso'
import type { Venta } from '../../api/tipos'

const venta = {
  id: 77, estado: 'abierta', forma_pago: 'contado', cliente: null, created_at: new Date().toISOString(), reversos: [], pagos: [],
  items: [{ id: 1, precio_unitario: '85000.00', reverso_id: null, unidad: { codigo_barras: 'A8000001', referencia_id: 4, referencia: { id: 4, codigo_referencia: 'RN-4410', descripcion: 'REGULADOR', proveedor: { nombre: 'Transpo' }, calidad: null } } }],
  totales: { subtotal: '85000.00', base: '71428.57', iva_incluido: '13571.43', iva_porcentajes: [19], total: '85000.00' },
} as unknown as Venta

const cuentas = [{ id: 1, nombre: 'Efectivo', tipo: 'efectivo', activa: true }, { id: 2, nombre: 'Bancolombia', tipo: 'banco', activa: true }]

function modo(activo: boolean) {
  get.mockImplementation(async (url: string) => {
    if (url === '/configuracion/cuadre-por-registro') return { data: { desde: activo ? '2026-12-10' : null, activo_hoy: activo, hoy: '2026-12-10' } }
    if (url === '/cuentas-pago') return { data: { data: cuentas } }
    return { data: [] }
  })
}
const envolver = (nodo: React.ReactNode) => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(<QueryClientProvider client={qc}>{nodo}</QueryClientProvider>)
}

beforeEach(() => get.mockReset())

describe('S-157: cerrar venta de contado', () => {
  it('desde la vigencia solo confirma el total: sin selector de cuentas ni pagos', async () => {
    modo(true)
    const cerrar = vi.fn()
    envolver(<DialogoCerrarVenta venta={venta} vieja={false} pendiente={false} onCerrarVenta={cerrar} onSeguir={() => {}} onVentaActualizada={() => {}} />)
    expect(await screen.findByTestId('cierre-sin-pagos', {}, { timeout: 5000 })).toBeTruthy()
    expect(screen.getByTestId('cierre-sin-pagos').textContent).toMatch(/85\.000/)
    expect(screen.queryByText(/Bancolombia/)).toBeNull() // ni cuentas ni pagos
    expect(screen.queryByText(/Efectivo/)).toBeNull()
    const boton = screen.getByRole('button', { name: 'Confirmar cierre' }) as HTMLButtonElement
    expect(boton.disabled).toBe(false)
    await userEvent.setup().click(boton)
    expect(cerrar).toHaveBeenCalledTimes(1)
    expect(cerrar).toHaveBeenCalledWith(undefined) // sin pagos
  })

  it('antes de la vigencia sigue pidiendo la forma de pago exacta', async () => {
    modo(false)
    const cerrar = vi.fn()
    envolver(<DialogoCerrarVenta venta={venta} vieja={false} pendiente={false} onCerrarVenta={cerrar} onSeguir={() => {}} onVentaActualizada={() => {}} />)
    expect((await screen.findAllByText(/Bancolombia/, {}, { timeout: 5000 })).length).toBeGreaterThan(0)
    expect(screen.queryByTestId('cierre-sin-pagos')).toBeNull()
  })
})

describe('S-157: aviso en la devolución de una venta de contado', () => {
  const pendiente = { tipo: 'devolucion' as const, item: venta.items[0] }

  it('con el cuadre por registro avisa que no mueve la caja y no manda a registrarla como gasto (S-160)', async () => {
    modo(true)
    envolver(<DialogoReverso ventaId={77} contadoCerrada pendiente={pendiente} onListo={() => {}} onCerrar={() => {}} />)
    const aviso = await screen.findByTestId('aviso-devolucion-caja', {}, { timeout: 5000 })
    expect(aviso.textContent).toContain('no mueve la caja')
    expect(aviso.textContent).not.toMatch(/egreso|Devolución a cliente|DEVOLUCION/)
  })

  it('sin la vigencia, o si la venta no es de contado cerrada, no muestra el aviso', async () => {
    modo(false)
    envolver(<DialogoReverso ventaId={77} contadoCerrada pendiente={pendiente} onListo={() => {}} onCerrar={() => {}} />)
    await waitFor(() => expect(get).toHaveBeenCalled())
    expect(screen.queryByTestId('aviso-devolucion-caja')).toBeNull()
  })
})
