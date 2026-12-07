import { readFileSync } from 'node:fs'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// RF-02: presentación de la tabla de Inventario (filas, acciones, encabezado). No cambia datos ni permisos.
const get = vi.hoisted(() => vi.fn())
const post = vi.hoisted(() => vi.fn())
const rol = vi.hoisted(() => ({ actual: 'logistica' as 'admin' | 'logistica' | 'mostrador' }))
vi.mock('../api/cliente', async (original) => {
  const real = await original<typeof import('../api/cliente')>()
  return { ...real, api: { ...real.api, get, post } }
})
vi.mock('../auth/AuthProvider', () => ({
  useAuth: () => ({
    usuario: { rol: rol.actual, id: 1, name: 'Prueba' },
    tieneRol: (r: string) => rol.actual === 'admin' || rol.actual === r,
  }),
}))

import Productos from './Productos'

const base = {
  tipo: 'referencia', descripcion: 'ARRANQUE 12V', precio_venta: '250000.00', iva_venta_porcentaje: '19.00',
  existencia: 3, activo: true, proveedor_id: 1, categoria_id: 2, codigo_universal_id: null,
  proveedor: { id: 1, nombre: 'Aurora' }, categoria: { id: 2, nombre: 'Arranque' },
}
const conBarras = { ...base, id: 1, codigo_referencia: 'ARR-12V', calidad: 'fino', codigo_fabricante: '7701234567890' }
const sinBarras = { ...base, id: 2, codigo_referencia: 'ARR-24V', calidad: null, codigo_fabricante: null }
const inactiva = { ...base, id: 3, codigo_referencia: 'ARR-VIEJO', calidad: null, codigo_fabricante: null, activo: false }
const pagina = (data: unknown[]) => ({ data: { data, current_page: 1, last_page: 1, per_page: 100, total: data.length, from: 1, to: data.length } })

class ResizeObserverFalso { observe() {} unobserve() {} disconnect() {} }
vi.stubGlobal('ResizeObserver', ResizeObserverFalso)

beforeEach(() => {
  rol.actual = 'logistica'
  get.mockReset()
  post.mockReset()
  post.mockResolvedValue({ data: {} })
  get.mockImplementation(async (url: string) => {
    if (url === '/inventario') return pagina([conBarras, sinBarras, inactiva])
    if (url === '/inventario/resumen') return { data: { referencias: 3, unidades: 9, agotados: 0 } }
    return { data: [] }
  })
  localStorage.clear()
})

async function montar() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(<MemoryRouter><QueryClientProvider client={qc}><Productos /></QueryClientProvider></MemoryRouter>)
  await screen.findByText('ARR-12V')
}
const fila = (codigo: string) => screen.getByText(codigo).closest('[role="row"]') as HTMLElement

describe('Inventario: filas (RF-02)', () => {
  it('la etiqueta de calidad va en la misma línea que el código; el código de barras, en la siguiente', async () => {
    await montar()
    const linea = screen.getByText('ARR-12V').parentElement as HTMLElement
    expect(linea.className).toBe('referencia-linea')
    expect(within(linea).getByText('Fino')).toBeTruthy()
    expect(within(linea).queryByText(/7701234567890/)).toBeNull()
    expect(linea.nextElementSibling?.textContent).toContain('7701234567890')
  })

  it('la fila con y sin segunda línea tiene la misma altura', async () => {
    await montar()
    expect(fila('ARR-12V').querySelector('.codigo-barras')).not.toBeNull()
    expect(fila('ARR-24V').querySelector('.codigo-barras')).toBeNull()
    expect(fila('ARR-12V').style.height).toBe('60px')
    expect(fila('ARR-24V').style.height).toBe('60px')
  })

  it('el encabezado dice «Precio» y su tooltip «IVA incluido»', async () => {
    await montar()
    expect(screen.getByRole('columnheader', { name: 'Precio' }).getAttribute('title')).toBe('IVA incluido')
  })
})

