import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// S-108 / S-123 (RF-04, RF-20; S-85): en el diálogo «Crear referencia» del ingreso la descripción NO se prellena (el
// servidor antepone el nombre del producto de la categoría, que aquí se ve como chip) y hay vista previa. S-107: pide el «Costo neto».
const get = vi.hoisted(() => vi.fn())
const post = vi.hoisted(() => vi.fn())
vi.mock('../../api/cliente', async (original) => {
  const real = await original<typeof import('../../api/cliente')>()
  return { ...real, api: { ...real.api, get, post } }
})
vi.mock('../../auth/AuthProvider', () => ({ useAuth: () => ({ tieneRol: () => true, usuario: { rol: 'logistica' } }) }))

import DialogoReferencia from './DialogoReferencia'

beforeEach(() => {
  get.mockReset()
  post.mockReset()
  get.mockImplementation(async (url: string) => {
    if (url === '/categorias') return { data: [
      { id: 1, nombre: 'Arranque', admite_codigo_universal: false, nombre_producto: null },
      { id: 2, nombre: 'Automáticos / solenoides', admite_codigo_universal: false, nombre_producto: 'AUTOMÁTICO' },
      { id: 3, nombre: 'Arranques con producto', admite_codigo_universal: false, nombre_producto: 'ARRANQUE' },
    ] }
    if (url === '/referencias/coincidencias') return { data: [] }
    return { data: { data: [] } }
  })
})

async function abrir() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  const onCreada = vi.fn()
  render(<QueryClientProvider client={qc}><DialogoReferencia codigo="ABC123" proveedor={{ id: 1, nombre: 'Proveedor Uno' }} onCreada={onCreada} onCerrar={vi.fn()} /></QueryClientProvider>)
  await screen.findByRole('option', { name: 'Arranque' })
  return {
    onCreada,
    usuario: userEvent.setup(),
    categoria: screen.getByLabelText('Categoría') as HTMLSelectElement,
    descripcion: screen.getByLabelText('Descripción (vehículo o detalle)') as HTMLInputElement,
    crear: screen.getByRole('button', { name: /Crear y agregar/ }) as HTMLButtonElement,
  }
}

const AYUDA_INICIAL = 'Elija la categoría y escriba el vehículo o el detalle'

describe('S-108: descripción con vista previa (el servidor pone el prefijo)', () => {
  it('nace vacía, con su placeholder; elegir la categoría no la llena', async () => {
    const { usuario, categoria, descripcion } = await abrir()
    expect(descripcion.value).toBe('')
    expect(descripcion.placeholder).toBe('Ej.: RENAULT 9')
    expect(screen.getByText(AYUDA_INICIAL)).toBeTruthy()
    await usuario.selectOptions(categoria, 'Arranque')
    expect(descripcion.value).toBe('')
  })

  it('con nombre del producto muestra el chip fijo y la vista previa; el prefijo cambia al instante con la categoría', async () => {
    const { usuario, categoria, descripcion } = await abrir()
    await usuario.selectOptions(categoria, 'Arranques con producto')
    await usuario.type(descripcion, 'renault 9')
    expect(screen.getByText('ARRANQUE', { selector: '.chip-prefijo' })).toBeTruthy()
    expect(screen.getByText('Se guardará como: ARRANQUE RENAULT 9')).toBeTruthy()
    expect(descripcion.value).toBe('renault 9') // el input conserva solo el detalle

    await usuario.selectOptions(categoria, 'Automáticos / solenoides')
    expect(screen.getByText('AUTOMÁTICO', { selector: '.chip-prefijo' })).toBeTruthy()
    expect(screen.queryByText('ARRANQUE', { selector: '.chip-prefijo' })).toBeNull()
    expect(screen.getByText('Se guardará como: AUTOMÁTICO RENAULT 9')).toBeTruthy()
  })

  it('una categoría sin nombre del producto no pone chip ni vista previa: se comporta como siempre', async () => {
    const { usuario, categoria, descripcion, crear } = await abrir()
    await usuario.selectOptions(categoria, 'Arranque')
    await usuario.type(descripcion, 'renault 9')
    expect(document.querySelector('.chip-prefijo')).toBeNull()
    expect(screen.queryByText(/Se guardará como/)).toBeNull()
    expect(screen.queryByText(AYUDA_INICIAL)).toBeNull()
    expect(crear.disabled).toBe(true) // faltan precio y costo, no la descripción
  })

  it('lo escrito que ya empieza por el nombre del producto no se repite; con solo el nombre avisa y no deja crear', async () => {
    const { usuario, categoria, descripcion, crear } = await abrir()
    await usuario.selectOptions(categoria, 'Arranques con producto')
    await usuario.type(descripcion, 'ARRANQUE RENAULT 9')
    expect(screen.getByText('Se guardará como: ARRANQUE RENAULT 9')).toBeTruthy()

    await usuario.clear(descripcion)
    await usuario.type(descripcion, 'arranque')
    expect(screen.getByText('Agregue el vehículo o el detalle (p. ej. RENAULT 9)')).toBeTruthy()
    expect(crear.disabled).toBe(true)
  })
})

