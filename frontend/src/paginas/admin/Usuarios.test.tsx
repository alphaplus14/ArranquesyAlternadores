import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// S-171: «Agregar usuario» abre una modal en lugar de la tarjeta «Nuevo usuario» con los campos abiertos.
const get = vi.hoisted(() => vi.fn())
const post = vi.hoisted(() => vi.fn())
const patch = vi.hoisted(() => vi.fn())
const mostrar = vi.hoisted(() => vi.fn())
vi.mock('../../api/cliente', async (original) => {
  const real = await original<typeof import('../../api/cliente')>()
  return { ...real, api: { ...real.api, get, post, patch } }
})
vi.mock('../../componentes/Avisos', () => ({ useAvisoTexto: () => undefined, useAviso: () => ({ mostrar }) }))
vi.mock('../../auth/AuthProvider', () => ({
  useAuth: () => ({ usuario: { id: 1, name: 'Admin', usuario: 'admin', rol: 'admin', preferencias: {} } }),
}))

import Usuarios from './Usuarios'

const pagina = (data: unknown[]) => ({ data: { data, current_page: 1, last_page: 1, per_page: 50, total: data.length, from: 1, to: data.length } })

beforeEach(() => {
  get.mockReset(); post.mockReset(); patch.mockReset(); mostrar.mockReset()
  get.mockResolvedValue(pagina([
    { id: 1, name: 'Admin', usuario: 'admin', rol: 'admin', activo: true },
    { id: 2, name: 'Ana Ruiz', usuario: 'ana', rol: 'mostrador', activo: true },
  ]))
  post.mockResolvedValue({ data: { id: 3 } })
  patch.mockResolvedValue({ data: {} })
})

function montar() {
  render(<MemoryRouter><QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><Usuarios /></QueryClientProvider></MemoryRouter>)
}

const modal = () => within(screen.getByRole('dialog', { name: 'Agregar usuario' }))
const sinModal = () => expect(screen.queryByRole('dialog', { name: 'Agregar usuario' })).toBeNull()

async function abrirAlta() {
  montar()
  const usuario = userEvent.setup()
  const boton = await screen.findByRole('button', { name: 'Agregar usuario' })
  await usuario.click(boton)
  return { usuario, boton }
}

/** Llena la modal; `repetida` por defecto es la misma contraseña. */
async function llenar(usuario: ReturnType<typeof userEvent.setup>, { repetida = 'secreta123', rol }: { repetida?: string; rol?: string } = {}) {
  await usuario.type(modal().getByLabelText(/^Nombre/), 'Pedro Gómez')
  await usuario.type(modal().getByLabelText(/^Usuario/), 'Pedro Gomez')
  await usuario.type(modal().getByLabelText(/^Contraseña/), 'secreta123')
  await usuario.type(modal().getByLabelText(/^Repita la contraseña/), repetida)
  if (rol) await usuario.selectOptions(modal().getByLabelText(/^Rol/), rol)
}

/** Un 422 de Laravel, como lo devuelve el backend. */
async function error422(errors: Record<string, string[]>) {
  const { AxiosError } = await import('axios')
  return Object.assign(new AxiosError('422'), { response: { status: 422, data: { message: Object.values(errors)[0][0], errors } } })
}

