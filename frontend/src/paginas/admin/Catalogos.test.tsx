import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AvisosProvider } from '../../componentes/Avisos'

// S-123 (RF-01, RF-11; S-85): el «nombre del producto» (singular) de una categoría inicia la descripción de sus referencias.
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
    if (url === '/proveedores') return { data: [] }
    return { data: { data: [] } }
  })
  patch.mockResolvedValue({ data: {} })
  post.mockResolvedValue({ data: {} })
})

async function abrirCategorias() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  render(<QueryClientProvider client={qc}><MemoryRouter><AvisosProvider><Catalogos /></AvisosProvider></MemoryRouter></QueryClientProvider>)
  const usuario = userEvent.setup()
  await usuario.click(await screen.findByRole('tab', { name: /Categorías/ }))
  await screen.findByText('Automáticos / solenoides')
  return usuario
}

describe('S-123: nombre del producto de la categoría', () => {
  it('la tabla muestra el nombre del producto o «Sin prefijo»', async () => {
    await abrirCategorias()
    expect(screen.getByRole('columnheader', { name: 'Nombre del producto' })).toBeTruthy()
    expect(screen.getByText('AUTOMÁTICO')).toBeTruthy()
    expect(screen.getByText('Sin prefijo')).toBeTruthy()
  })

  it('al agregar una categoría se pide el nombre del producto, sugerido desde el nombre (editable), y se envía normalizado', async () => {
    const usuario = await abrirCategorias()
    const nombre = screen.getByLabelText('Nueva categoría') as HTMLInputElement
    const producto = screen.getByLabelText('Nombre del producto (singular)') as HTMLInputElement
    expect(screen.getByText('Es el inicio de la descripción: Regulador → REGULADOR MAZDA 3')).toBeTruthy()

    await usuario.type(nombre, 'Reguladores')
    expect(producto.value).toBe('Regulador') // quitó «es»
    await usuario.clear(nombre)
    await usuario.type(nombre, 'Bobinas')
    expect(producto.value).toBe('Bobina') // quitó «s»

    // Editado a mano, la sugerencia deja de pisarlo.
    await usuario.clear(producto)
    await usuario.type(producto, '  bobina  de   encendido ')
    await usuario.type(nombre, 'x')
    expect(producto.value).toBe('  bobina  de   encendido ')

    await usuario.click(screen.getByRole('button', { name: 'Agregar' }))
    await waitFor(() => expect(post).toHaveBeenCalledWith('/categorias', { nombre: 'Bobinasx', nombre_producto: 'BOBINA DE ENCENDIDO' }))
  })

  it('editar una categoría trae su nombre del producto y lo guarda normalizado junto con el nombre', async () => {
    const usuario = await abrirCategorias()
    await usuario.click(screen.getByRole('button', { name: 'Editar Arranques' }))

    const producto = screen.getByLabelText('Nombre del producto de Arranques') as HTMLInputElement
    expect(producto.value).toBe('')
    expect(screen.getByText(/Es el inicio de la descripción: Regulador → REGULADOR MAZDA 3\. Vacío = sin prefijo\. Cambiarlo no modifica las referencias ya guardadas\./)).toBeTruthy()

    await usuario.type(producto, 'arranque  de moto')
    await usuario.click(screen.getByRole('button', { name: 'Guardar' }))

    await waitFor(() => expect(patch).toHaveBeenCalledTimes(1))
    expect(patch).toHaveBeenCalledWith('/categorias/1', { nombre: 'Arranques', nombre_producto: 'ARRANQUE DE MOTO' })
  })

  it('dejar el nombre del producto vacío lo quita (se envía vacío y el servidor lo guarda como null)', async () => {
    const usuario = await abrirCategorias()
    await usuario.click(screen.getByRole('button', { name: 'Editar Automáticos / solenoides' }))
    const producto = screen.getByLabelText('Nombre del producto de Automáticos / solenoides') as HTMLInputElement
    expect(producto.value).toBe('AUTOMÁTICO')
    await usuario.clear(producto)
    await usuario.click(screen.getByRole('button', { name: 'Guardar' }))

    await waitFor(() => expect(patch).toHaveBeenCalledWith('/categorias/2', { nombre: 'Automáticos / solenoides', nombre_producto: '' }))
  })

  it('los proveedores se siguen renombrando solo por nombre', async () => {
    get.mockImplementation(async (url: string) => (url === '/proveedores'
      ? { data: [{ id: 9, nombre: 'Proveedor Uno', nit: '1', asesor: null, plazo_dias: 30 }] }
      : { data: [] }))
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    render(<QueryClientProvider client={qc}><MemoryRouter><AvisosProvider><Catalogos /></AvisosProvider></MemoryRouter></QueryClientProvider>)
    // Los proveedores se editan con su diálogo propio (S-29): aquí no hay campo de nombre del producto.
    await screen.findByText('Proveedor Uno')
    expect(screen.queryByLabelText(/Nombre del producto/)).toBeNull()
  })
})