describe('S-108 / S-132: orden y «Costo (opcional)»', () => {
  async function llenarSinCosto() {
    const a = await abrir()
    await a.usuario.selectOptions(a.categoria, 'Arranque')
    await a.usuario.type(a.descripcion, 'RENAULT 9')
    await a.usuario.type(screen.getByLabelText('Precio de venta'), '50000')
    return a
  }

  it('el orden es Categoría → Descripción → Calidad → Precio de venta → Costo (opcional)', async () => {
    await abrir()
    const campos = ['Categoría', 'Descripción', 'Calidad', 'Precio de venta', 'Costo \\(opcional\\)']
    const orden = campos
      .map((e) => ({ e, el: screen.getByLabelText(new RegExp(`^${e}`)) }))
      .sort((a, b) => (a.el.compareDocumentPosition(b.el) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1))
      .map((x) => x.e)
    expect(orden).toEqual(campos)
  })

  it('sin costo deja crear y la ayuda dice que vacío = se escribe en la línea', async () => {
    const { crear } = await llenarSinCosto()
    expect(screen.getByText('Por unidad, antes de IVA y sin descuento. Vacío = se escribe en la línea de la tabla.')).toBeTruthy()
    expect(crear.disabled).toBe(false)
  })

  it('un costo en 0 muestra «El costo neto debe ser mayor que 0» y no deja crear', async () => {
    const { usuario, crear } = await llenarSinCosto()
    await usuario.type(screen.getByLabelText('Costo (opcional)'), '0')
    expect(screen.getByText('El costo neto debe ser mayor que 0')).toBeTruthy()
    expect(crear.disabled).toBe(true)
  })

  it('sin costo crea con costo_inicial null y entrega la referencia sin costo (la línea nace sin costo)', async () => {
    post.mockResolvedValue({ data: { id: 77, codigo_referencia: 'ABC123' } })
    const { usuario, crear, onCreada } = await llenarSinCosto()

    await usuario.click(crear)

    await waitFor(() => expect(onCreada).toHaveBeenCalledTimes(1))
    expect(onCreada).toHaveBeenCalledWith(expect.objectContaining({ id: 77 }), undefined)
    expect(post).toHaveBeenCalledWith('/referencias', expect.objectContaining({ costo_inicial: null }))
  })

  it('con costo lo guarda como costo inicial, sin formato, y lo entrega para la línea', async () => {
    post.mockResolvedValue({ data: { id: 77, codigo_referencia: 'ABC123' } })
    const { usuario, crear, onCreada } = await llenarSinCosto()
    await usuario.type(screen.getByLabelText('Costo (opcional)'), '1250000')
    expect((screen.getByLabelText('Costo (opcional)') as HTMLInputElement).value).toBe('1.250.000')

    await usuario.click(crear)

    await waitFor(() => expect(onCreada).toHaveBeenCalledTimes(1))
    expect(onCreada).toHaveBeenCalledWith(expect.objectContaining({ id: 77 }), 1250000)
    expect(post).toHaveBeenCalledWith('/referencias', expect.objectContaining({ descripcion: 'RENAULT 9', categoria_id: 1, costo_inicial: 1250000 }))
    expect(post).toHaveBeenCalledWith('/referencias', expect.not.objectContaining({ costo_unitario: expect.anything() }))
  })
})
