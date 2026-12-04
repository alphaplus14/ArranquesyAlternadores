import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'

// S-151: logo sobre placa clara y estado activo del menú en el tema oscuro; botón primario con el token oscuro.
vi.mock('../auth/AuthProvider', () => ({
  useAuth: () => ({
    usuario: { id: 1, name: 'Prueba', usuario: 'p', rol: 'logistica', preferencias: {} },
    tieneRol: () => true,
    salir: vi.fn(async () => {}),
    actualizarUsuario: vi.fn(),
  }),
}))
vi.mock('../hooks/useVencimientos', () => ({ useVencimientos: () => ({ data: undefined }) }))
vi.mock('../hooks/useVerCostos', () => ({ useVerCostos: () => ({ historial: true, ultimo: true }) }))
vi.mock('../hooks/useVentasAbiertas', () => ({ useVentasAbiertas: () => ({ data: [] }), esDeDiaAnterior: () => false }))
vi.mock('../preferencias/preferencias', async (original) => ({ ...(await original<typeof import('../preferencias/preferencias')>()), useMenuPlegado: () => false }))

import Layout from './Layout'
import { AvisosProvider } from './Avisos'

// vitest no procesa CSS: se lee index.css y se separan las reglas del tema oscuro de las del claro.
const css = readFileSync(resolve(process.cwd(), 'src/index.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
const reglas = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ selectores: m[1].split(',').map((s) => s.trim()), cuerpo: m[2] }))
const de = (selector: string) => reglas.filter((r) => r.selectores.includes(selector)).map((r) => r.cuerpo).join(' ')
const OSCURO = "html[data-tema='oscuro']"

describe('S-151: logo según el tema (sin placa)', () => {
  it('la cabecera usa el componente Logo con el tamaño de siempre y el CSS alterna las variantes', () => {
    render(<MemoryRouter initialEntries={['/']}><QueryClientProvider client={new QueryClient()}><AvisosProvider><Layout /></AvisosProvider></QueryClientProvider></MemoryRouter>)
    const enlace = screen.getByRole('link', { name: 'Ir al inicio' })
    const imgs = [...enlace.querySelectorAll('img')]
    expect(imgs.map((i) => i.className)).toEqual(['logo-claro logo-empresa', 'logo-oscuro logo-empresa'])
    expect(de('.logo-empresa')).toMatch(/height:\s*3\.25rem/)
    expect(de('.logo-empresa')).toMatch(/max-width:\s*100%/)
    expect(de('img.logo-oscuro.logo-empresa')).toMatch(/height:\s*2\.9rem/) // el horizontal: solo se fija la altura (≈ 44 px)
    expect(de('.logo-enlace')).not.toMatch(/background|padding|border:/) // sin placa en ningún tema
    expect(de('img.logo-oscuro')).toMatch(/display:\s*none/)
    expect(de(`${OSCURO} img.logo-claro`)).toMatch(/display:\s*none/)
    expect(de(`${OSCURO} img.logo-oscuro`)).toMatch(/display:\s*block/)
    expect(css).not.toContain('--fondo-logo')
  })

  it('la cabecera no tiene botón suelto de tema: se elige solo desde el menú del usuario', () => {
    render(<MemoryRouter initialEntries={['/']}><QueryClientProvider client={new QueryClient()}><AvisosProvider><Layout /></AvisosProvider></QueryClientProvider></MemoryRouter>)
    expect(screen.queryByRole('button', { name: /cambiar a tema/i })).toBeNull()
    expect(css).not.toContain('boton-tema')
  })
})

describe('S-151: ítem activo del menú en oscuro', () => {
  it('el ítem de la ruta actual lleva la clase active y aria-current="page"', () => {
    render(<MemoryRouter initialEntries={['/logistica/ingresos']}><QueryClientProvider client={new QueryClient()}><AvisosProvider><Layout /></AvisosProvider></QueryClientProvider></MemoryRouter>)
    const activo = screen.getAllByRole('link').filter((a) => a.getAttribute('aria-current') === 'page')
    expect(activo.length).toBeGreaterThan(0)
    expect(activo.every((a) => a.classList.contains('active'))).toBe(true)
  })

  it('en oscuro tiene fondo de estado activo, texto de marca y barra de 3 px; en claro no cambia', () => {
    const oscuro = de(`${OSCURO} .menu a.active`)
    expect(oscuro).toMatch(/background:\s*var\(--fondo-activo\)/)
    expect(oscuro).toMatch(/color:\s*var\(--marca-texto\)/)
    expect(oscuro).toMatch(/inset 3px 0 0 var\(--marca-texto\)/)
    expect(de('.menu a.active')).toBe(' color: var(--primario); font-weight: 700; ')
  })
})

describe('S-151: botón primario en oscuro', () => {
  it('usa el relleno oscuro de marca (--marca-fondo-oscuro) con texto blanco', () => {
    const bloque = de(OSCURO)
    expect(bloque).toMatch(/--marca:\s*var\(--marca-fondo-oscuro\)/)
    expect(bloque).toMatch(/--marca-fondo-oscuro:\s*color-mix\(/)
    expect(de('.primario')).toMatch(/background:\s*var\(--primario-relleno\)/)
    expect(de('.primario')).toMatch(/color:\s*var\(--acento-texto-sobre-acento\)/)
  })
})
