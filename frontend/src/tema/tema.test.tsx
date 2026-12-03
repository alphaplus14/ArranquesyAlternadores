import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Rol, Usuario } from '../api/tipos'
import MenuUsuario from '../componentes/MenuUsuario'
import { CLAVE_TEMA, CLAVE_TEMA_HABILITADO, elegirTema, iniciarTema, temaAplicado } from './tema'

// S-151: tema claro / oscuro / sistema por dispositivo; solo contable, mostrador y logística.
let oscuroDelSistema = false
let alCambiar: (() => void) | null = null

function simularMatchMedia() {
  window.matchMedia = ((q: string) => ({
    matches: oscuroDelSistema, media: q, onchange: null,
    addEventListener: (_: string, fn: () => void) => { alCambiar = fn }, removeEventListener: () => {},
    addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia
}

const html = () => document.documentElement.getAttribute('data-tema')
const usuario = (rol: Rol) => ({ id: 1, name: 'Ana Pérez', usuario: 'ana', rol } as Usuario)
const abrirMenu = async (rol: Rol) => {
  render(<MemoryRouter><MenuUsuario usuario={usuario(rol)} onSalir={() => {}} /></MemoryRouter>)
  await userEvent.click(screen.getByRole('button', { name: 'Menú de usuario' }))
}

beforeEach(() => { localStorage.clear(); oscuroDelSistema = false; simularMatchMedia(); iniciarTema(null) })
afterEach(() => { vi.restoreAllMocks(); document.documentElement.removeAttribute('data-tema') })

describe('S-151: interruptor de tema', () => {
  it.each(['contable', 'mostrador', 'logistica'] as Rol[])('aparece para %s', async (rol) => {
    iniciarTema(rol)
    await abrirMenu(rol)
    expect(screen.getByRole('group', { name: 'Tema' })).toBeTruthy()
    expect(screen.getAllByRole('menuitemradio').map((b) => b.textContent)).toEqual(['Claro', 'Oscuro', 'Sistema'])
  })

  it('no aparece para el admin y su tema es siempre claro, aunque haya un valor guardado', async () => {
    localStorage.setItem(CLAVE_TEMA, 'oscuro')
    iniciarTema('admin')
    await abrirMenu('admin')
    expect(screen.queryByRole('group', { name: 'Tema' })).toBeNull()
    expect(html()).toBeNull()
    elegirTema('oscuro') // por si se llamara a mano: se ignora
    expect(html()).toBeNull()
    expect(localStorage.getItem(CLAVE_TEMA_HABILITADO)).toBe('0')
  })

  it('elegir Oscuro pone data-tema="oscuro", persiste y se restaura al recargar', async () => {
    iniciarTema('logistica')
    await abrirMenu('logistica')
    await userEvent.click(screen.getByRole('menuitemradio', { name: 'Oscuro' }))
    expect(html()).toBe('oscuro')
    expect(localStorage.getItem(CLAVE_TEMA)).toBe('oscuro')
    expect(screen.getByRole('menuitemradio', { name: 'Oscuro' }).getAttribute('aria-checked')).toBe('true')
    document.documentElement.removeAttribute('data-tema') // «recarga»
    iniciarTema('logistica')
    expect(html()).toBe('oscuro')
    await userEvent.click(screen.getByRole('menuitemradio', { name: 'Claro' }))
    expect(html()).toBeNull()
  })

  it('«Sistema» (por defecto) sigue prefers-color-scheme, también cuando cambia', () => {
    oscuroDelSistema = true
    iniciarTema('contable')
    expect(html()).toBe('oscuro')
    oscuroDelSistema = false
    act(() => alCambiar?.())
    expect(html()).toBeNull()
    expect(temaAplicado('sistema', true)).toBe('oscuro')
    expect(temaAplicado('claro', true)).toBe('claro')
  })

  it('al cerrar sesión o cambiar a un admin, el tema se vuelve a resolver según el rol (sin sesión, la preferencia)', () => {
    localStorage.setItem(CLAVE_TEMA, 'oscuro')
    iniciarTema('mostrador')
    expect(html()).toBe('oscuro')
    expect(localStorage.getItem(CLAVE_TEMA_HABILITADO)).toBeNull()
    iniciarTema(null) // salir: el login respeta la preferencia guardada
    expect(html()).toBe('oscuro')
    expect(localStorage.getItem(CLAVE_TEMA_HABILITADO)).toBeNull()
    iniciarTema('admin')
    expect(html()).toBeNull()
    expect(localStorage.getItem(CLAVE_TEMA_HABILITADO)).toBe('0')
    iniciarTema('contable')
    expect(html()).toBe('oscuro')
  })

  it('sin localStorage (lanza) no hay errores y el tema vale para la carga', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('bloqueado') })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('bloqueado') })
    expect(() => iniciarTema('logistica')).not.toThrow()
    expect(() => elegirTema('oscuro')).not.toThrow()
    expect(html()).toBe('oscuro')
  })
})
