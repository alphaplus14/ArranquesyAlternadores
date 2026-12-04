import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// S-108 / S-123 (RF-01, RF-04, RF-20; S-85): Nueva y Editar referencia. La descripción NO se prellena: el servidor le
// antepone el nombre del producto de la categoría (chip fijo); aquí se escribe solo el vehículo o el detalle.
const get = vi.hoisted(() => vi.fn())
const post = vi.hoisted(() => vi.fn())
const put = vi.hoisted(() => vi.fn())
vi.mock('../api/cliente', async (original) => {
  const real = await original<typeof import('../api/cliente')>()
  return { ...real, api: { ...real.api, get, post, put } }
})
vi.mock('../auth/AuthProvider', () => ({ useAuth: () => ({ tieneRol: () => true, usuario: { rol: 'logistica' } }) }))

import { FormularioReferencia } from './inventario/FormularioReferencia'

beforeEach(() => {
  get.mockReset()
  post.mockReset()
  put.mockReset()
  get.mockImplementation(async (url: string) => {
    if (url === '/categorias') return { data: [
      { id: 1, nombre: 'Arranque', admite_codigo_universal: false, nombre_producto: null },
      { id: 2, nombre: 'Automáticos / solenoides', admite_codigo_universal: true, nombre_producto: 'AUTOMÁTICO' },
      { id: 3, nombre: 'Reguladores', admite_codigo_universal: false, nombre_producto: 'REGULADOR' },
      { id: 4, nombre: 'Alternadores', admite_codigo_universal: false, nombre_producto: 'ALTERNADOR' },
    ] }
    if (url === '/proveedores') return { data: [{ id: 1, nombre: 'Proveedor Uno', nit: '1', asesor: null, plazo_dias: 30 }] }
    if (url === '/referencias/coincidencias') return { data: [] }
    return { data: { data: [] } }
  })
})

const VACIO = {
  codigo_referencia: '', codigo_fabricante: '', calidad: '' as const, proveedor_id: '', categoria_id: '',
  codigo_universal_id: '', descripcion: '', precio_venta: '', costo_inicial: '', stock_minimo: '',
}

async function abrir(id: number | null, inicial = VACIO) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  render(
    <MemoryRouter>
      <QueryClientProvider client={qc}>
        <FormularioReferencia id={id} inicial={inicial} onListo={vi.fn()} onCerrar={vi.fn()} />
      </QueryClientProvider>
    </MemoryRouter>,
  )
  await screen.findByRole('option', { name: 'Arranque' })
  return {
    usuario: userEvent.setup(),
    categoria: screen.getByLabelText('Categoría') as HTMLSelectElement,
    descripcion: screen.getByLabelText('Descripción (vehículo o detalle)') as HTMLInputElement,
    guardar: screen.getByRole('button', { name: 'Guardar' }) as HTMLButtonElement,
  }
}

/** Orden en pantalla de los campos del formulario (por su etiqueta). */
function ordenDe(etiquetas: string[]) {
  return etiquetas
    .map((e) => ({ e, el: screen.getByLabelText(new RegExp(`^${e}`)) }))
    .sort((a, b) => (a.el.compareDocumentPosition(b.el) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1))
    .map((x) => x.e)
}

const AYUDA_INICIAL = 'Elija la categoría y escriba el vehículo o el detalle'

