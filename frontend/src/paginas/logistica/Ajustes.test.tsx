import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'

// S-128: «Regresar» en Movimientos de inventario; la pestaña (y el resto de la URL) se conserva al volver.
const get = vi.hoisted(() => vi.fn())
vi.mock('../../api/cliente', async (original) => {
  const real = await original<typeof import('../../api/cliente')>()
  return { ...real, api: { ...real.api, get } }
})
vi.mock('../../auth/AuthProvider', () => ({ useAuth: () => ({ tieneRol: () => true, usuario: { rol: 'logistica' } }) }))

import Ajustes from './Ajustes'

function Ubicacion() { const l = useLocation(); return <p data-testid="url">{l.pathname}{l.search}</p> }

function montar(entradas: string[]) {
  get.mockReset()
  const vacia = { data: { data: [], current_page: 1, last_page: 1, per_page: 25, total: 0, from: null, to: null } }
  get.mockImplementation(async (url: string) => (/ajustes|movimientos/.test(url) ? vacia : { data: [] }))
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <MemoryRouter initialEntries={entradas} initialIndex={entradas.length - 1}>
      <QueryClientProvider client={qc}>
        <Routes>
          <Route path="/logistica/ajustes" element={<Ajustes />} />
          <Route path="/productos" element={<p>Inventario</p>} />
        </Routes>
        <Ubicacion />
      </QueryClientProvider>
    </MemoryRouter>,
  )
  return userEvent.setup()
}

describe('S-128: Regresar en Movimientos de inventario', () => {
  it('con historial vuelve un paso atrás, con la URL que tenía la pantalla de origen', async () => {
    const u = montar(['/productos?q=abc&page=3', '/logistica/ajustes?p=historial'])
    await userEvent.click(await screen.findByRole('button', { name: /Regresar a Inventario/ }))
    expect(screen.getByTestId('url').textContent).toBe('/productos?q=abc&page=3')
    void u
  })

  it('si se entró directo, va a /productos', async () => {
    montar(['/logistica/ajustes?p=producto'])
    await userEvent.click(await screen.findByRole('button', { name: /Regresar a Inventario/ }))
    expect(screen.getByTestId('url').textContent).toBe('/productos')
  })

  it('la pestaña elegida vive en la URL (?p=) y el botón sigue arriba a la izquierda del título', async () => {
    montar(['/logistica/ajustes?p=historial'])
    const titulo = await screen.findByRole('heading', { name: 'Movimientos de inventario' })
    const boton = screen.getByRole('button', { name: /Regresar a Inventario/ })
    expect(boton.compareDocumentPosition(titulo) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(screen.getByTestId('url').textContent).toContain('p=historial')
  })
})
