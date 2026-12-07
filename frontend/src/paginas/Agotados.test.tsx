import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// RF-08 / RF-22 / S-91 / S-118: control segmentado «Informe», filtros en una línea, filtro por producto (q) y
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
  it('el informe es un control segmentado «Agotados» / «Bajo mínimo» con la opción activa marcada, y la página es de alto fijo', async () => {
    const { container } = abrir()
    await screen.findByText('ARR-1')
    expect(container.querySelector('.pagina-tabla-fija')).not.toBeNull()
    expect(container.querySelector('.tabla-viva.llena')).not.toBeNull()
    const grupo = screen.getByRole('radiogroup', { name: 'Informe' })
    const opciones = Array.from(grupo.querySelectorAll('[role="radio"]'))
    expect(opciones.map((o) => (o.textContent ?? '').replace('✓', '').trim())).toEqual(['Agotados', 'Bajo mínimo'])
    expect(opciones.map((o) => o.getAttribute('aria-checked'))).toEqual(['true', 'false'])
    const etiquetas = Array.from(container.querySelectorAll('.barra-filtros .etiqueta-campo')).map((n) => n.textContent)
    expect(etiquetas).toEqual(['Informe', 'Proveedor', 'Categoría', 'Producto'])
  })

  it('elegir «Bajo mínimo» cambia título, resumen y tabla, pide el otro informe y se maneja con teclado', async () => {
    abrir()
    await screen.findByText('ARR-1')
    expect(screen.getByRole('heading', { level: 1, name: 'Agotados' })).toBeTruthy()
    const u = userEvent.setup()
    screen.getByRole('radio', { name: /Agotados/ }).focus()
    await u.keyboard('{ArrowRight}')
    await waitFor(() => expect(pedidos('/reportes/bajo-minimo').length).toBeGreaterThan(0))
    expect(screen.getByRole('heading', { level: 1, name: 'Bajo mínimo' })).toBeTruthy()
    expect(screen.getByRole('radio', { name: /Bajo mínimo/ }).getAttribute('aria-checked')).toBe('true')
    await u.click(screen.getByRole('radio', { name: /Agotados/ }))
    expect(await screen.findByText('ARR-1')).toBeTruthy()
  })

  it('al cambiar de informe se conservan proveedor, categoría y producto', async () => {
    abrir('/agotados?proveedor=3&categoria=2&q=ARR')
    await waitFor(() => expect(pedidos('/reportes/agotados').length).toBeGreaterThan(0))
    await userEvent.setup().click(screen.getByRole('radio', { name: /Bajo mínimo/ }))
    await waitFor(() => expect(pedidos('/reportes/bajo-minimo').length).toBeGreaterThan(0))
    expect(pedidos('/reportes/bajo-minimo')[0][1].params).toMatchObject({ proveedor_id: '3', categoria_id: '2', q: 'ARR' })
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

describe('S-47: universal con existencia en otras referencias', () => {
  const conUniversal = {
    ...unaAgotada,
    data: [
      { ...unaAgotada.data[0], codigo_universal: { id: 9, codigo: 'IM209' }, universal_existencia: 2 },
      { ...unaAgotada.data[0], id: 2, codigo_referencia: 'ARR-2', codigo_universal: { id: 8, codigo: 'IM100' }, universal_existencia: 0 },
    ],
  }

  it('se marca (no se oculta) con una insignia corta en la columna «Universal» y el texto completo accesible', async () => {
    get.mockImplementation(async (url: string) => (url === '/reportes/agotados' ? { data: conUniversal } : { data: [] }))
    abrir()
    await screen.findByText('ARR-1')
    expect(screen.getByRole('columnheader', { name: 'Universal' })).toBeTruthy()
    const corto = screen.getByText('2 en otras refs.')
    const insignia = corto.parentElement!
    expect(insignia.className).toContain('insignia por-vencer')
    expect(insignia.getAttribute('title')).toBe('Universal IM209: 2 en otras referencias')
    expect(insignia.querySelector('svg[data-icono="info"]')).not.toBeNull()
    expect(screen.getByText('Universal IM209: 2 en otras referencias').className).toBe('solo-lector')
    expect(corto.closest('td')!.className).toBe('col-universal')
    // Sin existencia en otras referencias no hay marca, y la agotada sigue en la lista.
    expect(screen.getByText('ARR-2').closest('tr')!.querySelector('.insignia')).toBeNull()
  })
})
