import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// RF-02: presentación de la tabla de Inventario (filas, acciones, encabezado). No cambia datos ni permisos.
const get = vi.hoisted(() => vi.fn())
const post = vi.hoisted(() => vi.fn())
const rol = vi.hoisted(() => ({ actual: 'logistica' as 'admin' | 'logistica' | 'mostrador' }))
vi.mock('../api/cliente', async (original) => {
  const real = await original<typeof import('../api/cliente')>()
  return { ...real, api: { ...real.api, get, post } }
})
vi.mock('../auth/AuthProvider', () => ({
  useAuth: () => ({
    usuario: { rol: rol.actual, id: 1, name: 'Prueba' },
    tieneRol: (r: string) => rol.actual === 'admin' || rol.actual === r,
  }),
}))

import Productos from './Productos'

const base = {
  tipo: 'referencia', descripcion: 'ARRANQUE 12V', precio_venta: '250000.00', iva_venta_porcentaje: '19.00',
  existencia: 3, activo: true, proveedor_id: 1, categoria_id: 2, codigo_universal_id: null,
  proveedor: { id: 1, nombre: 'Aurora' }, categoria: { id: 2, nombre: 'Arranque' },
}
const conBarras = { ...base, id: 1, codigo_referencia: 'ARR-12V', calidad: 'fino', codigo_fabricante: '7701234567890' }
const sinBarras = { ...base, id: 2, codigo_referencia: 'ARR-24V', calidad: null, codigo_fabricante: null }
const inactiva = { ...base, id: 3, codigo_referencia: 'ARR-VIEJO', calidad: null, codigo_fabricante: null, activo: false }
const pagina = (data: unknown[]) => ({ data: { data, current_page: 1, last_page: 1, per_page: 100, total: data.length, from: 1, to: data.length } })

class ResizeObserverFalso { observe() {} unobserve() {} disconnect() {} }
vi.stubGlobal('ResizeObserver', ResizeObserverFalso)

beforeEach(() => {
  rol.actual = 'logistica'
  get.mockReset()
  post.mockReset()
  post.mockResolvedValue({ data: {} })
  get.mockImplementation(async (url: string) => {
    if (url === '/inventario') return pagina([conBarras, sinBarras, inactiva])
    if (url === '/inventario/resumen') return { data: { referencias: 3, unidades: 9, agotados: 0 } }
    return { data: [] }
  })
  localStorage.clear()
})

async function montar() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(<MemoryRouter><QueryClientProvider client={qc}><Productos /></QueryClientProvider></MemoryRouter>)
  await screen.findByText('ARR-12V')
}
const fila = (codigo: string) => screen.getByText(codigo).closest('[role="row"]') as HTMLElement

describe('Inventario: filas (RF-02)', () => {
  it('la etiqueta de calidad va en la misma línea que el código; el código de barras, en la siguiente', async () => {
    await montar()
    const linea = screen.getByText('ARR-12V').parentElement as HTMLElement
    expect(linea.className).toBe('referencia-linea')
    expect(within(linea).getByText('Fino')).toBeTruthy()
    expect(within(linea).queryByText(/7701234567890/)).toBeNull()
    expect(linea.nextElementSibling?.textContent).toContain('7701234567890')
  })

  it('la fila con y sin segunda línea tiene la misma altura', async () => {
    await montar()
    expect(fila('ARR-12V').querySelector('.codigo-barras')).not.toBeNull()
    expect(fila('ARR-24V').querySelector('.codigo-barras')).toBeNull()
    expect(fila('ARR-12V').style.height).toBe('60px')
    expect(fila('ARR-24V').style.height).toBe('60px')
  })

  it('el encabezado dice «Precio» y su tooltip «IVA incluido»', async () => {
    await montar()
    expect(screen.getByRole('columnheader', { name: 'Precio' }).getAttribute('title')).toBe('IVA incluido')
  })
})
