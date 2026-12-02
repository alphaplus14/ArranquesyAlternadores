import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Ingreso, IngresoItem } from '../../api/tipos'
import { AvisosProvider } from '../../componentes/Avisos'

const http = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() }))
vi.mock('../../api/cliente', async (original) => ({ ...(await original<typeof import('../../api/cliente')>()), api: http }))
vi.mock('../../auth/AuthProvider', () => ({
  useAuth: () => ({ usuario: { id: 1, name: 'P', usuario: 'p', rol: 'logistica', preferencias: {} }, tieneRol: () => true }),
}))

import IngresoDetalle from './IngresoDetalle'

// S-134 (RF-20, RF-28): el lector del ingreso también sugiere referencias del proveedor; el escaneo no cambia.
const CERO = {
  subtotal_bruto: '0.00', descuento_lineas: '0.00', subtotal_neto: '0.00', descuento_documento: '0.00', descuento_aplicado: '0.00', descuento_pendiente: '0.00',
  base_gravada: '0.00', base_sin_iva: '0.00', iva: '0.00', lineas_sin_iva: 0, total: '0.00', total_visible: '0.00', descuento_excede_subtotal: false,
}
const linea = (): IngresoItem => ({
  id: 11, referencia_id: 3, referencia: { codigo_referencia: 'ALT-10', descripcion: 'ALTERNADOR CORSA' }, cantidad: 1, costo_unitario: '100000.00',
  descuento_porcentaje: '0', iva_porcentaje: '19', neto: '100000.00', base: '100000.00', iva: '19000.00', cantidad_cubierta: 0,
}) as unknown as IngresoItem
const vacio = { id: 7, tipo: 'factura', estado: 'borrador', forma_pago: 'contado', proveedor_id: 1, proveedor: { id: 1, nombre: 'Proveedor Uno', asesor: null, plazo_dias: 30 }, numero_documento: '22512', fecha: '2026-11-01', vence_el: null, descuento_documento: '0', descuento_documento_porcentaje: null, total: null, confirmado_at: null, items: [], totales: CERO, factura: null, remisiones: [], diferencia_aceptada: false, diferencia_motivo: null } as unknown as Ingreso
const sugerencias = [
  { id: 3, codigo_referencia: 'ALT-10', calidad: 'fino', descripcion: 'ALTERNADOR CORSA', existencia: 4, proveedor_id: 1 },
  { id: 4, codigo_referencia: 'ALT-100', calidad: 'generico', descripcion: 'ALTERNADOR HILUX', existencia: 0, proveedor_id: 1 },
]

function montar() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <MemoryRouter initialEntries={['/logistica/ingresos/7']}>
      <QueryClientProvider client={qc}>
        <AvisosProvider>
          <Routes><Route path="/logistica/ingresos/:id" element={<IngresoDetalle />} /></Routes>
        </AvisosProvider>
      </QueryClientProvider>
    </MemoryRouter>,
  )
}
const lector = () => screen.findByLabelText('Lector de código de referencia') as Promise<HTMLInputElement>
const busquedas = () => http.get.mock.calls.filter(([url]) => url === '/referencias/buscar-proveedor')

function preparar(respuesta: unknown = sugerencias) {
  http.get.mockImplementation(async (url: string) => {
    if (url === '/referencias/buscar-proveedor') return { data: respuesta }
    if (url === '/proveedores') return { data: [{ id: 1, nombre: 'Proveedor Uno', nit: '1', asesor: null, plazo_dias: 30 }] }
    if (url === '/categorias') return { data: [{ id: 2, nombre: 'ARRANQUES', admite_codigo_universal: false, nombre_producto: null }] }
    if (url === '/referencias/coincidencias') return { data: [] }
    return { data: vacio }
  })
  http.post.mockResolvedValue({ data: { ...vacio, items: [linea()], item_escaneado_id: 11 } })
}

