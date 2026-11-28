import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// S-106 (RF-04, RF-20; S-85): la descripción se prellena con el nombre de la categoría.
const get = vi.hoisted(() => vi.fn())
vi.mock('../../api/cliente', async (original) => {
  const real = await original<typeof import('../../api/cliente')>()
  return { ...real, api: { ...real.api, get } }
})
vi.mock('../../auth/AuthProvider', () => ({ useAuth: () => ({ tieneRol: () => true, usuario: { rol: 'logistica' } }) }))

import DialogoReferencia from './DialogoReferencia'

beforeEach(() => {
  get.mockReset()
  get.mockImplementation(async (url: string) => {
    if (url === '/categorias') return { data: [
      { id: 1, nombre: 'Arranque', admite_codigo_universal: false },
      { id: 2, nombre: 'Alternador', admite_codigo_universal: false },
    ] }
    if (url === '/referencias/coincidencias') return { data: [] }
    return { data: { data: [] } }
  })
})

async function abrir() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(<QueryClientProvider client={qc}><DialogoReferencia codigo="ABC123" proveedor={{ id: 1, nombre: 'Proveedor Uno' }} onCreada={vi.fn()} onCerrar={vi.fn()} /></QueryClientProvider>)
  await screen.findByRole('option', { name: 'Arranque' })
  return {
    usuario: userEvent.setup(),
    categoria: screen.getByLabelText('Categoría') as HTMLSelectElement,
    descripcion: screen.getByLabelText('Descripción') as HTMLInputElement,
    crear: screen.getByRole('button', { name: /Crear y agregar/ }) as HTMLButtonElement,
  }
}

describe('S-106: descripción con el nombre de la categoría', () => {
  it('elegir categoría prellena «CATEGORIA » en mayúscula', async () => {
    const { usuario, categoria, descripcion } = await abrir()
    await usuario.selectOptions(categoria, 'Arranque')
    expect(descripcion.value).toBe('ARRANQUE ')
  })

  it('cambiar de categoría sin haber escrito reemplaza el prefijo', async () => {
    const { usuario, categoria, descripcion } = await abrir()
    await usuario.selectOptions(categoria, 'Arranque')
    await usuario.selectOptions(categoria, 'Alternador')
    expect(descripcion.value).toBe('ALTERNADOR ')
  })

  it('con texto propio no se pisa al cambiar de categoría', async () => {
    const { usuario, categoria, descripcion } = await abrir()
    await usuario.selectOptions(categoria, 'Arranque')
    await usuario.type(descripcion, 'RENAULT 9')
    await usuario.selectOptions(categoria, 'Alternador')
    expect(descripcion.value).toBe('ARRANQUE RENAULT 9')
  })

  it('con solo el prefijo no deja crear y avisa tras tocar el campo; con texto habilita el precio', async () => {
    const { usuario, categoria, descripcion, crear } = await abrir()
    expect(screen.queryByText(/Agregue el vehículo/)).toBeNull()
    await usuario.selectOptions(categoria, 'Arranque')
    expect(screen.queryByText(/Agregue el vehículo/)).toBeNull()
    await usuario.click(descripcion)
    await usuario.tab()
    expect(await screen.findByText(/Agregue el vehículo o el detalle/)).toBeTruthy()
    expect(crear.disabled).toBe(true)
    await usuario.type(descripcion, 'RENAULT 9')
    await waitFor(() => expect(screen.queryByText(/Agregue el vehículo/)).toBeNull())
    await usuario.type(screen.getByLabelText('Precio de venta'), '50000')
    expect(crear.disabled).toBe(false)
  })
})