describe('S-108 / S-123: Nueva referencia', () => {
  it('al crear, la grilla se lee por filas: Referencia | Código de barras · Categoría | Calidad · Descripción | Proveedor · Precio | Stock mínimo (S-128)', async () => {
    await abrir(null)
    const esperado = ['Referencia del proveedor', 'Código de barras o QR', 'Categoría', 'Calidad', 'Descripción', 'Proveedor', 'Precio de venta', 'Stock mínimo']
    expect(ordenDe([...esperado].reverse())).toEqual(esperado)
  })

  it('S-128: usa la variante compacta en grilla de 2 columnas y el foco empieza en Referencia del proveedor', async () => {
    await abrir(null)
    expect(document.querySelector('.referencia-modal')).not.toBeNull()
    expect(document.querySelectorAll('.referencia-grilla > label, .referencia-grilla > div, .referencia-grilla > p').length).toBeGreaterThanOrEqual(8)
    await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText(/^Referencia del proveedor/)))
  })

  it('al editar se conserva el orden de siempre (códigos, descripción, calidad, proveedor, categoría)', async () => {
    await abrir(5, { ...VACIO, codigo_referencia: 'RN-1', descripcion: 'ARRANQUE RENAULT 9', categoria_id: '1', proveedor_id: '1', precio_venta: '50.000' })
    const esperado = ['Referencia del proveedor', 'Código de barras o QR', 'Descripción', 'Calidad', 'Proveedor', 'Categoría', 'Precio de venta', 'Stock mínimo']
    expect(ordenDe([...esperado].reverse())).toEqual(esperado)
  })

  it('el foco empieza en «Referencia del proveedor»', async () => {
    await abrir(null)
    await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText(/^Referencia del proveedor/)))
  })

  it('la descripción nace vacía, con su placeholder, y elegir la categoría no la llena; Guardar queda deshabilitado', async () => {
    const { usuario, categoria, descripcion, guardar } = await abrir(null)
    expect(descripcion.value).toBe('')
    expect(descripcion.placeholder).toBe('Ej.: RENAULT 9')
    expect(screen.getByText(AYUDA_INICIAL)).toBeTruthy()
    expect(guardar.disabled).toBe(true)

    await usuario.selectOptions(categoria, 'Reguladores')
    expect(descripcion.value).toBe('')
    expect(screen.getByText('Escriba el vehículo o el detalle (p. ej. RENAULT 9)')).toBeTruthy()
    expect(screen.queryByText(AYUDA_INICIAL)).toBeNull()
    expect(guardar.disabled).toBe(true)
  })

  it('con nombre del producto: chip fijo «REGULADOR», el input solo lleva el detalle y la vista previa dice «Se guardará como: REGULADOR MAZDA 3»', async () => {
    const { usuario, categoria, descripcion, guardar } = await abrir(null, { ...VACIO, codigo_referencia: 'RG-9', proveedor_id: '1' })
    await usuario.selectOptions(categoria, 'Reguladores')
    await usuario.type(descripcion, 'mazda 3')

    expect(screen.getByText('REGULADOR', { selector: '.chip-prefijo' })).toBeTruthy()
    const vista = screen.getByText('Se guardará como: REGULADOR MAZDA 3')
    expect(vista.getAttribute('aria-live')).toBe('polite')
    expect(descripcion.value).toBe('mazda 3') // el campo conserva lo escrito: el prefijo lo pone el servidor
    await usuario.type(screen.getByLabelText('Precio de venta'), '50000')
    expect(guardar.disabled).toBe(false) // S-132: el costo es opcional

    post.mockResolvedValue({ data: {} })
    await usuario.click(guardar)
    await waitFor(() => expect(post).toHaveBeenCalledTimes(1))
    expect(post.mock.calls[0][1]).toMatchObject({ descripcion: 'mazda 3', categoria_id: '3' }) // el servidor completa el prefijo
  })

  it('al cambiar de categoría el chip y la vista previa se actualizan al instante', async () => {
    const { usuario, categoria, descripcion } = await abrir(null)
    await usuario.selectOptions(categoria, 'Reguladores')
    await usuario.type(descripcion, 'mazda 3')
    await usuario.selectOptions(categoria, 'Alternadores')
    expect(screen.getByText('ALTERNADOR', { selector: '.chip-prefijo' })).toBeTruthy()
    expect(screen.queryByText('REGULADOR', { selector: '.chip-prefijo' })).toBeNull()
    expect(screen.getByText('Se guardará como: ALTERNADOR MAZDA 3')).toBeTruthy()
    expect(descripcion.value).toBe('mazda 3')
  })

  it('una categoría sin nombre del producto no pone chip ni vista previa y se comporta como siempre', async () => {
    const { usuario, categoria, descripcion } = await abrir(null)
    await usuario.selectOptions(categoria, 'Arranque')
    await usuario.type(descripcion, 'renault 9')
    expect(document.querySelector('.chip-prefijo')).toBeNull()
    expect(screen.queryByText(/Se guardará como/)).toBeNull()
    expect(screen.queryByText(AYUDA_INICIAL)).toBeNull()
  })

  it('lo escrito que ya empieza por el nombre del producto no se repite en la vista previa', async () => {
    const { usuario, categoria, descripcion } = await abrir(null)
    await usuario.selectOptions(categoria, 'Reguladores')
    await usuario.type(descripcion, 'REGULADOR MAZDA 3')
    expect(screen.getByText('Se guardará como: REGULADOR MAZDA 3')).toBeTruthy()
  })

  it('sin categoría, o con solo el nombre del producto escrito, no deja guardar y avisa', async () => {
    const { usuario, categoria, descripcion, guardar } = await abrir(null)
    await usuario.type(descripcion, 'renault 9')
    expect(screen.getByText(AYUDA_INICIAL)).toBeTruthy()
    expect(guardar.disabled).toBe(true)

    await usuario.clear(descripcion)
    await usuario.selectOptions(categoria, 'Reguladores')
    await usuario.type(descripcion, 'regulador')
    expect(screen.getByText('Agregue el vehículo o el detalle (p. ej. RENAULT 9)')).toBeTruthy()
    expect(guardar.disabled).toBe(true)
  })

  it('una categoría con código universal muestra el selector de universal justo después de la categoría', async () => {
    const { usuario, categoria } = await abrir(null)
    expect(screen.queryByText(/Código universal/)).toBeNull()
    await usuario.selectOptions(categoria, 'Automáticos / solenoides')
    expect(await screen.findByText(/Código universal/)).toBeTruthy()
  })
})