describe('S-134: el lector sugiere referencias del proveedor', () => {
  beforeEach(() => { Object.values(http).forEach((f) => f.mockReset()) })

  it('al escribir muestra código, calidad, descripción y existencia; flechas + Enter agregan con la referencia elegida', async () => {
    preparar()
    montar()
    const entrada = await lector()
    const u = userEvent.setup()
    await u.type(entrada, 'alt')
    const opciones = await screen.findAllByRole('option')
    expect(opciones).toHaveLength(2)
    expect(opciones[0].textContent).toMatch(/ALT-10.*Fino.*ALTERNADOR CORSA.*Exist\. 4/)
    expect(opciones[1].textContent).toMatch(/ALT-100.*Genérico.*ALTERNADOR HILUX.*Exist\. 0/)
    expect(busquedas()[0][1].params).toEqual({ proveedor_id: 1, q: 'alt' })
    expect(entrada.getAttribute('aria-expanded')).toBe('true')

    await u.keyboard('{ArrowDown}{ArrowDown}')
    expect(entrada.getAttribute('aria-activedescendant')).toBe(opciones[1].id)
    await u.keyboard('{Enter}')
    await waitFor(() => expect(http.post).toHaveBeenCalledWith('/ingresos/7/escanear', { codigo: 'ALT-100', referencia_id: 4, costo_unitario: undefined }))
    expect(entrada.value).toBe('')
    expect(screen.queryByRole('option')).toBeNull()
    expect(document.activeElement).toBe(entrada)
  })

  it('un clic en una sugerencia la agrega y el input conserva el foco', async () => {
    preparar()
    montar()
    const entrada = await lector()
    const u = userEvent.setup()
    await u.type(entrada, 'alt')
    await u.click((await screen.findAllByRole('option'))[0])
    await waitFor(() => expect(http.post).toHaveBeenCalledWith('/ingresos/7/escanear', expect.objectContaining({ codigo: 'ALT-10', referencia_id: 3 })))
    expect(document.activeElement).toBe(entrada)
  })

  it('Esc cierra la lista y deja el texto', async () => {
    preparar()
    montar()
    const entrada = await lector()
    const u = userEvent.setup()
    await u.type(entrada, 'alt')
    await screen.findAllByRole('option')
    await u.keyboard('{Escape}')
    expect(screen.queryByRole('option')).toBeNull()
    expect(entrada.value).toBe('alt')
    expect(http.post).not.toHaveBeenCalled()
  })

  it('no busca con menos de 2 caracteres', async () => {
    preparar()
    montar()
    const entrada = await lector()
    await userEvent.setup().type(entrada, 'a')
    await new Promise((r) => setTimeout(r, 400))
    expect(busquedas()).toHaveLength(0)
  })

  it('el escaneo no cambia: una ráfaga con Enter agrega el código tal cual, sin buscar ni abrir la lista', async () => {
    preparar()
    montar()
    const entrada = await lector()
    await userEvent.setup().type(entrada, 'ALT-10{Enter}')
    await waitFor(() => expect(http.post).toHaveBeenCalledWith('/ingresos/7/escanear', { codigo: 'ALT-10', referencia_id: undefined, costo_unitario: undefined }))
    await new Promise((r) => setTimeout(r, 400))
    expect(busquedas()).toHaveLength(0)
    expect(screen.queryByRole('option')).toBeNull()
  })

  it('con la lista abierta, Enter sin sugerencia marcada sigue siendo el lector de siempre', async () => {
    preparar()
    montar()
    const entrada = await lector()
    const u = userEvent.setup()
    await u.type(entrada, 'alt')
    await screen.findAllByRole('option')
    await u.keyboard('{Enter}')
    await waitFor(() => expect(http.post).toHaveBeenCalledWith('/ingresos/7/escanear', { codigo: 'alt', referencia_id: undefined, costo_unitario: undefined }))
    expect(screen.queryByRole('option')).toBeNull()
  })

  it('sin resultados: «Sin resultados de este proveedor» y «Crear referencia nueva» abre la creación con ese texto', async () => {
    preparar([])
    montar()
    const entrada = await lector()
    const u = userEvent.setup()
    await u.type(entrada, 'zzz')
    expect(await screen.findByText('Sin resultados de este proveedor', { selector: 'p:not(.solo-lector)' })).toBeTruthy()
    await u.click(screen.getByRole('option', { name: 'Crear referencia nueva' }))
    expect(await screen.findByRole('dialog')).toBeTruthy()
    expect(http.post).not.toHaveBeenCalled()
  })
})
