import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'

// S-131: la tabla «Documentos» de Compras ocupa el 100 % de su caja, sin scroll horizontal con espacio suficiente y con «Acciones» completa.
const get = vi.hoisted(() => vi.fn())
vi.mock('../../api/cliente', async (original) => {
  const real = await original<typeof import('../../api/cliente')>()
  return { ...real, api: { ...real.api, get } }
})
vi.mock('../../auth/AuthProvider', () => ({ useAuth: () => ({ tieneRol: () => true, usuario: { rol: 'logistica' } }) }))

import Ingresos from './Ingresos'

const css = readFileSync(join(process.cwd(), 'src', 'index.css'), 'utf8').replace(/\r\n/g, '\n')

/** El cuerpo de un `@container compras (…)` (anidado en un @media): hasta que las llaves se cierran. */
function bloque(condicion: string): string {
  const ini = css.indexOf(`@container compras (${condicion})`)
  expect(ini, `falta @container compras (${condicion})`).toBeGreaterThan(-1)
  let i = css.indexOf('{', ini)
  const desde = i + 1
  let nivel = 1
  while (nivel > 0) {
    i += 1
    if (css[i] === '{') nivel += 1
    else if (css[i] === '}') nivel -= 1
  }
  return css.slice(desde, i)
}
/** Ancho de cada columna (`col.c-xxx`) declarado en un bloque. */
function anchos(texto: string): Record<string, string> {
  return Object.fromEntries([...texto.matchAll(/col\.c-([a-z]+)\s*\{\s*width:\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]))
}
const suma = (a: Record<string, string>) => Object.values(a).filter((v) => v.endsWith('%')).reduce((s, v) => s + parseFloat(v), 0)

describe('S-131: anchos de la tabla de Compras', () => {
  it('la caja de la tabla es un contenedor (los umbrales miden su ancho, no el de la ventana)', async () => {
    get.mockImplementation(async (u: string) => (u === '/ingresos'
      ? { data: { data: [{ id: 1, tipo: 'factura', numero_documento: 'F-1', fecha: '2026-11-20', estado: 'confirmado', unidades: '1', proveedor: { nombre: 'A' }, usuario: { name: 'M' } }], current_page: 1, last_page: 1, per_page: 25, total: 1, from: 1, to: 1 } }
      : u === '/ingresos/meses' ? { data: { data: [] } } : { data: [] }))
    render(<MemoryRouter><QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><Ingresos /></QueryClientProvider></MemoryRouter>)
    await screen.findByText('F-1')
    expect(document.querySelector('.tabla-desplazable.tabla-compras-caja .tabla-compras')).not.toBeNull()
    expect(css).toContain('.tabla-compras-caja { container: compras / inline-size; }')
  })

  it('no queda ningún ancho mínimo fijo que supere la caja en escritorio', () => {
    expect(css).not.toContain('min-width: 1290px')
    expect(bloque('min-width: 900px')).toContain('.tabla-compras { min-width: 0; }')
  })

  it('desde 1400 px de caja (ventana de 1920) los porcentajes son los de referencia y el proveedor es flexible', () => {
    const a = { ...anchos(bloque('min-width: 900px')), ...anchos(bloque('min-width: 1400px')) }
    expect(a).toMatchObject({ fecha: '9%', creado: '9%', tipo: '8%', documento: '14%', unidades: '7%', estado: '10%', usuario: '8%', accion: '10%', proveedor: 'auto' })
    expect(suma(a)).toBe(75) // el proveedor toma el 25 % restante (S-169: Tipo más ancho para «Saldo inicial»)
  })

  it('entre 900 y 1399 px (ventana de 1366) los porcentajes suman menos de 100 y dejan al proveedor al menos un 17 %', () => {
    const a = anchos(bloque('min-width: 900px'))
    expect(a.proveedor).toBe('auto')
    expect(suma(a)).toBeLessThanOrEqual(83)
  })

  it('con menos de 900 px de caja hay scroll horizontal con «Acciones» fija a la derecha (sticky)', () => {
    expect(bloque('max-width: 899px')).toContain('.tabla-compras { min-width: 72rem; }')
    expect(css).toMatch(/@container compras \(max-width: 899px\) \{\n\s*\.tabla-compras th\.col-acciones, \.tabla-compras td\.col-acciones \{ position: sticky; right: 0;/)
  })

  it('relleno horizontal de 10 px, «Corregida» apilada bajo el número y el proveedor con puntos suspensivos y el asesor debajo', () => {
    expect(css).toContain('.tabla-compras th, .tabla-compras td { padding: 12px 10px; }')
    expect(css).toMatch(/\.tabla-compras \.celda-documento \{ display: flex; flex-direction: column; align-items: flex-start; gap: 2px;/)
    expect(css).toMatch(/\.tabla-compras \.celda-nombre \{[^}]*text-overflow: ellipsis; white-space: nowrap;/)
  })
})
