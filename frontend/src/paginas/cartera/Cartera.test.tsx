import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { api } from '../../api/cliente'
import Cartera from './Cartera'

vi.mock('../../api/cliente', () => ({
  api: { get: vi.fn(async () => ({ data: { data: [], current_page: 1, last_page: 1, total: 0, per_page: 25, totales: null, corte: '2026-11-28' } })) },
  mensajeError: () => 'error',
}))

const montar = (ruta = '/') => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <MemoryRouter initialEntries={[ruta]}><Cartera /></MemoryRouter>
  </QueryClientProvider>,
)
const llamadas = () => vi.mocked(api.get).mock.calls.filter(([url]) => url === '/cartera').map(([, c]) => (c as { params: Record<string, unknown> }).params)

// RF-15 (S-89): la barra de Cartera lleva etiqueta corta «Buscar», casillas comunes y su orden.
describe('Cartera: barra de filtros', () => {
  it('etiqueta «Buscar», detalle en el placeholder y orden Buscar, Período (con Desde y Hasta), casillas; sin «Corte al día»', () => {
    const { container } = montar()
    const barra = container.querySelector('.barra-filtros') as HTMLElement
    expect(barra.className).toContain('barra-lista')
    const buscador = screen.getByRole('searchbox', { name: 'Buscar' }) as HTMLInputElement
    expect(buscador.placeholder).toMatch(/factura de Contapyme/)

    const etiquetas = Array.from(barra.querySelectorAll('.etiqueta-campo, label.casilla')).map((n) => n.textContent?.trim())
    expect(etiquetas).toEqual(['Buscar', 'Período', 'Desde', 'Hasta', 'Solo con saldo', 'Solo vencidos'])
    expect(barra.querySelectorAll('label.casilla.barra-filtros-check').length).toBe(2)
  })
})

// RF-15, RF-18: el período arranca en el mes actual (Bogotá), editable, y sin «Corte al día».
describe('Cartera: período del mes por defecto', () => {
  beforeEach(() => {
    vi.mocked(api.get).mockClear()
    // 30 nov 2026 22:30 en Bogotá (UTC-5) = 1 dic 03:30 UTC: el mes sigue siendo noviembre.
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-01T03:30:00Z'))
  })
  afterEach(() => vi.useRealTimers())

  it('la primera consulta ya lleva el mes completo, en una sola petición y sin «corte»', async () => {
    montar()
    await waitFor(() => expect(llamadas().length).toBeGreaterThan(0))
    await new Promise((r) => setTimeout(r, 50))
    const todas = llamadas()
    expect(todas).toHaveLength(1)
    expect(todas[0]).toMatchObject({ desde: '2026-11-01', hasta: '2026-11-30' })
    expect(todas[0]).not.toHaveProperty('corte')
    expect((screen.getByLabelText('Período') as HTMLSelectElement).value).toBe('personalizado')
    expect((screen.getByLabelText('Desde') as HTMLInputElement).value).toBe('2026-11-01')
    expect((screen.getByLabelText('Hasta') as HTMLInputElement).value).toBe('2026-11-30')
  })

  it('si el usuario vacía las fechas se respeta: no vuelve a poner el mes', async () => {
    montar()
    await waitFor(() => expect(llamadas().length).toBeGreaterThan(0))
    fireEvent.change(screen.getByLabelText('Desde'), { target: { value: '' } })
    fireEvent.change(screen.getByLabelText('Hasta'), { target: { value: '' } })
    await waitFor(() => {
      const ultima = llamadas().at(-1)!
      expect(ultima.desde).toBeUndefined()
      expect(ultima.hasta).toBeUndefined()
    })
    expect((screen.getByLabelText('Desde') as HTMLInputElement).value).toBe('')
    expect((screen.getByLabelText('Hasta') as HTMLInputElement).value).toBe('')
  })

  it('al volver con las fechas vacías en la URL (?desde=&hasta=) tampoco se repone el mes', async () => {
    montar('/?desde=&hasta=')
    await waitFor(() => expect(llamadas().length).toBeGreaterThan(0))
    expect(llamadas()[0].desde).toBeUndefined()
    expect(llamadas()[0].hasta).toBeUndefined()
  })
})