const EDICION = { ...VACIO, codigo_referencia: 'RG-1', categoria_id: '3', proveedor_id: '1', precio_venta: '50.000' }

describe('S-123: Editar referencia', () => {
  it('si la descripción empieza por el nombre del producto de la categoría, el prefijo va como chip y el input solo lleva el detalle', async () => {
    const { descripcion, guardar } = await abrir(5, { ...EDICION, descripcion: 'REGULADOR MAZDA 3' })
    await waitFor(() => expect(screen.getByText('REGULADOR', { selector: '.chip-prefijo' })).toBeTruthy())
    expect(descripcion.value).toBe('MAZDA 3')
    expect(screen.queryByText(/Se guardará como/)).toBeNull() // la vista previa es solo del alta
    expect(guardar.disabled).toBe(false)
  })

  it('una descripción vieja que no empieza así se muestra completa, editable y sin prefijo, y se guarda tal cual', async () => {
    const { usuario, descripcion, guardar } = await abrir(5, { ...EDICION, descripcion: 'ALTERNADOR MAZDA 3' })
    await waitFor(() => expect(descripcion.value).toBe('ALTERNADOR MAZDA 3'))
    expect(document.querySelector('.chip-prefijo')).toBeNull()

    put.mockResolvedValue({ data: {} })
    await usuario.type(descripcion, ' 2.0')
    await usuario.click(guardar)
    await waitFor(() => expect(put).toHaveBeenCalledTimes(1))
    expect(put.mock.calls[0][1]).toMatchObject({ descripcion: 'ALTERNADOR MAZDA 3 2.0' }) // sin prefijo agregado
  })

  it('en una categoría sin nombre del producto la descripción se edita completa y sin chip', async () => {
    const { descripcion } = await abrir(5, { ...EDICION, categoria_id: '1', descripcion: 'ARRANQUE RENAULT 9' })
    expect(descripcion.value).toBe('ARRANQUE RENAULT 9')
    expect(document.querySelector('.chip-prefijo')).toBeNull()
  })

  it('editar el detalle con chip guarda la descripción completa (prefijo + detalle)', async () => {
    put.mockResolvedValue({ data: {} })
    const { usuario, descripcion, guardar } = await abrir(5, { ...EDICION, descripcion: 'REGULADOR MAZDA 3' })
    await waitFor(() => expect(descripcion.value).toBe('MAZDA 3'))
    await usuario.clear(descripcion)
    await usuario.type(descripcion, 'MAZDA 6')
    await usuario.click(guardar)
    await waitFor(() => expect(put).toHaveBeenCalledTimes(1))
    expect(put.mock.calls[0][1]).toMatchObject({ descripcion: 'REGULADOR MAZDA 6', categoria_id: '3' })
  })

  it('cambiar de categoría avisa que el prefijo cambiará y pide confirmación; «Cancelar» lo deja como estaba', async () => {
    const { usuario, categoria, descripcion } = await abrir(5, { ...EDICION, descripcion: 'REGULADOR MAZDA 3' })
    await waitFor(() => expect(descripcion.value).toBe('MAZDA 3'))

    await usuario.selectOptions(categoria, 'Alternadores')
    const aviso = await screen.findByRole('alertdialog')
    expect(aviso.textContent).toContain('REGULADOR a ALTERNADOR')
    expect(aviso.textContent).toContain('ALTERNADOR MAZDA 3')
    await usuario.click(within(aviso).getByRole('button', { name: 'Cancelar' }))

    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect((screen.getByLabelText('Categoría') as HTMLSelectElement).value).toBe('3')
    expect(screen.getByText('REGULADOR', { selector: '.chip-prefijo' })).toBeTruthy()
    expect(descripcion.value).toBe('MAZDA 3')
  })

  it('al confirmar el cambio el prefijo se actualiza, el detalle se conserva, el foco queda en él y se guarda la descripción nueva', async () => {
    put.mockResolvedValue({ data: {} })
    const { usuario, categoria, descripcion, guardar } = await abrir(5, { ...EDICION, descripcion: 'REGULADOR MAZDA 3' })
    await waitFor(() => expect(descripcion.value).toBe('MAZDA 3'))

    await usuario.selectOptions(categoria, 'Alternadores')
    await usuario.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Sí, cambiar' }))

    expect(screen.getByText('ALTERNADOR', { selector: '.chip-prefijo' })).toBeTruthy()
    expect(descripcion.value).toBe('MAZDA 3')
    await waitFor(() => expect(document.activeElement).toBe(descripcion))

    await usuario.click(guardar)
    await waitFor(() => expect(put).toHaveBeenCalledTimes(1))
    expect(put.mock.calls[0][1]).toMatchObject({ descripcion: 'ALTERNADOR MAZDA 3', categoria_id: '4' })
  })

  it('una descripción vieja sin prefijo cambia de categoría sin pedir confirmación y no se toca', async () => {
    const { usuario, categoria, descripcion } = await abrir(5, { ...EDICION, descripcion: 'ALTERNADOR MAZDA 3' })
    await waitFor(() => expect(descripcion.value).toBe('ALTERNADOR MAZDA 3'))
    await usuario.selectOptions(categoria, 'Alternadores')
    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(descripcion.value).toBe('ALTERNADOR MAZDA 3')
  })
})

