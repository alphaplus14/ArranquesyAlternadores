import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// Botones de acción en Clientes: acciones como botones con nombre accesible, estado como pastilla.
const get = vi.hoisted(() => vi.fn())
const patch = vi.hoisted(() => vi.fn())
const post = vi.hoisted(() => vi.fn())
const mostrar = vi.hoisted(() => vi.fn())
vi.mock('../../api/cliente', async (original) => {
  const real = await original<typeof import('../../api/cliente')>()
  return { ...real, api: { ...real.api, get, patch, post } }
})
vi.mock('../../componentes/Avisos', () => ({ useAvisoTexto: () => undefined, useAviso: () => ({ mostrar }) }))

import Clientes from './Clientes'

const cliente = (id: number, nombre: string, activo: boolean) => ({ id, nombre, documento: '900', telefono: null, plazo_dias: 30, activo })
const pagina = (data: unknown[]) => ({ data: { data, current_page: 1, last_page: 1, per_page: 25, total: data.length, from: 1, to: data.length } })

beforeEach(() => {
  get.mockReset(); patch.mockReset(); post.mockReset(); mostrar.mockReset()
  get.mockResolvedValue(pagina([cliente(1, 'faber', true), cliente(2, 'Taller Norte', false)]))
  patch.mockResolvedValue({ data: {} })
  post.mockResolvedValue({ data: cliente(3, 'Taller Sur', true) })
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

})

const modal = () => within(screen.getByRole('dialog', { name: 'Agregar cliente' }))
const sinModal = () => expect(screen.queryByRole('dialog', { name: 'Agregar cliente' })).toBeNull()

async function abrirAlta() {
  montar()
  const usuario = userEvent.setup()
  const boton = await screen.findByRole('button', { name: 'Agregar cliente' })
  await usuario.click(boton)
  return { usuario, boton }
}

/** Un 422 de Laravel, como lo devuelve el backend. */
async function error422(errors: Record<string, string[]>) {
  const { AxiosError } = await import('axios')
  return Object.assign(new AxiosError('422'), { response: { status: 422, data: { message: Object.values(errors)[0][0], errors } } })
}

