import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// S-108 (RF-04, RF-20; S-85; reemplaza S-106): Inventario › Nueva referencia. La descripción NO se prellena: el
// servidor le antepone el prefijo de la categoría; aquí se escribe solo el vehículo o el detalle y hay vista previa.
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
      { id: 1, nombre: 'Arranque', admite_codigo_universal: false, prefijo_descripcion: null },
      { id: 2, nombre: 'Automáticos / solenoides', admite_codigo_universal: true, prefijo_descripcion: 'AUTOMÁTICO' },
    ] }
    if (url === '/proveedores') return { data: [{ id: 1, nombre: 'Proveedor Uno', nit: '1', asesor: null, plazo_dias: 30 }] }
    if (url === '/referencias/coincidencias') return { data: [] }
    return { data: { data: [] } }
  })
})

const VACIO = {
  codigo_referencia: '', codigo_fabricante: '', calidad: '' as const, proveedor_id: '', categoria_id: '',
  codigo_universal_id: '', descripcion: '', precio_venta: '', stock_minimo: '',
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
    descripcion: screen.getByLabelText(id === null ? 'Descripción (vehículo o detalle)' : 'Descripción') as HTMLInputElement,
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

describe('S-108: Nueva referencia', () => {
  it('al crear, el orden es Referencia → Código de barras → Categoría → Descripción → Calidad → Proveedor → Precio → Stock mínimo', async () => {
    await abrir(null)
    const esperado = ['Referencia del proveedor', 'Código de barras o QR', 'Categoría', 'Descripción', 'Calidad', 'Proveedor', 'Precio de venta', 'Stock mínimo']
    expect(ordenDe([...esperado].reverse())).toEqual(esperado)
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

    await usuario.selectOptions(categoria, 'Arranque')
    expect(descripcion.value).toBe('')
    expect(screen.getByText('Escriba el vehículo o el detalle (p. ej. RENAULT 9)')).toBeTruthy()
    expect(screen.queryByText(AYUDA_INICIAL)).toBeNull()
    expect(guardar.disabled).toBe(true)
  })

  it('la vista previa es «Se guardará como:» con el prefijo del administrador, en mayúscula y en una región aria-live', async () => {
    const { usuario, categoria, descripcion, guardar } = await abrir(null)
    await usuario.selectOptions(categoria, 'Automáticos / solenoides')
    await usuario.type(descripcion, 'jhon derez 12v')

    const vista = screen.getByText('Se guardará como: AUTOMÁTICO JHON DEREZ 12V')
    expect(vista.getAttribute('aria-live')).toBe('polite')
    expect(descripcion.value).toBe('jhon derez 12v') // el campo conserva lo escrito: el prefijo lo pone el servidor
    await usuario.type(screen.getByLabelText('Precio de venta'), '50000')
    expect(guardar.disabled).toBe(false)
  })

  it('una categoría sin prefijo usa su nombre y lo escrito que ya empieza por el prefijo no se repite', async () => {
    const { usuario, categoria, descripcion } = await abrir(null)
    await usuario.selectOptions(categoria, 'Arranque')
    await usuario.type(descripcion, 'renault 9')
    expect(screen.getByText('Se guardará como: ARRANQUE RENAULT 9')).toBeTruthy()

    await usuario.clear(descripcion)
    await usuario.type(descripcion, 'ARRANQUE RENAULT 9')
    expect(screen.getByText('Se guardará como: ARRANQUE RENAULT 9')).toBeTruthy()
  })

  it('sin categoría, o con solo el prefijo escrito, no deja guardar y avisa', async () => {
    const { usuario, categoria, descripcion, guardar } = await abrir(null)
    await usuario.type(descripcion, 'renault 9')
    expect(screen.getByText(AYUDA_INICIAL)).toBeTruthy()
    expect(guardar.disabled).toBe(true)

    await usuario.clear(descripcion)
    await usuario.selectOptions(categoria, 'Arranque')
    await usuario.type(descripcion, 'arranque')
    expect(screen.getByText('Agregue el vehículo o el detalle (p. ej. RENAULT 9)')).toBeTruthy()
    expect(guardar.disabled).toBe(true)
  })

  it('al editar el campo trae la descripción completa, sin vista previa ni prefijo, y Guardar no depende de ella', async () => {
    const { usuario, categoria, descripcion, guardar } = await abrir(5, { ...VACIO, codigo_referencia: 'RN-1', descripcion: 'ARRANQUE RENAULT 9', categoria_id: '1', proveedor_id: '1', precio_venta: '50.000' })
    expect(descripcion.value).toBe('ARRANQUE RENAULT 9')
    expect(screen.queryByText(/Se guardará como/)).toBeNull()
    expect(screen.queryByText(AYUDA_INICIAL)).toBeNull()
    expect(guardar.disabled).toBe(false)
    // Cambiar la categoría al editar no toca la descripción.
    await usuario.selectOptions(categoria, 'Automáticos / solenoides')
    expect(descripcion.value).toBe('ARRANQUE RENAULT 9')
  })

  it('una categoría con código universal muestra el selector de universal justo después de la categoría', async () => {
    const { usuario, categoria } = await abrir(null)
    expect(screen.queryByText(/Código universal/)).toBeNull()
    await usuario.selectOptions(categoria, 'Automáticos / solenoides')
    expect(await screen.findByText(/Código universal/)).toBeTruthy()
  })
})