// S-130: «Costo neto» al CREAR una referencia (Inventario): obligatorio y mayor que 0, en la misma fila que el precio de venta;
// al editar no existe.
describe('S-132: «Costo (opcional)» de una referencia nueva', () => {
  async function llenar() {
    const a = await abrir(null, { ...VACIO, codigo_referencia: 'RG-9', proveedor_id: '1' })
    await a.usuario.selectOptions(a.categoria, 'Arranque')
    await a.usuario.type(a.descripcion, 'renault 9')
    await a.usuario.type(screen.getByLabelText('Precio de venta'), '50000')
    return a
  }

  it('al crear hay un campo «Costo (opcional)» junto al precio, en la misma grilla y con la ayuda de que es sin IVA', async () => {
    await abrir(null)
    const costo = screen.getByLabelText('Costo (opcional)') as HTMLInputElement
    expect(costo.required).toBe(false)
    const grilla = (screen.getByLabelText('Precio de venta') as HTMLInputElement).closest('.referencia-grilla')
    expect(costo.closest('.referencia-grilla')).toBe(grilla)
    expect(screen.getByText(/Sin IVA ni descuento, por unidad. Vacío = sin costo./)).toBeTruthy()
  })

  it('sin costo deja guardar y envía costo_inicial vacío (null)', async () => {
    post.mockResolvedValue({ data: {} })
    const { usuario, guardar } = await llenar()
    expect(guardar.disabled).toBe(false)
    await usuario.click(guardar)
    await waitFor(() => expect(post).toHaveBeenCalledTimes(1))
    expect(post.mock.calls[0][1]).toMatchObject({ costo_inicial: null, precio_venta: 50000 })
  })

  it('con costo 0 avisa y no deja guardar; con costo mayor que 0 sí, en formato COP', async () => {
    const { usuario, guardar } = await llenar()
    const costo = screen.getByLabelText('Costo (opcional)') as HTMLInputElement
    await usuario.type(costo, '0')
    expect(screen.getByText('El costo neto debe ser mayor que 0.')).toBeTruthy()
    expect(guardar.disabled).toBe(true)

    await usuario.clear(costo)
    await usuario.type(costo, '1250000')
    expect(costo.value).toBe('1.250.000')
    expect(guardar.disabled).toBe(false)
  })

  it('con costo envía costo_inicial como número, sin el formato', async () => {
    post.mockResolvedValue({ data: {} })
    const { usuario, guardar } = await llenar()
    await usuario.type(screen.getByLabelText('Costo (opcional)'), '1250000')
    await usuario.click(guardar)
    await waitFor(() => expect(post).toHaveBeenCalledTimes(1))
    expect(post.mock.calls[0][1]).toMatchObject({ costo_inicial: 1250000, precio_venta: 50000 })
  })

  it('el precio de venta sigue siendo obligatorio: sin precio no se envía, aunque haya costo', async () => {
    const { usuario, categoria, descripcion, guardar } = await abrir(null, { ...VACIO, codigo_referencia: 'RG-9', proveedor_id: '1' })
    await usuario.selectOptions(categoria, 'Arranque')
    await usuario.type(descripcion, 'renault 9')
    await usuario.type(screen.getByLabelText('Costo (opcional)'), '30000')
    expect((screen.getByLabelText('Precio de venta') as HTMLInputElement).required).toBe(true)
    await usuario.click(guardar)
    expect(post).not.toHaveBeenCalled()
  })

  it('al editar no hay campo de costo y no se envía costo_inicial', async () => {
    put.mockResolvedValue({ data: {} })
    const { usuario, guardar } = await abrir(5, { ...VACIO, codigo_referencia: 'RG-1', categoria_id: '1', proveedor_id: '1', precio_venta: '50.000', descripcion: 'ARRANQUE RENAULT 9' })
    expect(screen.queryByLabelText(/^Costo/)).toBeNull()
    await usuario.click(guardar)
    await waitFor(() => expect(put).toHaveBeenCalledTimes(1))
    expect(put.mock.calls[0][1]).not.toHaveProperty('costo_inicial')
  })
})
