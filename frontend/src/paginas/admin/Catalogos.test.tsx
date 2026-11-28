import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AvisosProvider } from '../../componentes/Avisos'

// S-108 (RF-01, RF-11; S-85): el administrador fija el «prefijo de descripción» de una categoría.
const get = vi.hoisted(() => vi.fn())
const patch = vi.hoisted(() => vi.fn())
vi.mock('../../api/cliente', async (original) => {
  const real = await original<typeof import('../../api/cliente')>()
  return { ...real, api: { ...real.api, get, patch } }
})

import Catalogos from './Catalogos'

beforeEach(() => {
  get.mockReset()
  patch.mockReset()
  get.mockImplementation(async (url: string) => {
    if (url === '/categorias') return { data: [
      { id: 1, nombre: 'Arranque', admite_codigo_universal: false, prefijo_descripcion: null },
      { id: 2, nombre: 'Automáticos / solenoides', admite_codigo_universal: true, prefijo_descripcion: 'AUTOMÁTICO' },
    ] }
    if (url === '/proveedores') return { data: [] }
    return { data: { data: [] } }
  })
  patch.mockResolvedValue({ data: {} })
})

async function abrirCategorias() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  render(<QueryClientProvider client={qc}><AvisosProvider><Catalogos /></AvisosProvider></QueryClientProvider>)
  const usuario = userEvent.setup()
  await usuario.click(await screen.findByRole('tab', { name: /Categorías/ }))
  await screen.findByText('Automáticos / solenoides')
  return usuario
}

describe('S-108: prefijo de descripción de la categoría', () => {
  it('la tabla muestra el prefijo propio o «Usa el nombre»', async () => {
    await abrirCategorias()
    expect(screen.getByRole('columnheader', { name: 'Prefijo de descripción' })).toBeTruthy()
    expect(screen.getByText('AUTOMÁTICO')).toBeTruthy()
    expect(screen.getByText('Usa el nombre')).toBeTruthy()
  })

  it('editar una categoría trae su prefijo, explica «vacío = el nombre» y lo guarda junto con el nombre', async () => {
    const usuario = await abrirCategorias()
    await usuario.click(screen.getByRole('button', { name: 'Editar Arranque' }))

    const prefijo = screen.getByLabelText('Prefijo de descripción de Arranque') as HTMLInputElement
    expect(prefijo.value).toBe('')
    expect(screen.getByText('Texto que se antepone a la descripción de las referencias nuevas. Vacío = el nombre de la categoría')).toBeTruthy()

    await usuario.type(prefijo, 'arranque de moto')
    await usuario.click(screen.getByRole('button', { name: 'Guardar' }))

    await waitFor(() => expect(patch).toHaveBeenCalledTimes(1))
    expect(patch).toHaveBeenCalledWith('/categorias/1', { nombre: 'Arranque', prefijo_descripcion: 'arranque de moto' })
  })

  it('dejar el prefijo vacío lo quita (se envía vacío y el servidor lo guarda como null)', async () => {
    const usuario = await abrirCategorias()
    await usuario.click(screen.getByRole('button', { name: 'Editar Automáticos / solenoides' }))
    const prefijo = screen.getByLabelText('Prefijo de descripción de Automáticos / solenoides') as HTMLInputElement
    expect(prefijo.value).toBe('AUTOMÁTICO')
    await usuario.clear(prefijo)
    await usuario.click(screen.getByRole('button', { name: 'Guardar' }))

    await waitFor(() => expect(patch).toHaveBeenCalledWith('/categorias/2', { nombre: 'Automáticos / solenoides', prefijo_descripcion: '' }))
  })

  it('los proveedores se siguen renombrando solo por nombre', async () => {
    get.mockImplementation(async (url: string) => (url === '/proveedores'
      ? { data: [{ id: 9, nombre: 'Proveedor Uno', nit: '1', asesor: null, plazo_dias: 30 }] }
      : { data: [] }))
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    render(<QueryClientProvider client={qc}><AvisosProvider><Catalogos /></AvisosProvider></QueryClientProvider>)
    // Los proveedores se editan con su diálogo propio (S-29): aquí no hay campo de prefijo.
    await screen.findByText('Proveedor Uno')
    expect(screen.queryByLabelText(/Prefijo de descripción/)).toBeNull()
  })
})
