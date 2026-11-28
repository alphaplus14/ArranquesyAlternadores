import { render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// S-71, S-80, S-91: con o sin producto elegido la ventana no hace scroll; solo la tabla de compras.
const get = vi.hoisted(() => vi.fn())
vi.mock('../../api/cliente', async (original) => {
  const real = await original<typeof import('../../api/cliente')>()
  return { ...real, api: { ...real.api, get } }
})

vi.mock('../../auth/AuthProvider', () => ({ useAuth: () => ({ tieneRol: () => true, usuario: { rol: 'logistica' } }) }))

import Costos from './Costos'

const fila = {
  linea_id: 1, fecha: '2026-11-01', ingreso_id: 22512, tipo: 'factura', numero_documento: '22512',
  proveedor: { id: 1, nombre: 'Proveedor Uno' }, referencia: { id: 7, codigo_referencia: 'ARR-12V-9D', calidad: null },
  cantidad: 2, costo_factura: '10000.00', descuento_porcentaje: '0.00', iva_porcentaje: '19.00',
  costo_neto: '10000.00', costo_con_iva: '11900.00', variacion: null, ultimo: true, anterior: false, sin_costo: false, corregida: false,
}
const lista = { data: [fila], meta: { current_page: 1, last_page: 1, per_page: 20, total: 1 }, producto: null, resumen: null }
const conProducto = {
  ...lista,
  producto: {
    tipo: 'referencia',
    referencia: { id: 7, codigo_referencia: 'ARR-12V-9D', descripcion: 'ARRANQUE', proveedor: { id: 1, nombre: 'Proveedor Uno' }, calidad: null, existencia: 3, precio_venta: '50000', activo: true, codigo_universal: null },
  },
}

beforeEach(() => {
  get.mockReset()
  get.mockImplementation(async (url: string, opciones?: { params?: { referencia_id?: string } }) => {
    if (url === '/costos') return { data: opciones?.params?.referencia_id ? conProducto : lista }
    if (url === '/categorias' || url === '/proveedores') return { data: [] }
    return { data: { data: [] } }
  })
})

function abrir(ruta: string) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(<QueryClientProvider client={qc}><MemoryRouter initialEntries={[ruta]}><Costos /></MemoryRouter></QueryClientProvider>)
}

describe('S-91: Costos por producto con página de alto fijo', () => {
  it('sin producto: el contenedor lleva pagina-tabla-fija y la tabla llena', async () => {
    const { container } = abrir('/costos')
    await screen.findByText('22512', { exact: false })
    expect(container.querySelector('.costos-pantalla')?.classList.contains('pagina-tabla-fija')).toBe(true)
    expect(container.querySelector('.tabla-viva')?.classList.contains('llena')).toBe(true)
  })

  it('con producto: también lleva pagina-tabla-fija y la tabla llena', async () => {
    const { container } = abrir('/costos?referencia=7')
    await screen.findByRole('heading', { name: 'ARR-12V-9D' })
    expect(container.querySelector('.costos-pantalla')?.classList.contains('pagina-tabla-fija')).toBe(true)
    expect(container.querySelector('.tabla-viva')?.classList.contains('llena')).toBe(true)
  })
})
