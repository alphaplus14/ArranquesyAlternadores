import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'

// RF-30: la insignia de «Vencimientos» del menú contable es una pastilla roja redonda con el conteo en blanco.
vi.mock('../auth/AuthProvider', () => ({
  useAuth: () => ({
    usuario: { id: 1, name: 'Prueba', usuario: 'p', rol: 'contable', preferencias: {} },
    tieneRol: (...roles: string[]) => roles.includes('contable'),
    salir: vi.fn(async () => {}),
    actualizarUsuario: vi.fn(),
  }),
}))
vi.mock('../hooks/useVencimientos', () => ({ useVencimientos: () => ({ data: { totales: { todas: { cantidad: 1 } } } }) }))
vi.mock('../hooks/useVerCostos', () => ({ useVerCostos: () => ({ historial: true, ultimo: true }) }))
vi.mock('../hooks/useVentasAbiertas', () => ({ useVentasAbiertas: () => ({ data: [] }), esDeDiaAnterior: () => false }))
vi.mock('../preferencias/preferencias', async (original) => ({ ...(await original<typeof import('../preferencias/preferencias')>()), useMenuPlegado: () => false }))

import Layout from './Layout'
import { AvisosProvider } from './Avisos'

// vitest no procesa CSS: se lee el archivo global (la regla debe estar en index.css, que carga siempre).
const css = readFileSync(resolve(process.cwd(), 'src/index.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
const regla = (selector: string) => [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter((m) => m[1].split(',').some((s) => s.trim() === selector)).map((m) => m[2]).join(' ')

describe('RF-30: insignia de Vencimientos en el menú', () => {
  it('se renderiza con la clase de pastilla y el conteo', () => {
    render(<MemoryRouter initialEntries={['/']}><QueryClientProvider client={new QueryClient()}><AvisosProvider><Layout /></AvisosProvider></QueryClientProvider></MemoryRouter>)
    const enlace = screen.getByRole('link', { name: /Vencimientos/ })
    const insignia = enlace.querySelector('.menu-contador')
    expect(insignia?.textContent).toBe('1')
  })

  it('la pastilla (roja, redonda, número blanco) está en index.css, que carga siempre, y no solo en una hoja de pantalla', () => {
    const r = regla('.menu-contador')
    expect(r).toMatch(/background:\s*var\(--peligro-relleno\)/)
    expect(r).toMatch(/border-radius:\s*999px/)
    expect(r).toMatch(/color:\s*var\(--sobre-relleno\)/)
    expect(readFileSync(resolve(process.cwd(), 'src/componentes/cartera.css'), 'utf8')).not.toContain('.menu-contador')
  })
})
