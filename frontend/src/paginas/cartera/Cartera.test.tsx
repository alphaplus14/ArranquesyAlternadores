import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { describe, expect, it, vi } from 'vitest'
import Cartera from './Cartera'

vi.mock('../../api/cliente', () => ({
  api: { get: vi.fn(async () => ({ data: { data: [], current_page: 1, last_page: 1, total: 0, per_page: 25, totales: null, corte: '2026-11-28' } })) },
  mensajeError: () => 'error',
}))

// RF-15 (S-89): la barra de Cartera lleva etiqueta corta «Buscar», casillas comunes y su orden.
describe('Cartera: barra de filtros', () => {
  it('etiqueta «Buscar», detalle en el placeholder y orden Buscar, Período (con Desde y Hasta), Corte, casillas', () => {
    const { container } = render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <MemoryRouter><Cartera /></MemoryRouter>
      </QueryClientProvider>,
    )
    const barra = container.querySelector('.barra-filtros') as HTMLElement
    expect(barra.className).toContain('barra-lista')
    const buscador = screen.getByRole('searchbox', { name: 'Buscar' }) as HTMLInputElement
    expect(buscador.placeholder).toMatch(/factura de Contapyme/)

    const etiquetas = Array.from(barra.querySelectorAll('.etiqueta-campo, label.casilla')).map((n) => n.textContent?.trim())
    expect(etiquetas).toEqual(['Buscar', 'Período', 'Desde', 'Hasta', 'Corte al día', 'Solo con saldo', 'Solo vencidos'])
    expect(barra.querySelectorAll('label.casilla.barra-filtros-check').length).toBe(2)
  })
})
