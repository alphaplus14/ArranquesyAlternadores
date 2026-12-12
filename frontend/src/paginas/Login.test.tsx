import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { AxiosError, type AxiosResponse } from 'axios'
import { describe, expect, it, vi } from 'vitest'
import { AvisosProvider } from '../componentes/Avisos'
import Login from './Login'

const entrar = vi.fn()
vi.mock('../auth/AuthProvider', () => ({ useAuth: () => ({ usuario: null, entrar }) }))

describe('Login', () => {
  it('el error de inicio de sesión queda junto al formulario, no en el centro de alertas', async () => {
    const respuesta = { status: 422, data: { message: 'Usuario o contraseña incorrectos.' } } as AxiosResponse
    entrar.mockRejectedValue(new AxiosError('x', '422', undefined, undefined, respuesta))
    const u = userEvent.setup()
    render(<MemoryRouter><AvisosProvider><Login /></AvisosProvider></MemoryRouter>)
    await u.type(screen.getByLabelText('Usuario'), 'admin')
    await u.type(screen.getByLabelText(/^Contraseña/), 'mala')
    await u.click(screen.getByRole('button', { name: 'Entrar' }))
    const error = await screen.findByText(/Si no puede entrar/)
    expect(error.id).toBe('login-error')
    expect(error.getAttribute('role')).toBe('alert')
    expect(error.closest('form')).not.toBeNull()
    expect(document.querySelectorAll('.centro-lista > li')).toHaveLength(0)
    await waitFor(() => expect(screen.getByLabelText('Usuario').getAttribute('aria-describedby')).toContain('login-error'))
  })

  it('S-187: debajo del formulario, el escudo lleva a la página única de información legal', () => {
    render(<MemoryRouter><AvisosProvider><Login /></AvisosProvider></MemoryRouter>)
    const enlace = screen.getByRole('link', { name: 'Información legal' })
    expect(enlace.closest('form')).toBeNull()
    expect(enlace.getAttribute('href')).toBe('/informacion-legal')
  })
})
