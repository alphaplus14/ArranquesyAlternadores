import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { describe, expect, it, vi } from 'vitest'
import type { Proveedor } from '../api/tipos'
import DialogoProveedor from './DialogoProveedor'

// RF-04 / RF-20 (S-24): el DV del NIT aparece solo; el nombre y el plazo se digitan a mano.
vi.mock('../api/cliente', async (original) => {
  const real = await original<typeof import('../api/cliente')>()
  return { ...real, api: { ...real.api, post: vi.fn(), patch: vi.fn() } }
})

function abrir(opciones: { proveedor?: Proveedor; lista?: Proveedor[]; onUsar?: (id: number) => void } = {}) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  if (opciones.lista) qc.setQueryData(['proveedores'], opciones.lista)
  render(
    <QueryClientProvider client={qc}>
      <DialogoProveedor proveedor={opciones.proveedor} onGuardado={() => {}} onUsar={opciones.onUsar} onCerrar={() => {}} />
    </QueryClientProvider>,
  )
  return userEvent.setup()
}

const campoNit = () => screen.getByLabelText(/^NIT/)

describe('RF-04 / RF-20: DialogoProveedor y el dígito de verificación', () => {
  it('muestra «—» y, al digitar el NIT, solo el DV calculado', async () => {
    const usuario = abrir()
    const salida = screen.getByTestId('dv-nit')
    expect(salida.textContent).toBe('Dígito de verificación: —')
    expect(salida.getAttribute('aria-live')).toBe('polite')

    await usuario.type(campoNit(), '1234')
    expect(salida.textContent).toBe('Dígito de verificación: —')
    await usuario.clear(campoNit())
    await usuario.type(campoNit(), '900.123.456')
    expect(salida.textContent).toBe('Dígito de verificación: 8')
    await usuario.clear(campoNit())
    await usuario.type(campoNit(), '1234567890123456')
    expect(salida.textContent).toBe('Dígito de verificación: —')
  })

  it('un DV pegado que no coincide marca el NIT con el valor correcto y bloquea Crear', async () => {
    const usuario = abrir()
    await usuario.type(screen.getByLabelText(/^Nombre\*?$/), 'Ochoa')
    await usuario.type(campoNit(), '900123456-7')

    expect(campoNit().getAttribute('aria-invalid')).toBe('true')
    expect(screen.getByText('El dígito de verificación no coincide: debería ser 8.')).toBeTruthy()
    expect((screen.getByRole('button', { name: 'Crear' }) as HTMLButtonElement).disabled).toBe(true)

    await usuario.clear(campoNit())
    await usuario.type(campoNit(), '900123456-8')
    expect(campoNit().getAttribute('aria-invalid')).toBe('false')
    expect((screen.getByRole('button', { name: 'Crear' }) as HTMLButtonElement).disabled).toBe(false)
  })

  it('el plazo en días nace vacío y el nombre no se prellena desde el NIT', () => {
    abrir()
    expect((screen.getByLabelText(/Plazo de pago en días/) as HTMLInputElement).value).toBe('')
    expect((screen.getByLabelText(/^Nombre\*?$/) as HTMLInputElement).value).toBe('')
  })

  it('avisa mientras se digita que el NIT ya existe y ofrece usar ese proveedor', async () => {
    const onUsar = vi.fn()
    const usuario = abrir({ lista: [{ id: 7, nombre: 'Repuestos Ochoa', nit: '900.123.456-8', dv: 8 }], onUsar })

    expect(screen.queryByText(/Ya existe el proveedor/)).toBeNull()
    await usuario.type(campoNit(), '900123456')
    expect(screen.getByRole('alert').textContent).toContain('Ya existe el proveedor Repuestos Ochoa')
    await usuario.click(screen.getByRole('button', { name: 'Usar ese proveedor' }))
    expect(onUsar).toHaveBeenCalledWith(7)
  })

  it('al editar no se avisa contra sí mismo y un NIT antiguo sin cambios no se exige de nuevo', async () => {
    const propio: Proveedor = { id: 3, nombre: 'Antiguo', nit: '800.1', dv: null }
    const usuario = abrir({ proveedor: propio, lista: [propio] })

    expect(screen.queryByText(/Ya existe el proveedor/)).toBeNull()
    expect((screen.getByRole('button', { name: 'Guardar' }) as HTMLButtonElement).disabled).toBe(false)
    await usuario.clear(campoNit())
    await usuario.type(campoNit(), '12')
    expect((screen.getByRole('button', { name: 'Guardar' }) as HTMLButtonElement).disabled).toBe(true)
  })
})
