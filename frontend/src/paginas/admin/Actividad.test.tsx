import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { EventoActividad } from '../../api/tipos'

// S-180: pantalla Actividad del admin: filtros y una página a la vez, con el cursor que manda el servidor.
vi.mock('../../auth/AuthProvider', () => ({
  useAuth: () => ({ usuario: { id: 1, name: 'Admin', usuario: 'admin', rol: 'admin', preferencias: {} } }),
}))

const evento = (id: number, extra: Partial<EventoActividad> = {}): EventoActividad => ({
  id,
  creado_en: '2026-12-07T15:00:00Z',
  usuario: { id: 7, nombre: 'Ana Ruiz', rol: 'mostrador' },
  tipo: 'caja',
  accion: 'registro',
  resumen: `registró un gasto de $ ${id}.000: Aseo`,
  detalle: null,
  tabla: 'movimientos_caja',
  registro_id: id,
  importante: false,
  ...extra,
})

vi.mock('../../api/cliente', () => ({
  api: {
    get: vi.fn(async (url: string, config?: { params?: Record<string, unknown> }) => {
      if (url === '/usuarios') return { data: { data: [{ id: 1, name: 'Admin', usuario: 'admin', rol: 'admin' }, { id: 7, name: 'Ana Ruiz', usuario: 'ana', rol: 'mostrador' }] } }
      if (url === '/actividad') {
        const antes = config?.params?.antes_de
        return antes === 30
          ? { data: { data: [evento(29), evento(28)], siguiente: null, sin_ver: 0, vista_hasta: 40 } }
          : { data: { data: [evento(31, { importante: true, accion: 'anulo', resumen: 'anuló un gasto de $ 31.000: Aseo. Motivo: duplicado' }), evento(30)], siguiente: 30, sin_ver: 0, vista_hasta: 40 } }
      }
      return { data: { data: [] } }
    }),
  },
  mensajeError: () => 'error',
}))

import { api } from '../../api/cliente'
import Actividad from './Actividad'

function montar() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(<MemoryRouter initialEntries={['/admin/actividad']}><QueryClientProvider client={qc}><Actividad /></QueryClientProvider></MemoryRouter>)
  return userEvent.setup()
}

const llamadasActividad = () => vi.mocked(api.get).mock.calls.filter(([url]) => url === '/actividad').map(([, c]) => (c as { params: Record<string, unknown> }).params)

describe('S-180: pantalla Actividad', () => {
  beforeEach(() => vi.mocked(api.get).mockClear())
  afterEach(() => cleanup())

  it('lista los eventos con el nombre del usuario y la marca de importante', async () => {
    montar()
    const lista = await screen.findByRole('list', { name: 'Movimientos de los usuarios' })
    const filas = within(lista).getAllByRole('listitem')
    expect(filas).toHaveLength(2)
    expect(filas[0].textContent).toContain('Ana Ruiz')
    expect(filas[0].textContent).toContain('anuló un gasto de $ 31.000')
    expect(within(filas[0]).getByText('Importante')).toBeTruthy()
    expect(filas[0].classList.contains('importante')).toBe(true)
  })

  it('«Página siguiente» pide antes_de y deja solo esa página en la vista; «Anterior» vuelve', async () => {
    const u = montar()
    await screen.findByText(/anuló un gasto de \$ 31\.000/)

    await u.click(screen.getByRole('button', { name: 'Página siguiente' }))

    await screen.findByText(/registró un gasto de \$ 28\.000/)
    expect(llamadasActividad().at(-1)).toMatchObject({ antes_de: 30, por_pagina: 20 })
    const lista = screen.getByRole('list', { name: 'Movimientos de los usuarios' })
    expect(within(lista).getAllByRole('listitem')).toHaveLength(2)
    expect(within(lista).queryByText(/anuló un gasto de \$ 31\.000/)).toBeNull()

    await u.click(screen.getByRole('button', { name: 'Página anterior' }))
    expect(await within(lista).findByText(/anuló un gasto de \$ 31\.000/)).toBeTruthy()
    expect(within(lista).queryByText(/registró un gasto de \$ 28\.000/)).toBeNull()
  })

  it('filtra por usuario, tipo, fechas y «Solo importantes»', async () => {
    const u = montar()
    await screen.findByText(/anuló un gasto/)

    await u.selectOptions(screen.getByLabelText('Usuario'), '7')
    await u.selectOptions(screen.getByLabelText('Tipo'), 'caja')
    await u.type(screen.getByLabelText('Desde'), '2026-12-01')
    await u.type(screen.getByLabelText('Hasta'), '2026-12-07')
    await u.click(screen.getByLabelText('Solo importantes'))

    await waitFor(() => expect(llamadasActividad().at(-1)).toMatchObject({
      usuario_id: 7, tipo: 'caja', desde: '2026-12-01', hasta: '2026-12-07', solo_importantes: 1,
    }))
    expect(llamadasActividad().at(-1)?.antes_de).toBeUndefined()
  })

  it('una fecha final anterior a la inicial avisa en el campo y no consulta', async () => {
    const u = montar()
    await screen.findByText(/anuló un gasto/)
    await u.type(screen.getByLabelText('Desde'), '2026-12-07')
    const antes = llamadasActividad().length
    await u.type(screen.getByLabelText('Hasta'), '2026-12-01')

    expect(await screen.findByText('La fecha final no puede ser anterior a la inicial.')).toBeTruthy()
    expect(llamadasActividad().filter((p) => p.hasta === '2026-12-01')).toHaveLength(0)
    expect(llamadasActividad().length).toBe(antes)
  })
})
