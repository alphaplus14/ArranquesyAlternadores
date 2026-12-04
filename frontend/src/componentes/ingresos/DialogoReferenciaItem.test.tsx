import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// RF-02 / S-87 (solo presentación): la modal de producto no hace scroll; solo la tabla de movimientos.
const http = vi.hoisted(() => ({ get: vi.fn() }))
const sesion = vi.hoisted(() => ({ rol: 'logistica' as string }))
vi.mock('../../api/cliente', async (original) => ({ ...(await original<typeof import('../../api/cliente')>()), api: http }))
vi.mock('../../auth/AuthProvider', () => ({
  useAuth: () => ({ usuario: { rol: sesion.rol }, tieneRol: (...r: string[]) => sesion.rol === 'admin' || r.includes(sesion.rol) }),
}))

import DialogoReferenciaItem from './DialogoReferenciaItem'

const css = readFileSync(resolve(process.cwd(), 'src/index.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
const regla = (selector: string) => [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
  .filter((m) => m[1].split(',').some((s) => s.trim() === selector)).map((m) => m[2]).join(' ')

const mov = (id: number) => ({ id, tipo: 'venta', created_at: '2026-11-20T10:00:00-05:00', origen: { etiqueta: `Venta #${id}` }, usuario: { id: 1, name: 'Ana' } })
function simular(n: number, total = n) {
  http.get.mockImplementation(async (url: string) => {
    if (url === '/referencias/10') return { data: { id: 10, codigo_referencia: 'IM209', descripcion: 'REGULADOR MAZDA 3', proveedor: { nombre: 'P' }, categoria: { nombre: 'C' }, calidad: null, precio_venta: '85000', existencia: 4, ultimo_costo: null } }
    return { data: { data: Array.from({ length: n }, (_, i) => mov(i + 1)), current_page: 1, last_page: 1, total } }
  })
}
function montar() {
  render(
    <MemoryRouter>
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <DialogoReferenciaItem referenciaId={10} onCerrar={() => {}} />
      </QueryClientProvider>
    </MemoryRouter>,
  )
}

beforeEach(() => { http.get.mockReset(); sesion.rol = 'logistica' })

describe('RF-02 / S-87: modal de producto', () => {
  it('el cuerpo no hace scroll y la tabla de movimientos es el único contenedor desplazable', () => {
    expect(regla('.cuerpo-producto')).toMatch(/overflow:\s*hidden/)
    expect(regla('.cuerpo-producto')).not.toMatch(/overflow-y:\s*auto/)
    expect(regla('.tabla-movimientos-scroll')).toMatch(/overflow-y:\s*auto/)
    expect(regla('.tabla-movimientos-scroll')).toMatch(/min-height/)
    expect(regla('.tabla-movimientos-scroll thead th')).toMatch(/position:\s*sticky/)
  })

  it('con 30 movimientos están el encabezado, el pie y una sola región desplazable con foco por teclado', async () => {
    simular(30, 34)
    montar()
    const region = await screen.findByRole('region', { name: 'Últimos movimientos' })
    expect(region.getAttribute('tabindex')).toBe('0')
    expect(document.querySelectorAll('[role=region]')).toHaveLength(1)
    expect(screen.getByRole('heading', { name: 'IM209' })).toBeTruthy()
    expect(screen.getAllByRole('button', { name: 'Cerrar' }).length).toBeGreaterThan(0)
    expect(screen.getByRole('button', { name: 'Editar producto' })).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Últimos movimientos · mostrando 30 de 34' })).toBeTruthy()
  })

  it('con 3 movimientos el título no dice «mostrando»', async () => {
    simular(3)
    montar()
    await screen.findByRole('region', { name: 'Últimos movimientos' })
    expect(screen.getByRole('heading', { name: 'Últimos movimientos' })).toBeTruthy()
  })

  it('«Ver todos los movimientos» es un enlace con forma de botón secundario, sin subrayado, hacia Por producto', async () => {
    simular(3)
    montar()
    const ver = await screen.findByRole('link', { name: 'Ver todos los movimientos' })
    expect(ver.className).toMatch(/boton secundario boton-44/)
    expect(ver.className).not.toContain('enlace')
    expect(ver.getAttribute('href')).toMatch(/p=producto/)
    expect(ver.getAttribute('href')).toMatch(/referencia=10/)
    expect(regla('.boton-con-icono')).toMatch(/text-decoration:\s*none/)
  })

  it('mostrador y contable no ven «Ver todos» ni «Editar producto» ni los movimientos', async () => {
    sesion.rol = 'mostrador'
    simular(3)
    montar()
    await screen.findByRole('heading', { name: 'IM209' })
    expect(screen.queryByRole('link', { name: 'Ver todos los movimientos' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Editar producto' })).toBeNull()
    expect(screen.queryByRole('region', { name: 'Últimos movimientos' })).toBeNull()
  })
})
