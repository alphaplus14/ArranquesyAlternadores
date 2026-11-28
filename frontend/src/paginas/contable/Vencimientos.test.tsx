import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// RF-30 / S-89 / S-91: totales en un Resumen plegable, filtros en una fila con selects y solo la tabla con scroll.
const get = vi.hoisted(() => vi.fn())
vi.mock('../../api/cliente', async (original) => {
  const real = await original<typeof import('../../api/cliente')>()
  return { ...real, api: { ...real.api, get } }
})
vi.mock('../../auth/AuthProvider', () => ({ useAuth: () => ({ tieneRol: () => true, usuario: { rol: 'contable' } }) }))

import Vencimientos from './Vencimientos'

const respuesta = {
  data: [{
    tipo: 'por_pagar', documento_id: 5, documento: 'Factura 100', titular: { id: 3, nombre: 'Proveedor Uno' },
    vence_el: '2026-11-20', valor: '100000', abonado: '0', pendiente: '100000', estado: 'vencida', dias_vencido: 8, dias_para_vencer: null,
  }],
  meta: { current_page: 1, last_page: 1, per_page: 50, total: 1 },
  aviso_dias: 7,
  totales: {
    vencidas: { cantidad: 1, pendiente: '100000' }, por_vencer: { cantidad: 0, pendiente: '0' }, todas: { cantidad: 1, pendiente: '100000' },
  },
}

beforeEach(() => {
  get.mockReset()
  get.mockResolvedValue({ data: respuesta })
})

function abrir(ruta = '/contable/vencimientos') {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(<QueryClientProvider client={qc}><MemoryRouter initialEntries={[ruta]}><Vencimientos /></MemoryRouter></QueryClientProvider>)
}

describe('Vencimientos', () => {
  it('muestra los totales en un Resumen plegable y la página de alto fijo', async () => {
    const { container } = abrir()
    await screen.findByText('Proveedor Uno')
    expect(container.querySelector('.pagina-compacta.pagina-tabla-fija')).not.toBeNull()
    const boton = screen.getByRole('button', { name: /Resumen/ })
    expect(boton.getAttribute('aria-expanded')).toBe('false')
    expect(container.querySelector('.medidas')).toBeNull()
    await userEvent.setup().click(boton)
    expect(container.querySelectorAll('.medidas .medida').length).toBe(3)
  })

  it('los filtros son una sola fila con selects en el orden Buscar, Tipo, Estado, Vence desde, hasta, Orden', async () => {
    const { container } = abrir()
    await screen.findByText('Proveedor Uno')
    expect(container.querySelector('[role="radiogroup"]')).toBeNull()
    const etiquetas = Array.from(container.querySelectorAll('.barra-filtros .etiqueta-campo')).map((n) => n.textContent)
    expect(etiquetas).toEqual(['Buscar', 'Tipo', 'Estado', 'Vence desde', 'Vence hasta', 'Orden'])
    expect(container.querySelector('.barra-filtros')?.className).toContain('barra-lista')
    expect(container.querySelector('.tabla-viva.llena')).not.toBeNull()
  })

  it('mantiene los parámetros de la URL: tipo y estado salen como tipo= y estado= en la consulta', async () => {
    abrir()
    await screen.findByText('Proveedor Uno')
    const usuario = userEvent.setup()
    await usuario.selectOptions(screen.getByLabelText('Tipo'), 'por_pagar')
    await usuario.selectOptions(screen.getByLabelText('Estado'), 'vencidas')
    await waitFor(() => {
      const ultima = get.mock.calls[get.mock.calls.length - 1][1].params
      expect(ultima.tipo).toBe('por_pagar')
      expect(ultima.estado).toBe('vencidas')
    })
  })
})
