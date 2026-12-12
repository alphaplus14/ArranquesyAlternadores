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

const RUTAS = [
  { ruta: '/politica-de-datos', titulo: 'Política de tratamiento de datos personales', enlace: 'Política de datos' },
  { ruta: '/terminos', titulo: 'Términos y condiciones de uso del sistema', enlace: 'Términos y condiciones' },
  { ruta: '/cookies', titulo: 'Política de cookies', enlace: 'Política de cookies' },
]

beforeEach(() => { window.scrollTo = vi.fn() })
afterEach(() => {
  cleanup()
  localStorage.clear()
  iniciarTema(null)
})

describe('S-159: páginas legales públicas', () => {
  it('las tres rutas se ven sin sesión, con su texto, un índice de secciones, sin aviso de borrador ni de revisión y sin mandar al Login', async () => {
    for (const { ruta, titulo, enlace } of RUTAS) {
      render(<MemoryRouter initialEntries={[ruta]}><App /></MemoryRouter>)
      expect((await screen.findByRole('heading', { level: 1 })).textContent, ruta).toBe(titulo)
      expect(screen.getByRole('main').textContent, ruta).not.toMatch(/borrador|abogado|asistencia de IA/i)
      const indice = screen.getByRole('navigation', { name: 'Contenido de este documento' })
      const enlaces = within(indice).getAllByRole('link')
      expect(enlaces.length, ruta).toBeGreaterThanOrEqual(6)
      for (const a of enlaces) expect(document.getElementById(a.getAttribute('href')!.slice(1)), `${ruta} ${a.textContent}`).not.toBeNull()
      expect(screen.queryByRole('button', { name: 'Entrar' }), ruta).toBeNull()
      const pie = screen.getByRole('navigation', { name: 'Información legal' })
      expect(within(pie).getByRole('link', { name: enlace }).getAttribute('aria-current'), ruta).toBe('page')
      expect(screen.getByRole('button', { name: 'Regresar a la pantalla anterior' }), ruta).toBeTruthy()
      expect(document.title, ruta).toContain('· Inventario la 8va')
      cleanup()
    }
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
