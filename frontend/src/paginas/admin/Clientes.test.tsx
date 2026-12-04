import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// Botones de acción en Clientes: acciones como botones con nombre accesible, estado como pastilla.
const get = vi.hoisted(() => vi.fn())
const patch = vi.hoisted(() => vi.fn())
vi.mock('../../api/cliente', async (original) => {
  const real = await original<typeof import('../../api/cliente')>()
  return { ...real, api: { ...real.api, get, patch } }
})
vi.mock('../../componentes/Avisos', () => ({ useAvisoTexto: () => undefined, useAviso: () => ({ mostrar: vi.fn() }) }))

import Clientes from './Clientes'

const cliente = (id: number, nombre: string, activo: boolean) => ({ id, nombre, documento: '900', telefono: null, plazo_dias: 30, activo })
const pagina = (data: unknown[]) => ({ data: { data, current_page: 1, last_page: 1, per_page: 25, total: data.length, from: 1, to: data.length } })

beforeEach(() => {
  get.mockReset(); patch.mockReset()
  get.mockResolvedValue(pagina([cliente(1, 'faber', true), cliente(2, 'Taller Norte', false)]))
  patch.mockResolvedValue({ data: {} })
})

function montar() {
  render(<MemoryRouter><QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><Clientes /></QueryClientProvider></MemoryRouter>)
}

describe('Clientes: acciones como botones', () => {
  it('Editar y Desactivar/Activar son botones con el nombre del cliente; el estado es una pastilla', async () => {
    montar()
    const fila = (await screen.findByText('faber')).closest('tr')!
    expect(within(fila).getByRole('button', { name: 'Editar · faber' })).toBeTruthy()
    expect(within(fila).getByRole('button', { name: 'Desactivar · faber' })).toBeTruthy()
    expect(within(fila).getByText('Activo').className).toContain('chip')
    expect(document.querySelector('.tabla-clientes .enlace')).toBeNull()

    const inactivo = screen.getByText('Taller Norte').closest('tr')!
    expect(within(inactivo).getByText('Inactivo').className).toContain('chip')
    expect(within(inactivo).getByRole('button', { name: 'Activar · Taller Norte' })).toBeTruthy()
  })

  it('Desactivar cambia el estado del cliente con el mismo PATCH de antes (sin confirmación nueva)', async () => {
    montar()
    await userEvent.click(await screen.findByRole('button', { name: 'Desactivar · faber' }))
    expect(patch).toHaveBeenCalledWith('/clientes/1', { activo: false })
  })

  it('Editar abre la fila con Guardar y Cancelar como botones', async () => {
    montar()
    await userEvent.click(await screen.findByRole('button', { name: 'Editar · faber' }))
    expect(screen.getByRole('button', { name: 'Guardar los cambios de faber' })).toBeTruthy()
    await userEvent.click(screen.getByRole('button', { name: 'Cancelar la edición de faber' }))
    expect(screen.getByRole('button', { name: 'Editar · faber' })).toBeTruthy()
  })

  it('el formulario trae etiquetas visibles y el plazo por defecto de 30 días', async () => {
    montar()
    expect(await screen.findByLabelText(/^Nombre/, { selector: 'form input' })).toBeTruthy()
    expect((screen.getByLabelText('Plazo (días)') as HTMLInputElement).value).toBe('30')
    expect(screen.getByLabelText('Documento (opcional)')).toBeTruthy()
    expect(screen.getByLabelText('Teléfono (opcional)')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Crear cliente' }).className).toContain('primario')
  })
})
