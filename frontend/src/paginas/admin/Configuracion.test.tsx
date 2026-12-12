import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// S-119: Configuración agrupada (Inventario, Panel de gestión, Caja) con índice, valor actual y confirmación de los ajustes delicados.
const get = vi.hoisted(() => vi.fn())
const put = vi.hoisted(() => vi.fn())
vi.mock('../../api/cliente', async (original) => {
  const real = await original<typeof import('../../api/cliente')>()
  return { ...real, api: { ...real.api, get, put } }
})

import Configuracion from './Configuracion'

const ANCLAS = ['stock-minimo', 'panel-gestion', 'meta-venta', 'base-caja', 'cuadre-por-registro']

function servir(cuadre: { desde: string | null; activo_hoy: boolean } = { desde: null, activo_hoy: false }) {
  get.mockImplementation(async (url: string) => {
    if (url === '/configuracion/cuadre-por-registro') return { data: { ...cuadre, hoy: '2026-12-10' } }
    if (url === '/configuracion/stock-minimo') return { data: { valor: null } }
    if (url === '/configuracion/dias-sin-movimiento') return { data: { valor: 120 } }
    return { data: { valor: '135000' } } // meta de venta y base de caja
  })
}

function pintar(ruta = '/admin/configuracion') {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  render(<QueryClientProvider client={qc}><MemoryRouter initialEntries={[ruta]}><Configuracion /></MemoryRouter></QueryClientProvider>)
  return userEvent.setup()
}

const tarjeta = (id: string) => document.getElementById(id) as HTMLElement
const guardar = (id: string) => tarjeta(id).querySelector('button.primario') as HTMLButtonElement
/** Espera a que los cinco ajustes tengan su valor actual. */
async function cargado() {
  await waitFor(() => expect((tarjeta('cuadre-por-registro').querySelector('.config-valor-cifra') as HTMLElement).textContent).toBe('Desactivado'))
  await waitFor(() => expect((document.getElementById('base-caja-valor') as HTMLInputElement).value).toBe('135.000'))
  await waitFor(() => expect((document.getElementById('meta-venta-valor') as HTMLInputElement).value).toBe('135.000'))
  await waitFor(() => expect((document.getElementById('dias-sin-movimiento') as HTMLInputElement).value).toBe('120'))
}

const vistos: string[] = []
const original = Element.prototype.scrollIntoView
beforeEach(() => {
  get.mockReset()
  put.mockReset()
  vistos.length = 0
  // jsdom no desplaza: se registra a qué elemento se pidió llevar.
  Element.prototype.scrollIntoView = function (this: Element) { vistos.push(this.id) }
})
afterEach(() => { Element.prototype.scrollIntoView = original })

