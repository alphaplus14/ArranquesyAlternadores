import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// RF-07 / RF-11 / S-152: quitar un ítem de una venta ABIERTA se confirma en la misma fila, sin modal ni motivo.
const get = vi.hoisted(() => vi.fn())
const post = vi.hoisted(() => vi.fn())
const mostrar = vi.hoisted(() => vi.fn())
vi.mock('../../api/cliente', async (original) => {
  const real = await original<typeof import('../../api/cliente')>()
  return { ...real, api: { ...real.api, get, post } }
})
vi.mock('../../auth/AuthProvider', () => ({
  useAuth: () => ({ usuario: { id: 2, name: 'Caja', rol: 'mostrador' }, tieneRol: (...r: string[]) => r.includes('mostrador') }),
}))
vi.mock('../../componentes/Avisos', () => ({ useAviso: () => ({ mostrar, limpiar: vi.fn() }), useAvisoTexto: () => vi.fn() }))

import Venta from './Venta'

const item = (id: number, codigo: string, descripcion: string) => ({
  id, precio_unitario: '100000.00', iva_porcentaje: '19.00', metodo_captura: 'escaneado', origen_codigo: null, created_at: new Date().toISOString(),
  usuario: { id: 2, name: 'Caja' }, reverso_id: null,
  unidad: { id: id * 10, codigo_barras: `A800000${id}`, estado: 'vendida', referencia: { id, codigo_referencia: codigo, descripcion, calidad: null, proveedor: { id: 1, nombre: 'Prov' } } },
})
const venta = () => ({
  id: 7, estado: 'abierta', forma_pago: 'contado', cliente: null, factura_contapyme: null, usuario: { id: 2, name: 'Caja' }, created_at: new Date().toISOString(),
  cerrada_at: null, vence_el: null, reversos: [], pagos: [],
  items: [item(1, 'RN-4410', 'REGULADOR MAZDA 3'), item(2, 'RN-5520', 'ALTERNADOR CHEVROLET')],
  totales: { subtotal: '200000.00', base_gravada: '0.00', base_sin_iva: '0.00', iva: '0.00', total: '200000.00' },
})

function montar() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(<MemoryRouter><QueryClientProvider client={qc}><Venta /></QueryClientProvider></MemoryRouter>)
}

beforeEach(() => {
  vi.stubGlobal('matchMedia', (q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }))
  get.mockReset(); post.mockReset(); mostrar.mockReset()
  get.mockImplementation(async (url: string, cfg?: { params?: { estado?: string } }) => {
    if (url === '/ventas') {
      const abiertas = [{ id: 7, forma_pago: 'contado', cliente: null, factura_contapyme: null, created_at: new Date().toISOString(), usuario: { id: 2, name: 'Caja' }, items_count: 2, total: '200000.00' }]
      return { data: { data: cfg?.params?.estado === 'abierta' ? abiertas : [], current_page: 1, last_page: 1, per_page: 15, total: 0, from: null, to: null } }
    }
    return url === '/ventas/7' ? { data: venta() } : { data: [] }
  })
  post.mockResolvedValue({ data: { ...venta(), items: [{ ...item(1, 'RN-4410', 'REGULADOR MAZDA 3'), reverso_id: 99 }, item(2, 'RN-5520', 'ALTERNADOR CHEVROLET')], reversos: [{ id: 99, tipo: 'anulacion', motivo: 'Corrección de captura', es_correccion_captura: true, valor: null, created_at: new Date().toISOString(), usuario: { id: 2, name: 'Caja' }, venta_item_ids: [1] }] } })
})
afterEach(() => vi.useRealTimers())

describe('S-152: quitar un ítem de una venta abierta en dos pasos', () => {
  it('el primer clic no abre modal ni pide motivo: pregunta en la fila con código y nombre', async () => {
    montar()
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Quitar · RN-4410' }, { timeout: 5000 }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.queryByLabelText(/motivo/i)).toBeNull()
    const grupo = screen.getByRole('group', { name: '¿Quitar RN-4410 REGULADOR MAZDA 3?' })
    expect(grupo.textContent).toContain('RN-4410')
    expect(grupo.textContent).toContain('REGULADOR MAZDA 3')
    expect(post).not.toHaveBeenCalled()
  })

  it('«Sí» registra la anulación del ítem sin motivo, avisa «Ítem quitado» y la fila queda reversada', async () => {
    montar()
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Quitar · RN-4410' }, { timeout: 5000 }))
    await user.click(screen.getByRole('button', { name: 'Sí' }))
    await waitFor(() => expect(post).toHaveBeenCalledWith('/ventas/7/reversos', { tipo: 'anulacion', venta_item_id: 1 }))
    await waitFor(() => expect(mostrar).toHaveBeenCalledWith('ok', 'Ítem quitado'))
    expect(screen.queryByRole('group', { name: /¿Quitar/ })).toBeNull()
  })

  it('«No» y Escape cancelan sin llamar al servidor', async () => {
    montar()
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Quitar · RN-4410' }, { timeout: 5000 }))
    await user.click(screen.getByRole('button', { name: 'No' }))
    expect(screen.queryByRole('group', { name: /¿Quitar/ })).toBeNull()

    await user.click(screen.getByRole('button', { name: 'Quitar · RN-4410' }))
    fireEvent.keyDown(screen.getByRole('group', { name: /¿Quitar/ }), { key: 'Escape' })
    expect(screen.queryByRole('group', { name: /¿Quitar/ })).toBeNull()
    expect(post).not.toHaveBeenCalled()
  })

  it('solo una fila en confirmación a la vez: pedir la segunda cancela la primera', async () => {
    montar()
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Quitar · RN-4410' }, { timeout: 5000 }))
    await user.click(screen.getByRole('button', { name: 'Quitar · RN-5520' }))
    expect(screen.getAllByRole('group', { name: /¿Quitar/ })).toHaveLength(1)
    expect(screen.getByRole('group', { name: '¿Quitar RN-5520 ALTERNADOR CHEVROLET?' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Quitar · RN-4410' })).toBeTruthy()
  })

  it('se cancela sola a los 4 s', async () => {
    montar()
    const user = userEvent.setup()
    const espia = vi.spyOn(globalThis, 'setTimeout')
    await user.click(await screen.findByRole('button', { name: 'Quitar · RN-4410' }, { timeout: 5000 }))
    expect(screen.getByRole('group', { name: /¿Quitar/ })).toBeTruthy()
    const llamada = espia.mock.calls.find((c) => c[1] === 4000)
    expect(llamada).toBeTruthy() // el plazo es de 4 s
    act(() => { (llamada![0] as () => void)() })
    expect(screen.queryByRole('group', { name: /¿Quitar/ })).toBeNull()
    expect(post).not.toHaveBeenCalled()
    espia.mockRestore()
  })

  it('el foco pasa a «Sí» al preguntar y, al cancelar con Escape, lo recupera el lector', async () => {
    montar()
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Quitar · RN-4410' }, { timeout: 5000 }))
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Sí' }))
    await user.keyboard('{Escape}')
    await waitFor(() => expect((document.activeElement as HTMLElement).className).toContain('escaner'))
  })
})
