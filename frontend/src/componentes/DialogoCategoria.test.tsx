import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// S-24, S-123, S-138: desde «Crear referencia» el flujo «Crear y usar» sigue creando y dejando elegida la categoría.
const post = vi.hoisted(() => vi.fn())
vi.mock('../api/cliente', async (original) => {
  const real = await original<typeof import('../api/cliente')>()
  return { ...real, api: { ...real.api, post } }
})

import DialogoCategoria from './DialogoCategoria'

beforeEach(() => {
  post.mockReset()
  post.mockResolvedValue({ data: { id: 7, nombre: 'Inducidos', admite_codigo_universal: true, nombre_producto: 'INDUCIDO' } })
})

describe('DialogoCategoria desde la referencia', () => {
  it('«Crear y usar» crea con el flag y devuelve la categoría para elegirla', async () => {
    const onCreada = vi.fn()
    const qc = new QueryClient({ defaultOptions: { mutations: { retry: false } } })
    render(<QueryClientProvider client={qc}><DialogoCategoria onCreada={onCreada} onUsar={vi.fn()} onCerrar={vi.fn()} /></QueryClientProvider>)
    const usuario = userEvent.setup()

    expect(screen.getByRole('heading', { name: 'Nueva categoría' })).toBeTruthy()
    await usuario.type(screen.getByLabelText(/^Nombre\*?$/), 'Inducidos')
    await usuario.type(screen.getByLabelText(/Nombre del producto \(singular\)/), 'inducido')
    await usuario.click(screen.getByLabelText('Admite código universal'))
    await usuario.click(screen.getByRole('button', { name: 'Crear y usar' }))

    await waitFor(() => expect(post).toHaveBeenCalledWith('/categorias', { nombre: 'Inducidos', nombre_producto: 'INDUCIDO', admite_codigo_universal: true }))
    await waitFor(() => expect(onCreada).toHaveBeenCalledWith(expect.objectContaining({ id: 7 })))
  })

  it('no se puede crear sin nombre del producto', async () => {
    const qc = new QueryClient()
    render(<QueryClientProvider client={qc}><DialogoCategoria onCreada={vi.fn()} onCerrar={vi.fn()} /></QueryClientProvider>)
    await userEvent.setup().type(screen.getByLabelText(/^Nombre\*?$/), 'Inducidos')
    expect((screen.getByRole('button', { name: 'Crear y usar' }) as HTMLButtonElement).disabled).toBe(true)
  })
})