describe('S-119: índice y anclas de Configuración', () => {
  it('agrupa los ajustes por área con un solo h1 y conserva las anclas que usan otras pantallas', async () => {
    servir()
    pintar()
    await cargado()
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual(['Inventario', 'Panel de gestión', 'Caja'])
    expect(screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual([
      'Stock mínimo general', 'Días sin movimiento', 'Meta de venta diaria', 'Base de caja', 'Cuadre de caja por registro',
    ])
    for (const id of ANCLAS) {
      const t = tarjeta(id)
      expect(t?.tagName).toBe('SECTION')
      expect(t.querySelector('h3')).not.toBeNull()
    }
    // «Cambiar valor por defecto» del panel lleva a #panel-gestion: es la tarjeta de días sin movimiento.
    expect(within(tarjeta('panel-gestion')).getByRole('heading', { level: 3 }).textContent).toBe('Días sin movimiento')
  })

  it('el índice tiene un enlace a cada ajuste y a cada grupo; al usarlo lleva a la tarjeta, le pasa el foco y la marca', async () => {
    servir()
    const u = pintar()
    await cargado()
    const indice = screen.getByRole('navigation', { name: 'Secciones de la configuración' })
    const destinos = within(indice).getAllByRole('link').map((a) => a.getAttribute('href'))
    expect(destinos).toEqual(expect.arrayContaining([...ANCLAS.map((id) => `#${id}`), '#grupo-inventario', '#grupo-panel', '#grupo-caja']))

    const enlaceBase = within(indice).getByRole('link', { name: 'Base de caja' })
    expect(enlaceBase.getAttribute('aria-current')).toBeNull()
    await u.click(enlaceBase)
    expect(vistos).toContain('base-caja')
    expect(document.activeElement).toBe(tarjeta('base-caja'))
    expect(enlaceBase.getAttribute('aria-current')).toBe('location')
    expect(within(indice).getByRole('link', { name: 'Stock mínimo general' }).getAttribute('aria-current')).toBeNull()
    // El grupo del ajuste también queda marcado (en el celular solo se ven los grupos).
    expect(within(indice).getByRole('link', { name: 'Caja' }).getAttribute('aria-current')).toBe('true')

    // Con el teclado: Tab hasta el enlace y Enter.
    const enlaceDias = within(indice).getByRole('link', { name: 'Días sin movimiento' })
    enlaceDias.focus()
    await u.keyboard('{Enter}')
    expect(vistos).toContain('panel-gestion')
    expect(document.activeElement).toBe(tarjeta('panel-gestion'))
    expect(enlaceDias.getAttribute('aria-current')).toBe('location')
  })

  it('al entrar con un ancla (p. ej. desde el panel) lleva a ese ajuste', async () => {
    servir()
    pintar('/admin/configuracion#cuadre-por-registro')
    await waitFor(() => expect(vistos).toContain('cuadre-por-registro'))
    expect(document.activeElement).toBe(tarjeta('cuadre-por-registro'))
    const indice = screen.getByRole('navigation', { name: 'Secciones de la configuración' })
    expect(within(indice).getByRole('link', { name: 'Cuadre de caja por registro' }).getAttribute('aria-current')).toBe('location')
  })
})

describe('S-119: valor actual y «Guardar» solo con un cambio válido', () => {
  it('cada ajuste muestra su valor actual', async () => {
    servir()
    pintar()
    await cargado()
    const cifra = (id: string) => (tarjeta(id).querySelector('.config-valor-cifra') as HTMLElement).textContent
    expect(cifra('stock-minimo')).toBe('Sin mínimo general')
    expect(cifra('panel-gestion')).toBe('120 días')
    expect(cifra('meta-venta')).toMatch(/\$\s?135\.000/)
    expect(cifra('base-caja')).toMatch(/\$\s?135\.000/)
    expect(cifra('cuadre-por-registro')).toBe('Desactivado')
    for (const id of ANCLAS) expect(tarjeta(id).textContent).toMatch(/Afecta:/)
  })

  it('«Guardar» empieza desactivado en los cinco ajustes; se activa con un cambio válido y «Deshacer» vuelve al valor guardado', async () => {
    servir()
    const u = pintar()
    await cargado()
    for (const id of ANCLAS) expect(guardar(id).disabled).toBe(true)
    expect(screen.queryByRole('button', { name: 'Deshacer' })).toBeNull()

    // Un valor inválido no activa «Guardar».
    const dias = document.getElementById('dias-sin-movimiento') as HTMLInputElement
    await u.clear(dias)
    await u.type(dias, '10')
    expect(guardar('panel-gestion').disabled).toBe(true)
    expect(tarjeta('panel-gestion').textContent).toMatch(/Entre 30 y 730 días/)

    // Un cambio válido sí, y muestra lo que quedará.
    const meta = document.getElementById('meta-venta-valor') as HTMLInputElement
    await u.clear(meta)
    await u.type(meta, '200000')
    expect(guardar('meta-venta').disabled).toBe(false)
    expect(tarjeta('meta-venta').querySelector('.config-valor-nuevo')?.textContent).toMatch(/Al guardar:.*200\.000/)

    await u.click(within(tarjeta('meta-venta')).getByRole('button', { name: 'Deshacer' }))
    expect(meta.value).toBe('135.000')
    expect(guardar('meta-venta').disabled).toBe(true)
    expect(tarjeta('meta-venta').querySelector('.config-valor-nuevo')).toBeNull()
  })

  it('los ajustes que no son delicados guardan sin preguntar, con el mismo envío de antes', async () => {
    servir()
    put.mockResolvedValue({ data: { valor: '200000' } })
    const u = pintar()
    await cargado()
    const meta = document.getElementById('meta-venta-valor') as HTMLInputElement
    await u.clear(meta)
    await u.type(meta, '200000')
    await u.click(guardar('meta-venta'))
    expect(screen.queryByRole('alertdialog')).toBeNull()
    await waitFor(() => expect(put).toHaveBeenCalledWith('/configuracion/meta-venta', { valor: 200000 }))
  })
})

describe('S-119: los ajustes delicados piden confirmación y explican la consecuencia', () => {
  it('base de caja: el diálogo dice de cuánto a cuánto y que los cierres hechos no cambian; Cancelar no guarda', async () => {
    servir()
    put.mockResolvedValue({ data: { valor: '150000' } })
    const u = pintar()
    await cargado()
    const campo = document.getElementById('base-caja-valor') as HTMLInputElement
    await u.clear(campo)
    await u.type(campo, '150000')
    await u.click(guardar('base-caja'))

    const dialogo = await screen.findByRole('alertdialog', { name: '¿Cambiar la base de caja?' })
    expect(dialogo.textContent).toMatch(/135\.000.*150\.000/)
    expect(dialogo.textContent).toMatch(/Los cierres ya hechos no cambian/)
    await u.click(within(dialogo).getByRole('button', { name: 'Cancelar' }))
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull())
    expect(put).not.toHaveBeenCalled()
    expect(campo.value).toBe('150.000') // lo escrito sigue ahí

    await u.click(guardar('base-caja'))
    await u.click(await screen.findByRole('button', { name: 'Sí, cambiar la base' }))
    await waitFor(() => expect(put).toHaveBeenCalledWith('/configuracion/base-caja', { valor: 150000 }))
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull())
  })

  it('cuadre por registro: el diálogo avisa que, cuando rija, la fecha ya no se podrá mover', async () => {
    servir()
    put.mockResolvedValue({ data: { desde: '2026-12-15', activo_hoy: false, hoy: '2026-12-10' } })
    const u = pintar()
    await cargado()
    await u.type(document.getElementById('cuadre-desde') as HTMLInputElement, '2026-12-15')
    expect(tarjeta('cuadre-por-registro').querySelector('.config-valor-nuevo')?.textContent).toMatch(/Desde el 15\/12\/2026/)
    await u.click(guardar('cuadre-por-registro'))

    const dialogo = await screen.findByRole('alertdialog', { name: '¿Programar el cuadre por registro?' })
    expect(dialogo.textContent).toMatch(/15\/12\/2026/)
    expect(dialogo.textContent).toMatch(/ya no se podrá cambiar ni desactivar/)
    expect(dialogo.textContent).toMatch(/no cambian/)
    expect(put).not.toHaveBeenCalled()
    await u.click(within(dialogo).getByRole('button', { name: 'Sí, programarlo' }))
    await waitFor(() => expect(put).toHaveBeenCalledWith('/configuracion/cuadre-por-registro', { desde: '2026-12-15' }))
  })

  it('cuadre por registro que ya rige: candado, sin «Guardar» ni confirmación', async () => {
    servir({ desde: '2026-12-10', activo_hoy: true })
    pintar()
    await waitFor(() => expect(tarjeta('cuadre-por-registro').textContent).toMatch(/Ya rige/))
    expect(guardar('cuadre-por-registro').disabled).toBe(true)
    expect(tarjeta('cuadre-por-registro').textContent).not.toMatch(/Pide confirmación/)
  })
})
