import { render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import userEvent from '@testing-library/user-event'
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

// RF-32, S-71, S-124: «Regresar» en Costos por producto.
function Ubicacion() {
  const l = useLocation()
  return <p data-testid="ubicacion">{l.pathname + l.search}</p>
}
function abrirEn(entradas: string[], indice: number) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={entradas} initialIndex={indice}>
        <Routes>
          <Route path="/consulta/costos" element={<><Costos /><Ubicacion /></>} />
          <Route path="/productos" element={<p>Inventario</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

describe('RF-32, S-124: Regresar en Costos por producto', () => {
  it('lista: sin historial interno no muestra el botón', async () => {
    abrirEn(['/consulta/costos'], 0)
    await screen.findByText('22512', { exact: false })
    expect(screen.queryByRole('button', { name: /Regresar/ })).toBeNull()
  })

  it('lista: con historial interno se muestra en la misma fila del buscador y vuelve atrás', async () => {
    const { container } = abrirEn(['/productos', '/consulta/costos'], 1)
    const boton = await screen.findByRole('button', { name: /Regresar/ })
    expect(boton.parentElement?.classList.contains('costos-barra')).toBe(true)
    expect(container.querySelector('.costos-barra input.escaner')).not.toBeNull()
    await userEvent.click(boton)
    expect(await screen.findByText('Inventario')).toBeTruthy()
  })

  it('historial de un producto: siempre se muestra y, con historial, vuelve a la lista con sus filtros', async () => {
    abrirEn(['/consulta/costos?proveedor=1&desde=2026-11-01', '/consulta/costos?referencia=7'], 1)
    await userEvent.click(await screen.findByRole('button', { name: /Regresar/ }))
    expect((await screen.findByTestId('ubicacion')).textContent).toBe('/consulta/costos?proveedor=1&desde=2026-11-01')
  })

  it('historial de un producto: sin historial interno va a la lista de costos', async () => {
    abrirEn(['/consulta/costos?referencia=7'], 0)
    await userEvent.click(await screen.findByRole('button', { name: /Regresar/ }))
    expect((await screen.findByTestId('ubicacion')).textContent).toBe('/consulta/costos')
  })
})

describe('Costos: jerarquía de la tabla', () => {
  it('«Corregida» va en la misma línea que el documento del proveedor', async () => {
    get.mockImplementation(async (url: string) => (url === '/costos' ? { data: { ...lista, data: [{ ...fila, corregida: true, cubre_remisiones: [] }] } } : url === '/categorias' || url === '/proveedores' ? { data: [] } : { data: { data: [] } }))
    abrir('/costos')
    const linea = (await screen.findByText('Factura 22512')).parentElement!
    expect(linea.className).toBe('costos-linea')
    expect(linea.textContent).toBe('Factura 22512Último' + 'Corregida')
  })

  it('«Desde – hasta» es un solo control que escribe los mismos parámetros', async () => {
    abrir('/costos?desde=2026-11-01')
    const grupo = await screen.findByRole('group', { name: 'Período' })
    const [desde, hasta] = Array.from(grupo.querySelectorAll('input'))
    expect([desde.getAttribute('aria-label'), desde.value, hasta.getAttribute('aria-label')]).toEqual(['Desde', '2026-11-01', 'Hasta'])
  })
})
