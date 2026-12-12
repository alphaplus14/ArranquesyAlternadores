import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { cleanup, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { iniciarTema } from '../../tema/tema'

// S-159: las tres páginas legales se ven sin sesión, con el texto real de docs/legal/.
vi.mock('../../auth/AuthProvider', () => ({
  useAuth: () => ({ usuario: null, cargando: false, tieneRol: () => false, entrar: vi.fn() }),
}))
// Vitest (vitest.config.ts, sin server.fs.allow) no deja importar con `?raw` archivos fuera de frontend/: se leen
// los mismos Markdown con fs. Que textos.ts apunte a ellos lo comprueba la última prueba y el build.
vi.mock('./textos', async () => {
  const fs = await import('node:fs')
  const path = await import('node:path')
  const leer = (archivo: string) => fs.readFileSync(path.resolve(process.cwd(), '../docs/legal', archivo), 'utf8')
  return {
    TEXTOS_LEGALES: {
      datos: leer('politica-tratamiento-datos.md'),
      terminos: leer('terminos-y-condiciones.md'),
      cookies: leer('politica-cookies.md'),
    },
  }
})

import App from '../../App'

const PARTES = ['Política de datos', 'Términos de uso', 'Cookies']

beforeEach(() => { window.scrollTo = vi.fn() })
afterEach(() => {
  cleanup()
  localStorage.clear()
  iniciarTema(null)
})

describe('S-159: páginas legales públicas', () => {
  it('una sola página muestra las tres políticas, con índice, sin aviso de borrador y sin mandar al Login', async () => {
    render(<MemoryRouter initialEntries={['/informacion-legal']}><App /></MemoryRouter>)
    expect((await screen.findByRole('heading', { level: 1 })).textContent).toBe('Información legal')
    const principal = screen.getByRole('main')
    expect(principal.textContent).not.toMatch(/borrador|abogado|asistencia de IA/i)
    for (const titulo of PARTES) expect(within(principal).getByRole('heading', { level: 2, name: titulo })).toBeTruthy()
    const indice = screen.getByRole('navigation', { name: 'Contenido' })
    const enlaces = within(indice).getAllByRole('link')
    expect(enlaces.map((a) => a.textContent)).toEqual(PARTES)
    for (const a of enlaces) expect(document.getElementById(a.getAttribute('href')!.slice(1)), a.textContent ?? '').not.toBeNull()
    expect(screen.queryByRole('button', { name: 'Entrar' })).toBeNull()
    const cabeza = document.querySelector('.legal-cabeza-interior') as HTMLElement
    const volver = within(cabeza).getByRole('button', { name: 'Regresar a la pantalla anterior' })
    const logo = within(cabeza).getByRole('link', { name: 'Ir al inicio' })
    expect(cabeza.firstElementChild).toBe(volver)
    expect(volver.compareDocumentPosition(logo) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(volver.querySelector('path')?.getAttribute('d')).toBe('M19 12H5M11 6l-6 6 6 6')
    expect(within(cabeza).queryByRole('link', { name: 'Información legal' })).toBeNull()
    expect(document.title).toContain('· Inventario la 8va')
  })

  it('las rutas anteriores abren la sección correspondiente de la misma página', async () => {
    render(<MemoryRouter initialEntries={['/politica-de-datos', '/terminos', '/cookies']}><App /></MemoryRouter>)
    expect(await screen.findByRole('heading', { level: 2, name: 'Política de datos' })).toBeTruthy()
    cleanup()
    render(<MemoryRouter initialEntries={['/cookies']}><App /></MemoryRouter>)
    expect(await screen.findByRole('heading', { level: 2, name: 'Cookies' })).toBeTruthy()
  })

  it('usa el Logo de cada tema y respeta el tema guardado en el dispositivo sin sesión', async () => {
    localStorage.setItem('tema_ui', 'oscuro')
    iniciarTema(null)
    render(<MemoryRouter initialEntries={['/cookies']}><App /></MemoryRouter>)
    await screen.findByRole('heading', { level: 1 })
    expect(document.documentElement.getAttribute('data-tema')).toBe('oscuro')
    const inicio = screen.getByRole('link', { name: 'Ir al inicio' })
    expect([...inicio.querySelectorAll('img')].map((i) => i.className)).toEqual(['logo-claro logo-empresa', 'logo-oscuro logo-empresa'])
    expect(within(inicio).getByRole('img', { name: 'Arranques y Alternadores la 8va' }).className).toContain('logo-oscuro')
  })

  it('los `?raw` de textos.ts apuntan a los Markdown de docs/legal que existen', () => {
    const fuente = readFileSync(resolve(process.cwd(), 'src/paginas/legal/textos.ts'), 'utf8')
    const rutas = [...fuente.matchAll(/from '(\.\.\/[^']+\.md)\?raw'/g)].map((m) => resolve(process.cwd(), 'src/paginas/legal', m[1]))
    expect(rutas.map((r) => r.replace(/\\/g, '/').split('/docs/legal/')[1])).toEqual(['politica-tratamiento-datos.md', 'terminos-y-condiciones.md', 'politica-cookies.md'])
    for (const r of rutas) expect(existsSync(r), r).toBe(true)
  })
})