describe('S-171: «Agregar usuario» abre una modal', () => {
  it('S-171: al entrar no hay formulario abierto; solo el botón primario «Agregar usuario» y el listado de siempre', async () => {
    montar()
    const boton = await screen.findByRole('button', { name: 'Agregar usuario' })
    expect(boton.className).toContain('primario')
    expect(screen.queryByRole('heading', { name: 'Nuevo usuario' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Crear usuario' })).toBeNull()
    expect(document.querySelector('form')).toBeNull()
    sinModal()
    // El listado sigue igual: rol editable, cambio de clave y activar o desactivar.
    expect(await screen.findByRole('combobox', { name: 'Rol de Ana Ruiz' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Cambiar contraseña de Ana Ruiz' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Desactivar a Ana Ruiz' })).toBeTruthy()
  })

  it('S-171: el botón abre la modal con cada campo con su etiqueta visible y los mismos roles', async () => {
    await abrirAlta()
    const nombre = modal().getByLabelText(/^Nombre/) as HTMLInputElement
    expect(nombre.required).toBe(true)
    expect(document.activeElement).toBe(nombre)
    expect((modal().getByLabelText(/^Usuario/) as HTMLInputElement).required).toBe(true)
    const clave = modal().getByLabelText(/^Contraseña/) as HTMLInputElement
    expect(clave.type).toBe('password')
    expect(clave.minLength).toBe(8)
    expect((modal().getByLabelText(/^Repita la contraseña/) as HTMLInputElement).type).toBe('password')
    const rol = modal().getByLabelText(/^Rol/) as HTMLSelectElement
    expect(rol.value).toBe('mostrador')
    expect([...rol.options].map((o) => o.textContent)).toEqual(['Administrador', 'Logística', 'Mostrador', 'Contable'])
    for (const campo of modal().getAllByRole('textbox')) expect(campo.getAttribute('placeholder')).toBeNull()
  })

  it('S-171: enviar llama a POST /usuarios con el mismo payload (usuario normalizado); al guardar se cierra, refresca, avisa y devuelve el foco', async () => {
    const { usuario, boton } = await abrirAlta()
    const consultas = get.mock.calls.length
    await llenar(usuario, { rol: 'logistica' })
    expect((modal().getByLabelText(/^Usuario/) as HTMLInputElement).value).toBe('pedrogomez')
    await usuario.click(modal().getByRole('button', { name: 'Agregar usuario' }))

    expect(post).toHaveBeenCalledTimes(1)
    expect(post).toHaveBeenCalledWith('/usuarios', { name: 'Pedro Gómez', usuario: 'pedrogomez', password: 'secreta123', rol: 'logistica' })
    await waitFor(() => sinModal())
    await waitFor(() => expect(get.mock.calls.length).toBeGreaterThan(consultas))
    expect(mostrar).toHaveBeenCalledWith('ok', 'Usuario Pedro Gómez agregado.', undefined, 5000)
    expect(document.activeElement).toBe(boton)

    // El formulario queda vacío para la próxima vez.
    await usuario.click(boton)
    expect((modal().getByLabelText(/^Nombre/) as HTMLInputElement).value).toBe('')
    expect((modal().getByLabelText(/^Contraseña/) as HTMLInputElement).value).toBe('')
    expect((modal().getByLabelText(/^Rol/) as HTMLSelectElement).value).toBe('mostrador')
  })

  it('S-171: si las contraseñas no coinciden, se avisa en la modal y no se envía', async () => {
    const { usuario } = await abrirAlta()
    await llenar(usuario, { repetida: 'secreta124' })
    await usuario.click(modal().getByRole('button', { name: 'Agregar usuario' }))

    expect(modal().getByText(/Las dos contraseñas no coinciden/)).toBeTruthy()
    expect(modal().getByLabelText(/^Repita la contraseña/).getAttribute('aria-invalid')).toBe('true')
    expect(post).not.toHaveBeenCalled()

    // Al igualarlas, el aviso se va y ya se puede enviar.
    await usuario.clear(modal().getByLabelText(/^Repita la contraseña/))
    await usuario.type(modal().getByLabelText(/^Repita la contraseña/), 'secreta123')
    expect(modal().queryByText(/Las dos contraseñas no coinciden/)).toBeNull()
    await usuario.click(modal().getByRole('button', { name: 'Agregar usuario' }))
    expect(post).toHaveBeenCalledTimes(1)
  })

  it('S-171: un 422 del servidor («usuario ya existe») se ve junto a su campo y la modal no se cierra', async () => {
    post.mockRejectedValueOnce(await error422({ usuario: ['Ya existe una cuenta con ese usuario.'] }))
    const { usuario } = await abrirAlta()
    await llenar(usuario)
    await usuario.click(modal().getByRole('button', { name: 'Agregar usuario' }))

    expect(await modal().findByText('Ya existe una cuenta con ese usuario.')).toBeTruthy()
    expect(modal().getByLabelText(/^Usuario/).getAttribute('aria-invalid')).toBe('true')
    expect((modal().getByLabelText(/^Nombre/) as HTMLInputElement).value).toBe('Pedro Gómez')
    expect(mostrar).not.toHaveBeenCalled()
  })

  it('S-171: Cancelar, Escape y la X cierran sin crear nada', async () => {
    const { usuario, boton } = await abrirAlta()
    await usuario.click(modal().getByRole('button', { name: 'Cancelar' }))
    sinModal()
    expect(document.activeElement).toBe(boton)

    await usuario.click(boton)
    await usuario.keyboard('{Escape}')
    sinModal()

    await usuario.click(boton)
    await usuario.click(modal().getByRole('button', { name: 'Cerrar' }))
    sinModal()

    // Con datos escritos, Cancelar pregunta antes de perderlos (igual que las demás modales).
    await usuario.click(boton)
    await llenar(usuario)
    await usuario.click(modal().getByRole('button', { name: 'Cancelar' }))
    await usuario.click(screen.getByRole('button', { name: 'Salir sin guardar' }))
    sinModal()
    expect(post).not.toHaveBeenCalled()
  })

  it('S-171: mientras se guarda, el botón dice «Guardando…», no admite doble envío y la modal no se cierra', async () => {
    let resolver: (v: unknown) => void = () => {}
    post.mockReturnValueOnce(new Promise((r) => { resolver = r }))
    const { usuario } = await abrirAlta()
    await llenar(usuario)
    await usuario.click(modal().getByRole('button', { name: 'Agregar usuario' }))

    const enviando = modal().getByRole('button', { name: 'Guardando…' }) as HTMLButtonElement
    expect(enviando.disabled).toBe(true)
    expect((modal().getByRole('button', { name: 'Cancelar' }) as HTMLButtonElement).disabled).toBe(true)
    await usuario.keyboard('{Escape}')
    expect(screen.getByRole('dialog', { name: 'Agregar usuario' })).toBeTruthy()
    expect(post).toHaveBeenCalledTimes(1)

    resolver({ data: { id: 3 } })
    await waitFor(() => sinModal())
  })
})
