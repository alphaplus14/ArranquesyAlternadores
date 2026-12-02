import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { useState } from 'react'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { useListaPaginada } from './useListaPaginada'
import { usePaginaUrl } from './usePaginaUrl'

// S-124: la página de un listado vive en la URL; al volver de un detalle (o con «atrás») reaparece la misma página,
// y cambiar un filtro la vuelve a la primera.
const traer = vi.fn()

function Prueba() {
  const [filtro, setFiltro] = useState('a')
  const paginaUrl = usePaginaUrl('page')
  const { irA, pagina } = useListaPaginada<{ id: number }>({
    clave: ['prueba-url', filtro],
    filtros: [filtro],
    paginaUrl,
    porPagina: { defecto: 10 },
    traer: async (n, porPagina) => {
      traer(n, porPagina)
      return { data: [{ id: n }], current_page: n, last_page: 9, per_page: porPagina, total: 90, from: 1, to: 1 }
    },
  })
  const l = useLocation()
  return (
    <>
      <p data-testid="pagina">{pagina}</p>
      <p data-testid="url">{l.pathname}{l.search}</p>
      <button type="button" onClick={() => irA(3)}>ir a 3</button>
      <button type="button" onClick={() => setFiltro('b')}>otro filtro</button>
    </>
  )
}

function montar(url: string) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(<MemoryRouter initialEntries={[url]}><QueryClientProvider client={qc}><Prueba /></QueryClientProvider></MemoryRouter>)
}

describe('useListaPaginada con la página en la URL', () => {
  it('arranca en la página de la URL y la consulta (volver de un detalle)', async () => {
    traer.mockClear()
    montar('/lista?page=4')
    expect(screen.getByTestId('pagina').textContent).toBe('4')
    await waitFor(() => expect(traer).toHaveBeenCalledWith(4, 10))
    // Montar con una página guardada no la reinicia.
    expect(screen.getByTestId('url').textContent).toBe('/lista?page=4')
  })

  it('cambiar de página la escribe en la URL (la primera se omite) y un filtro nuevo vuelve a la primera', async () => {
    montar('/lista')
    const u = userEvent.setup()
    await u.click(screen.getByText('ir a 3'))
    await waitFor(() => expect(screen.getByTestId('url').textContent).toBe('/lista?page=3'))
    expect(screen.getByTestId('pagina').textContent).toBe('3')

    await u.click(screen.getByText('otro filtro'))
    await waitFor(() => expect(screen.getByTestId('url').textContent).toBe('/lista'))
    expect(screen.getByTestId('pagina').textContent).toBe('1')
  })

  it('una página inválida en la URL se toma como la primera', () => {
    montar('/lista?page=abc')
    expect(screen.getByTestId('pagina').textContent).toBe('1')
  })
})
