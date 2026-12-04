import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AvisosProvider } from '../../componentes/Avisos'

// S-123, S-138 (RF-01, RF-11; S-85): el «nombre del producto» (singular) y «Admite código universal» de una categoría se
// escriben en la modal de alta y de edición (ya no en la fila).
const get = vi.hoisted(() => vi.fn())
const patch = vi.hoisted(() => vi.fn())
const post = vi.hoisted(() => vi.fn())
vi.mock('../../api/cliente', async (original) => {
  const real = await original<typeof import('../../api/cliente')>()
  return { ...real, api: { ...real.api, get, patch, post } }
})

import Catalogos from './Catalogos'

beforeEach(() => {
  get.mockReset()
  patch.mockReset()
  post.mockReset()
  get.mockImplementation(async (url: string) => {
    if (url === '/categorias') return { data: [
      { id: 1, nombre: 'Arranques', admite_codigo_universal: false, nombre_producto: null },
      { id: 2, nombre: 'Automáticos / solenoides', admite_codigo_universal: true, nombre_producto: 'AUTOMÁTICO' },
    ] }
    if (url === '/proveedores') return { data: [{ id: 9, nombre: 'Proveedor Uno', nit: '1', asesor: null, plazo_dias: 30 }] }
    return { data: { data: [] } }
  })
  patch.mockResolvedValue({ data: { id: 1, nombre: 'Arranques', admite_codigo_universal: true, nombre_producto: 'ARRANQUE' } })
  post.mockResolvedValue({ data: { id: 3, nombre: 'Nueva', admite_codigo_universal: false, nombre_producto: 'NUEVA' } })
})

function pintar() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  render(<QueryClientProvider client={qc}><MemoryRouter><AvisosProvider><Catalogos /></AvisosProvider></MemoryRouter></QueryClientProvider>)
  return userEvent.setup()
}

async function abrirCategorias() {
  const usuario = pintar()
  await usuario.click(await screen.findByRole('tab', { name: /Categorías/ }))
  await screen.findByText('Automáticos / solenoides')
  return usuario
}

function modal() {
  return within(screen.getByRole('dialog'))
}

describe('barra y tabla de Proveedores y categorías (S-138)', () => {
  it('el buscador va primero (izquierda) y el botón de alta al final (derecha) en las dos pestañas', async () => {
    const usuario = pintar()
    await screen.findByText('Proveedor Uno')
    const barra = document.querySelector('.catalogo-barra') as HTMLElement
    expect(barra.firstElementChild?.querySelector('input')?.getAttribute('aria-label')).toBe('Buscar proveedor')
    expect(barra.lastElementChild?.textContent).toBe('Nuevo proveedor')

    await usuario.click(screen.getByRole('tab', { name: /Categorías/ }))
    await screen.findByText('Automáticos / solenoides')
    const barra2 = document.querySelector('.catalogo-barra') as HTMLElement
    expect(barra2.firstElementChild?.querySelector('input')?.getAttribute('aria-label')).toBe('Buscar categoría')
    expect(barra2.lastElementChild?.textContent).toBe('Nueva categoría')
  })

  it('la tabla de categorías tiene su columna «Código universal» (chip «Admite» o «No») y botón «Editar» con texto', async () => {
    await abrirCategorias()
    expect(screen.getAllByRole('columnheader').map((h) => h.textContent)).toEqual(['Nombre', 'Código universal', 'Nombre del producto', 'Acciones'])
    expect(screen.getByText('Admite')).toBeTruthy()
    expect(screen.getByText('AUTOMÁTICO')).toBeTruthy()
    // El nombre del producto va como pastilla (dato sin transformar); sin nombre, «—» sin pastilla.
    expect(screen.getByText('AUTOMÁTICO').classList.contains('chip-producto')).toBe(true)
    expect(screen.getByLabelText('Sin nombre de producto').classList.contains('chip')).toBe(false)
    expect(screen.getByLabelText('Sin nombre de producto').textContent).toBe('—')
    const editar = screen.getByRole('button', { name: 'Editar Arranques' })
    expect(editar.textContent).toBe('Editar')
    expect(screen.queryByRole('button', { name: /borrar|eliminar/i })).toBeNull()
  })

  it('la página no hace scroll: la tabla va en su marco con scroll propio dentro de una página fija', async () => {
    await abrirCategorias()
    expect(document.querySelector('.pagina-tabla-fija .tabla-viva.llena table')).not.toBeNull()
  })

  it('el buscador de categorías encuentra por nombre y por nombre del producto', async () => {
    const usuario = await abrirCategorias()
    const buscar = screen.getByLabelText('Buscar categoría')
    await usuario.type(buscar, 'automático')
    expect(screen.getByText('Automáticos / solenoides')).toBeTruthy()
    expect(screen.queryByText('Arranques')).toBeNull()
    await usuario.clear(buscar)
    await usuario.type(buscar, 'arranq')
    expect(screen.getByText('Arranques')).toBeTruthy()
    expect(screen.queryByText('Automáticos / solenoides')).toBeNull()
  })
})

