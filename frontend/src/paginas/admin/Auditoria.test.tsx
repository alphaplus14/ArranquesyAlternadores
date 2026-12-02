import { render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// S-145 (presentación): la tabla del Historial es una región con scroll, la fecha no se parte y el texto largo trae su valor completo.
const get = vi.hoisted(() => vi.fn())
vi.mock('../../api/cliente', async (original) => {
  const real = await original<typeof import('../../api/cliente')>()
  return { ...real, api: { ...real.api, get } }
})

import Auditoria from './Auditoria'

const LARGO = 'Descripción muy larga '.repeat(8).trim()
const fila = {
  id: 1, created_at: '2026-12-02T16:05:00Z', usuario: { id: 1, name: 'admin' }, tabla: 'categorias', registro_id: 7,
  campo: 'nombre', valor_anterior: 'Corto', valor_nuevo: LARGO,
}

beforeEach(() => {
  get.mockReset()
  get.mockResolvedValue({ data: { data: [fila], current_page: 1, last_page: 1, per_page: 50, total: 1, from: 1, to: 1, nombres: {} } })
})

describe('S-145: Auditoría, tabla con scroll y celdas sin quiebres', () => {
  it('la tabla vive en una región desplazable accesible por teclado', async () => {
    render(<MemoryRouter><QueryClientProvider client={new QueryClient()}><Auditoria /></QueryClientProvider></MemoryRouter>)
    const region = await screen.findByRole('region', { name: /Historial de ediciones/ })
    expect(region.getAttribute('tabindex')).toBe('0')
    expect(region.querySelector('table')).toBeTruthy()
  })

  it('la fecha no se parte (clase nowrap y espacios no separables) y el texto largo trae su title', async () => {
    render(<MemoryRouter><QueryClientProvider client={new QueryClient()}><Auditoria /></QueryClientProvider></MemoryRouter>)
    await screen.findByText('admin')
    const celdaFecha = document.querySelector('td[data-etiqueta="Fecha"]') as HTMLElement
    expect(celdaFecha.className).toContain('celda-fecha')
    expect(celdaFecha.textContent).toMatch(/^\d{2}\/\d{2}\/\d{4}\u00a0\d{1,2}:\d{2}\u00a0[ap]\.\u00a0m\.$/)
    const largo = document.querySelector('td[data-etiqueta="Después"] .texto-acotado') as HTMLElement
    expect(largo.getAttribute('title')).toBe(LARGO)
    expect(document.querySelector('td[data-etiqueta="Antes"] .texto-acotado')?.getAttribute('title')).toBeNull()
  })
})