describe('Inventario: acciones por fila (RF-02)', () => {
  it('«Desactivar» solo aparece dentro del menú y mantiene su confirmación', async () => {
    await montar()
    const u = userEvent.setup()
    expect(screen.queryByRole('button', { name: /^Desactivar/ })).toBeNull()
    expect(screen.queryByRole('menuitem', { name: 'Desactivar' })).toBeNull()

    await u.click(screen.getByRole('button', { name: 'Más acciones de ARR-12V' }))
    await u.click(screen.getByRole('menuitem', { name: 'Desactivar' }))
    expect(post).not.toHaveBeenCalled()
    const confirmacion = screen.getByRole('group', { name: 'Desactivar ARR-12V' })
    await u.click(within(confirmacion).getByRole('button', { name: 'Sí' }))
    expect(post).toHaveBeenCalledWith('/referencias/1/desactivar')
  })

  it('el menú se abre con teclado, enfoca la opción y Escape devuelve el foco al botón', async () => {
    await montar()
    const u = userEvent.setup()
    const boton = screen.getByRole('button', { name: 'Más acciones de ARR-12V' })
    boton.focus()
    await u.keyboard('{ArrowDown}')
    expect(document.activeElement).toBe(screen.getByRole('menuitem', { name: 'Desactivar' }))
    await u.keyboard('{ArrowDown}{End}{Home}')
    expect(document.activeElement).toBe(screen.getByRole('menuitem', { name: 'Desactivar' }))
    await u.keyboard('{Escape}')
    expect(screen.queryByRole('menu')).toBeNull()
    expect(document.activeElement).toBe(boton)
  })

  it('todas las filas reservan los mismos huecos; la inactiva ofrece Reactivar y no tiene menú', async () => {
    await montar()
    for (const codigo of ['ARR-12V', 'ARR-VIEJO']) {
      expect(fila(codigo).querySelector('.acciones-fila')?.children).toHaveLength(3)
    }
    expect(within(fila('ARR-VIEJO')).getByRole('button', { name: 'Reactivar ARR-VIEJO' })).toBeTruthy()
    expect(within(fila('ARR-VIEJO')).queryByRole('button', { name: /Más acciones/ })).toBeNull()
  })

  it('el mostrador no ve acciones de edición', async () => {
    rol.actual = 'mostrador'
    await montar()
    expect(screen.queryByRole('columnheader', { name: 'Acciones' })).toBeNull()
    expect(screen.queryByRole('button', { name: /^(Editar|Reactivar|Más acciones|Ver movimientos)/ })).toBeNull()
  })
})

describe('Inventario: encabezado fijo y buscador (RF-02)', () => {
  it('el scroll compensa el alto del encabezado y el buscador muestra el texto nuevo', async () => {
    await montar()
    expect(screen.getByRole('table', { name: 'Productos' }).style.scrollPaddingTop).toBe('44px')
    expect(screen.getByLabelText('Escanear o buscar productos').getAttribute('placeholder')).toBe('Escanee o busque por código o referencia')
  })
})

// jsdom no aplica las hojas de estilo: se comprueban las clases de cada celda y las reglas de src/index.css.
const css = readFileSync('src/index.css', 'utf8')
const regla = (sel: string) => css.split(/\r?\n/).filter((l) => l.startsWith(sel + ' {')).join(' ')
const celda = (codigo: string, etiqueta: string) => fila(codigo).querySelector(`[data-etiqueta="${etiqueta}"]`) as HTMLElement

describe('Inventario: jerarquía visual de la fila (RF-02)', () => {
  it('código y precio en semibold; proveedor y costo atenuados; la descripción en una línea con su título', async () => {
    await montar()
    expect(screen.getByText('ARR-12V').parentElement?.className).toBe('referencia-linea')
    expect(regla('.referencia-linea > strong')).toMatch(/font-weight:\s*600/)
    expect(celda('ARR-12V', 'Precio').classList.contains('celda-precio')).toBe(true)
    expect(regla('.pagina-inventario .tabla-rejilla .celda-precio')).toMatch(/font-weight:\s*600/)
    expect(regla('.pagina-inventario .tabla-rejilla .col-numero')).toMatch(/tabular-nums/)
    expect(celda('ARR-12V', 'Proveedor').classList.contains('celda-proveedor')).toBe(true)
    expect(regla('.pagina-inventario .tabla-rejilla .celda-proveedor')).toMatch(/color:\s*var\(--texto-suave\)/)
    expect(regla('.pagina-inventario .tabla-rejilla .costos-celda')).toMatch(/color:\s*var\(--texto-suave\)/)
    expect(regla('.pagina-inventario .costos-celda :is(a, button.enlace)')).toMatch(/text-decoration:\s*none/)
    const descripcion = celda('ARR-12V', 'Descripción')
    expect(descripcion.classList.contains('una-linea')).toBe(true)
    expect(descripcion.title).toBe('ARRANQUE 12V')
  })

  it('la existencia en cero va en rojo y negrilla; con unidades, en peso normal', async () => {
    get.mockImplementation(async (url: string) => (url === '/inventario' ? pagina([conBarras, { ...sinBarras, existencia: 0 }]) : { data: [] }))
    await montar()
    expect(celda('ARR-24V', 'Existencia').classList.contains('agotado')).toBe(true)
    expect(celda('ARR-12V', 'Existencia').classList.contains('agotado')).toBe(false)
    expect(regla('.agotado')).toMatch(/color:\s*var\(--peligro\)/)
    expect(regla('.agotado')).toMatch(/font-weight:\s*700/)
  })

  it('filas con altura mínima de 60 px, la primera sin quedar bajo el encabezado y aire al final', async () => {
    await montar()
    expect(regla('.pagina-inventario .tabla-rejilla.tabla-fila')).toMatch(/min-height:\s*60px/)
    // El encabezado fijo mide lo que compensa el scroll, y la primera fila está en el flujo, debajo de él.
    const tabla = screen.getByRole('table', { name: 'Productos' })
    expect(tabla.style.scrollPaddingTop).toBe('44px')
    expect(css).toMatch(/\.tabla-cabeza \{\s*position: sticky; top: 0;[^}]*height: 44px;/)
    expect(tabla.firstElementChild?.classList.contains('tabla-cabeza')).toBe(true)
    expect(regla('.pagina-inventario .tabla-viva.llena::after')).toMatch(/height:\s*12px/)
  })
})

