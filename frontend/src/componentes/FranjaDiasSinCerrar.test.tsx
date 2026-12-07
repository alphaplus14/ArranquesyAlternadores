import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// S-122: franja de días sin cerrar. Solo avisa; depende únicamente de lo que responda la consulta.
const rol = vi.hoisted(() => ({ actual: 'mostrador' as string }))
const respuesta = vi.hoisted(() => ({ dias: [] as { fecha: string; movimientos: number; requiere_reabrir: boolean }[], espera: null as null | Promise<void> }))
vi.mock('../auth/AuthProvider', () => ({
  useAuth: () => ({ usuario: { id: 1, name: 'P', usuario: 'p', rol: rol.actual, preferencias: {} } }),
}))
vi.mock('../api/cliente', () => ({
  api: { get: vi.fn(async () => { if (respuesta.espera) await respuesta.espera; return { data: { data: respuesta.dias } } }) },
  mensajeError: () => 'error',
}))

import { api } from '../api/cliente'
import FranjaDiasSinCerrar from './FranjaDiasSinCerrar'

const dia = (fecha: string, requiere = false) => ({ fecha, movimientos: 3, requiere_reabrir: requiere })

function montar(qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })) {
  const vista = render(<MemoryRouter><QueryClientProvider client={qc}><FranjaDiasSinCerrar /></QueryClientProvider></MemoryRouter>)
  return { qc, ...vista }
}

describe('Franja de días sin cerrar (S-122)', () => {
  beforeEach(() => {
    rol.actual = 'mostrador'
    respuesta.dias = []
    respuesta.espera = null
    vi.mocked(api.get).mockClear()
  })

  it('publica su alto real en --alto-franja y lo quita al cerrarla, para que la página recupere el espacio', async () => {
    const alto = vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(66)
    respuesta.dias = [dia('2026-11-29')]
    montar()
    await screen.findByRole('status')
    expect(document.documentElement.style.getPropertyValue('--alto-franja')).toBe('66px')
    await userEvent.setup().click(screen.getByRole('button', { name: 'Ocultar el aviso por ahora' }))
    expect(screen.queryByRole('status')).toBeNull()
    expect(document.documentElement.style.getPropertyValue('--alto-franja')).toBe('')
    alto.mockRestore()
  })

  it('sin días pendientes no se ve nada', async () => {
    montar()
    await waitFor(() => expect(api.get).toHaveBeenCalledWith('/caja/dias-pendientes'))
    await act(async () => { await Promise.resolve() })
    expect(screen.queryByRole('status')).toBeNull()
  })

  it('con un solo día: «Hay 1 día sin cerrar: 29/11» y «Ir a cerrar» lleva a ese día en Caja', async () => {
    respuesta.dias = [dia('2026-11-29')]
    montar()
    expect((await screen.findByRole('status')).textContent).toContain('Hay 1 día sin cerrar: 29/11')
    expect(screen.getByRole('link', { name: 'Ir a cerrar' }).getAttribute('href')).toBe('/caja?fecha=2026-11-29')
  })

  it('con varios días nombra el más antiguo y avisa que hay otros', async () => {
    respuesta.dias = [dia('2026-11-27'), dia('2026-11-29')]
    montar()
    expect((await screen.findByRole('status')).textContent).toContain('Hay 2 días sin cerrar: 27/11 (y otros). Ciérralos para que la caja cuadre')
    expect(screen.getByRole('link', { name: 'Ir a cerrar' }).getAttribute('href')).toBe('/caja?fecha=2026-11-27')
  })

  it('el admin solo consulta la caja: «Ver día» lleva a la Caja del admin', async () => {
    rol.actual = 'admin'
    respuesta.dias = [dia('2026-11-29')]
    montar()
    await screen.findByRole('status')
    expect(screen.getByRole('link', { name: 'Ver día' }).getAttribute('href')).toBe('/admin/caja?fecha=2026-11-29')
  })

  it('si ya hay un cierre posterior avisa que el administrador debe reabrir antes', async () => {
    respuesta.dias = [dia('2026-11-29', true)]
    montar()
    expect((await screen.findByRole('status')).textContent).toContain('el administrador debe reabrir antes')
  })

  it('no aparece hasta que responde la primera consulta', async () => {
    let soltar = () => {}
    respuesta.espera = new Promise<void>((r) => { soltar = r })
    respuesta.dias = [dia('2026-11-29')]
    montar()
    await waitFor(() => expect(api.get).toHaveBeenCalled())
    expect(screen.queryByRole('status')).toBeNull()
    soltar()
    expect(await screen.findByRole('status')).toBeTruthy()
  })

  it('la X la oculta solo mientras la pantalla siga montada; en otra pantalla (otro montaje) vuelve', async () => {
    respuesta.dias = [dia('2026-11-29')]
    const { qc, unmount } = montar()
    await screen.findByRole('status')
    await userEvent.click(screen.getByRole('button', { name: 'Ocultar el aviso por ahora' }))
    expect(screen.queryByRole('status')).toBeNull()
    unmount()
    montar(qc)
    expect(await screen.findByRole('status')).toBeTruthy()
  })

  it('al cerrar el último día la franja desaparece sola, sin recargar; y con varios el contador baja', async () => {
    respuesta.dias = [dia('2026-11-27'), dia('2026-11-29')]
    const { qc } = montar()
    expect((await screen.findByRole('status')).textContent).toContain('Hay 2 días sin cerrar')

    respuesta.dias = [dia('2026-11-29')] // se cerró el 27: lo mismo que hace CierreDia al terminar (invalida ['caja'])
    await act(async () => { await qc.invalidateQueries({ queryKey: ['caja'] }) })
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('Hay 1 día sin cerrar: 29/11'))

    respuesta.dias = []
    await act(async () => { await qc.invalidateQueries({ queryKey: ['caja'] }) })
    await waitFor(() => expect(screen.queryByRole('status')).toBeNull())
  })

  it('al volver el foco a la pestaña se consulta de nuevo', async () => {
    respuesta.dias = [dia('2026-11-29')]
    montar()
    await screen.findByRole('status')
    const antes = vi.mocked(api.get).mock.calls.length
    respuesta.dias = []
    await act(async () => { window.dispatchEvent(new Event('visibilitychange')) })
    await waitFor(() => expect(vi.mocked(api.get).mock.calls.length).toBeGreaterThan(antes))
    await waitFor(() => expect(screen.queryByRole('status')).toBeNull())
  })

  it('logística y contable no consultan ni ven la franja', async () => {
    for (const r of ['logistica', 'contable']) {
      rol.actual = r
      respuesta.dias = [dia('2026-11-29')]
      const { unmount } = montar()
      await act(async () => { await Promise.resolve() })
      expect(screen.queryByRole('status')).toBeNull()
      unmount()
    }
    expect(api.get).not.toHaveBeenCalled()
  })
})
