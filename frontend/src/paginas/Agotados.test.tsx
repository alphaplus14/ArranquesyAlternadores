import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// RF-08 / RF-22 / S-91: un solo select «Informe», filtros en una línea, filtro por producto (q) y
// estados vacíos distintos para «no hay» y «nada coincide».
const get = vi.hoisted(() => vi.fn())
vi.mock('../api/cliente', async (original) => {
  const real = await original<typeof import('../api/cliente')>()
  return { ...real, api: { ...real.api, get } }
})
vi.mock('../auth/AuthProvider', () => ({ useAuth: () => ({ tieneRol: () => true, usuario: { rol: 'logistica' } }) }))

import Agotados from './Agotados'

const vacia = { data: [], meta: { current_page: 1, last_page: 1, per_page: 50, total: 0 } }
const unaAgotada = {
  data: [{ id: 1, codigo_referencia: 'ARR-1', descripcion: 'ARRANQUE', proveedor: { id: 1, nombre: 'Prov Uno' }, categoria: { id: 1, nombre: 'Arranques' }, calidad: null, existencia: 0, codigo_universal: null }],
  meta: { current_page: 1, last_page: 1, per_page: 50, total: 1 },
}

function abrir(ruta = '/agotados') {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(<QueryClientProvider client={qc}><MemoryRouter initialEntries={[ruta]}><Agotados /></MemoryRouter></QueryClientProvider>)
}

const pedidos = (url: string) => get.mock.calls.filter((c) => c[0] === url)

beforeEach(() => {
  get.mockReset()
  get.mockImplementation(async (url: string) => {
    if (url === '/reportes/agotados') return { data: unaAgotada }
    if (url === '/reportes/bajo-minimo') return { data: vacia }
    return { data: [] }
  })
})

describe('Agotados y bajo mínimo', () => {
  it('lleva el select «Informe» (sin control segmentado) y la página de alto fijo con tabla llena', async () => {
    const { container } = abrir()
    await screen.findByText('ARR-1')
    expect(container.querySelector('.pagina-tabla-fija')).not.toBeNull()
    expect(container.querySelector('.tabla-viva.llena')).not.toBeNull()
    expect(container.querySelector('[role="radiogroup"]')).toBeNull()
    const informe = screen.getByLabelText('Informe') as HTMLSelectElement
    expect(Array.from(informe.options).map((o) => o.text)).toEqual(['Agotados', 'Bajo mínimo'])
    const etiquetas = Array.from(container.querySelectorAll('.barra-filtros .etiqueta-campo')).map((n) => n.textContent)
    expect(etiquetas).toEqual(['Informe', 'Proveedor', 'Categoría', 'Producto'])
  })

  it('cambiar a «Bajo mínimo» conserva ?vista= y pide el otro informe', async () => {
    abrir()
    await screen.findByText('ARR-1')
    await userEvent.setup().selectOptions(screen.getByLabelText('Informe'), 'bajo-minimo')
    await waitFor(() => expect(pedidos('/reportes/bajo-minimo').length).toBeGreaterThan(0))
  })

  it('el producto se envía como q solo con 2 o más caracteres, en los dos informes', async () => {
    abrir('/agotados?q=A')
    await screen.findByText('ARR-1')
    expect(pedidos('/reportes/agotados')[0][1].params.q).toBeUndefined()

    abrir('/agotados?q=ARR&vista=bajo-minimo')
    await waitFor(() => expect(pedidos('/reportes/bajo-minimo').length).toBeGreaterThan(0))
    expect(pedidos('/reportes/bajo-minimo')[0][1].params.q).toBe('ARR')
  })

  it('distingue «No hay agotados» de «Nada coincide con estos filtros»', async () => {
    get.mockImplementation(async (url: string) => (url === '/reportes/agotados' ? { data: vacia } : { data: [] }))
    abrir()
    expect(await screen.findByText('No hay agotados.')).toBeTruthy()
    abrir('/agotados?q=ZZZ')
    expect(await screen.findByText(/Nada coincide con estos filtros/)).toBeTruthy()
    expect(screen.getAllByRole('button', { name: 'Limpiar filtros' }).length).toBeGreaterThan(0)
  })
})

describe('Agotados: filtros activos', () => {
  it('un producto de 1 carácter no cuenta como filtro; con 2 sí', async () => {
    abrir('/agotados?q=A')
    await screen.findByText('ARR-1')
    expect(screen.queryByText(/filtro activo|filtros activos/)).toBeNull()
    abrir('/agotados?q=AR')
    expect(await screen.findByText('1 filtro activo')).toBeTruthy()
  })

  it('el buscador limita a 60 caracteres y pide «mín. 2 caracteres»', async () => {
    abrir()
    const campo = await screen.findByPlaceholderText(/mín\. 2 caracteres/) as HTMLInputElement
    expect(campo.maxLength).toBe(60)
  })
})