describe('S-171: «Agregar cliente» abre una modal en lugar del formulario abierto', () => {
  it('S-171: al entrar no hay formulario abierto; solo el botón primario «Agregar cliente»', async () => {
    montar()
    const boton = await screen.findByRole('button', { name: 'Agregar cliente' })
    expect(boton.className).toContain('primario')
    expect(screen.queryByRole('heading', { name: 'Nuevo cliente' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Crear cliente' })).toBeNull()
    expect(document.querySelector('form')).toBeNull()
    sinModal()
  })

  it('S-171: el botón abre la modal con etiquetas visibles y el plazo por defecto de 30 días', async () => {
    await abrirAlta()
    const nombre = modal().getByLabelText(/^Nombre/) as HTMLInputElement
    expect(nombre.required).toBe(true)
    expect(nombre.maxLength).toBe(150)
    expect((modal().getByLabelText(/^Documento \(opcional\)/) as HTMLInputElement).maxLength).toBe(30)
    const telefono = modal().getByLabelText(/^Teléfono \(opcional\)/) as HTMLInputElement
    expect(telefono.maxLength).toBe(30)
    expect(telefono.getAttribute('inputmode')).toBe('tel')
    const plazo = modal().getByLabelText(/^Plazo en días/) as HTMLInputElement
    expect(plazo.value).toBe('30')
    expect(plazo.min).toBe('0')
    expect(plazo.max).toBe('365')
    expect(document.activeElement).toBe(nombre)
  })

  it('S-171: enviar llama a POST /clientes con el mismo payload; al guardar se cierra, refresca la lista, avisa y devuelve el foco', async () => {
    const { usuario, boton } = await abrirAlta()
    const consultas = get.mock.calls.length
    await usuario.type(modal().getByLabelText(/^Nombre/), '  Taller Sur ')
    await usuario.type(modal().getByLabelText(/^Documento/), ' 901 ')
    await usuario.click(modal().getByRole('button', { name: 'Agregar cliente' }))

    expect(post).toHaveBeenCalledTimes(1)
    expect(post).toHaveBeenCalledWith('/clientes', { nombre: 'Taller Sur', documento: '901', telefono: null, plazo_dias: 30 })
    await waitFor(() => sinModal())
    await waitFor(() => expect(get.mock.calls.length).toBeGreaterThan(consultas))
    expect(mostrar).toHaveBeenCalledWith('ok', 'Cliente Taller Sur agregado.', undefined, 5000)
    expect(document.activeElement).toBe(boton)

    // El formulario queda vacío para la próxima vez.
    await usuario.click(boton)
    expect((modal().getByLabelText(/^Nombre/) as HTMLInputElement).value).toBe('')
    expect((modal().getByLabelText(/^Plazo en días/) as HTMLInputElement).value).toBe('30')
  })

  it('S-171: con el plazo vacío no se envía plazo_dias (lo pone el sistema)', async () => {
    const { usuario } = await abrirAlta()
    await usuario.type(modal().getByLabelText(/^Nombre/), 'Taller Sur')
    await usuario.type(modal().getByLabelText(/^Teléfono/), '3001234567')
    await usuario.clear(modal().getByLabelText(/^Plazo en días/))
    await usuario.click(modal().getByRole('button', { name: 'Agregar cliente' }))
    expect(post).toHaveBeenCalledWith('/clientes', { nombre: 'Taller Sur', documento: null, telefono: '3001234567' })
  })

  it('S-171: sin nombre no se puede enviar', async () => {
    const { usuario } = await abrirAlta()
    const enviar = modal().getByRole('button', { name: 'Agregar cliente' }) as HTMLButtonElement
    expect(enviar.disabled).toBe(true)
    await usuario.type(modal().getByLabelText(/^Nombre/), '   ')
    expect(enviar.disabled).toBe(true)
    expect(post).not.toHaveBeenCalled()
  })

  it('S-171: un 422 del servidor se ve junto a su campo dentro de la modal y no la cierra', async () => {
    post.mockRejectedValueOnce(await error422({ documento: ['Ya existe un cliente con ese documento.'] }))
    const { usuario } = await abrirAlta()
    await usuario.type(modal().getByLabelText(/^Nombre/), 'Taller Sur')
    await usuario.type(modal().getByLabelText(/^Documento/), '900')
    await usuario.click(modal().getByRole('button', { name: 'Agregar cliente' }))

    expect(await modal().findByText('Ya existe un cliente con ese documento.')).toBeTruthy()
    expect(modal().getByLabelText(/^Documento/).getAttribute('aria-invalid')).toBe('true')
    expect((modal().getByLabelText(/^Nombre/) as HTMLInputElement).value).toBe('Taller Sur')
    expect(mostrar).not.toHaveBeenCalled()

    // Al corregir el campo, el error se va.
    await usuario.type(modal().getByLabelText(/^Documento/), '1')
    expect(modal().queryByText('Ya existe un cliente con ese documento.')).toBeNull()
  })

  it('S-171: Cancelar, Escape y la X cierran sin crear nada', async () => {
    const { usuario, boton } = await abrirAlta()
    await usuario.click(modal().getByRole('button', { name: 'Cancelar' }))
    sinModal()

    await usuario.click(boton)
    await usuario.keyboard('{Escape}')
    sinModal()

    await usuario.click(boton)
    await usuario.click(modal().getByRole('button', { name: 'Cerrar' }))
    sinModal()

    // Con datos escritos, Cancelar pregunta antes de perderlos (igual que las demás modales).
    await usuario.click(boton)
    await usuario.type(modal().getByLabelText(/^Nombre/), 'Taller Sur')
    await usuario.click(modal().getByRole('button', { name: 'Cancelar' }))
    await usuario.click(screen.getByRole('button', { name: 'Salir sin guardar' }))
    sinModal()
    expect(post).not.toHaveBeenCalled()
  })
})