describe('modal de categoría: alta y edición (S-123, S-138)', () => {
  it('«Nueva categoría» abre la modal; el nombre del producto no se autocompleta y se envía normalizado con el flag', async () => {
    const usuario = await abrirCategorias()
    expect(screen.queryByLabelText('Nueva categoría')).toBeNull() // ya no hay formulario en línea
    await usuario.click(screen.getByRole('button', { name: 'Nueva categoría' }))

    const nombre = modal().getByLabelText(/^Nombre\*?$/) as HTMLInputElement
    const producto = modal().getByLabelText(/Nombre del producto \(singular\)/) as HTMLInputElement
    expect(modal().getByText('Inicia la descripción de sus referencias: Regulador → REGULADOR MAZDA 3')).toBeTruthy()
    expect(modal().getByText('Para reguladores, portadiodos y similares. No se puede quitar si ya tiene universales.')).toBeTruthy()

    await usuario.type(nombre, 'Cebollas de ignición')
    expect(producto.value).toBe('') // la categoría es una cosa y el nombre del producto, otra
    await usuario.type(producto, '  cebolla   de ignicion ')
    await usuario.click(modal().getByLabelText('Admite código universal'))
    await usuario.click(modal().getByRole('button', { name: 'Crear' }))

    await waitFor(() => expect(post).toHaveBeenCalledWith('/categorias', { nombre: 'Cebollas de ignición', nombre_producto: 'CEBOLLA DE IGNICION', admite_codigo_universal: true }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(screen.getByText('Categoría Nueva creada.')).toBeTruthy()
  })

  it('«Editar» abre la misma modal con los datos y guarda nombre, nombre del producto y flag con PATCH', async () => {
    const usuario = await abrirCategorias()
    await usuario.click(screen.getByRole('button', { name: 'Editar Arranques' }))

    expect(modal().getByRole('heading', { name: 'Editar categoría' })).toBeTruthy()
    expect((modal().getByLabelText(/^Nombre\*?$/) as HTMLInputElement).value).toBe('Arranques')
    const casilla = modal().getByLabelText('Admite código universal') as HTMLInputElement
    expect(casilla.checked).toBe(false)
    await usuario.type(modal().getByLabelText(/Nombre del producto \(singular\)/), 'arranque  de moto')
    await usuario.click(casilla)
    await usuario.click(modal().getByRole('button', { name: 'Guardar' }))

    await waitFor(() => expect(patch).toHaveBeenCalledWith('/categorias/1', { nombre: 'Arranques', nombre_producto: 'ARRANQUE DE MOTO', admite_codigo_universal: true }))
  })

  it('el 422 al quitar el flag con universales se muestra bajo la casilla', async () => {
    patch.mockRejectedValueOnce(Object.assign(new (await import('axios')).AxiosError('422'), {
      response: { status: 422, data: { message: 'x', errors: { admite_codigo_universal: ['No se puede quitar el código universal: la categoría ya tiene universales.'] } } },
    }))
    const usuario = await abrirCategorias()
    await usuario.click(screen.getByRole('button', { name: 'Editar Automáticos / solenoides' }))
    const casilla = modal().getByLabelText('Admite código universal') as HTMLInputElement
    expect(casilla.checked).toBe(true)
    await usuario.click(casilla)
    await usuario.click(modal().getByRole('button', { name: 'Guardar' }))

    expect(await modal().findByText(/No se puede quitar el código universal/)).toBeTruthy()
    expect(screen.getByRole('dialog')).toBeTruthy() // la modal sigue abierta
    expect(patch).toHaveBeenCalledWith('/categorias/2', { nombre: 'Automáticos / solenoides', nombre_producto: 'AUTOMÁTICO', admite_codigo_universal: false })
  })

  it('un nombre repetido ofrece «Editar esa categoría»', async () => {
    post.mockRejectedValueOnce(Object.assign(new (await import('axios')).AxiosError('422'), {
      response: { status: 422, data: { message: 'Ya existe la categoría Arranques.', errors: { nombre: ['Ya existe la categoría Arranques.'] }, categoria_existente_id: 1, categoria_existente: 'Arranques' } },
    }))
    const usuario = await abrirCategorias()
    await usuario.click(screen.getByRole('button', { name: 'Nueva categoría' }))
    await usuario.type(modal().getByLabelText(/^Nombre\*?$/), 'arranques')
    await usuario.type(modal().getByLabelText(/Nombre del producto \(singular\)/), 'arranque')
    await usuario.click(modal().getByRole('button', { name: 'Crear' }))
    await usuario.click(await modal().findByRole('button', { name: 'Editar esa categoría' }))

    expect(modal().getByRole('heading', { name: 'Editar categoría' })).toBeTruthy()
    expect((modal().getByLabelText(/^Nombre\*?$/) as HTMLInputElement).value).toBe('Arranques')
  })

  it('los proveedores se paginan de a 15 con la misma paginación que las categorías', async () => {
    get.mockImplementation(async (url: string) => (url === '/proveedores'
      ? { data: Array.from({ length: 20 }, (_, i) => ({ id: i + 1, nombre: `Proveedor ${String(i + 1).padStart(2, '0')}`, nit: '1', asesor: null, plazo_dias: 30 })) }
      : { data: [] }))
    const usuario = pintar()
    await screen.findByText('Proveedor 01')
    expect(screen.getByText('Proveedor 15')).toBeTruthy()
    expect(screen.queryByText('Proveedor 16')).toBeNull()
    await usuario.click(screen.getByRole('button', { name: /siguiente|›|»/i }))
    expect(await screen.findByText('Proveedor 16')).toBeTruthy()
    expect(screen.queryByText('Proveedor 01')).toBeNull()
  })

  it('los proveedores siguen con su diálogo propio: sin campo de nombre del producto', async () => {
    pintar()
    await screen.findByText('Proveedor Uno')
    expect(screen.queryByLabelText(/Nombre del producto/)).toBeNull()
  })
})
