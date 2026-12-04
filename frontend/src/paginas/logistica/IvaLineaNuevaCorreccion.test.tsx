import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Ingreso } from '../../api/tipos'
import { AvisosProvider } from '../../componentes/Avisos'

const http = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() }))
vi.mock('../../api/cliente', async (original) => ({ ...(await original<typeof import('../../api/cliente')>()), api: http }))
vi.mock('../../auth/AuthProvider', () => ({ useAuth: () => ({ tieneRol: () => true, usuario: { rol: 'logistica' } }) }))

import { PanelCorreccion } from './PanelCorreccion'

// RF-28, RF-16, S-15, S-150: la línea nueva de una corrección arranca en 19 % (editable); con IVA de la referencia, ese.
const ingreso = {
  id: 41, tipo: 'factura', numero_documento: '22512', fecha: '2026-11-26', forma_pago: 'credito', vence_el: '2026-12-26', proveedor_id: 1,
  descuento_documento: '0.00', factura: null, proveedor: { id: 1, nombre: 'Molpartes SAS' }, items: [],
} as unknown as Ingreso
const ref = (iva: unknown) => ({ id: 9, codigo_referencia: 'NUE-1', calidad: null, descripcion: 'PIEZA NUEVA', existencia: 0, iva_venta_porcentaje: iva, proveedor_id: 1, activo: true })

async function agregar(r: ReturnType<typeof ref>) {
  http.get.mockImplementation(async (url: string) => ({ data: url === '/referencias/buscar-proveedor' ? [r] : [] }))
  render(
    <MemoryRouter>
      <QueryClientProvider client={new QueryClient()}>
        <AvisosProvider><PanelCorreccion ingreso={ingreso} onCancelar={() => {}} onCorregido={() => {}} /></AvisosProvider>
      </QueryClientProvider>
    </MemoryRouter>,
  )
  const u = userEvent.setup()
  await u.type(screen.getByLabelText('Agregar ítem por código o búsqueda'), 'nue')
  await within(await screen.findByRole('listbox', { name: 'Referencias de este proveedor' })).findByRole('option')
  await u.keyboard('{ArrowDown}{Enter}')
  return { u, selector: (await screen.findByLabelText('IVA % de NUE-1')) as HTMLSelectElement }
}

describe('S-150: IVA de la línea nueva al corregir (RF-28)', () => {
  beforeEach(() => { Object.values(http).forEach((f) => f.mockReset()); Element.prototype.scrollIntoView = vi.fn() })

  it('referencia sin IVA definido (null, como respondía el alta): el selector arranca en 19 %', async () => {
    const { selector } = await agregar(ref(null))
    expect(selector.value).toBe('19')
  })

  it('referencia con IVA 19 o 5 en su ficha: arranca con ese', async () => {
    const { selector } = await agregar(ref('5.00'))
    expect(selector.value).toBe('5')
  })

  it('referencia exenta a propósito (0): conserva 0 %', async () => {
    const { selector } = await agregar(ref('0.00'))
    expect(selector.value).toBe('0')
  })

  it('la vista previa envía el IVA mostrado', async () => {
    http.post.mockRejectedValue(new Error('sin vista previa'))
    const { u, selector } = await agregar(ref(null))
    await u.type(screen.getByLabelText('Costo de NUE-1'), '1000')
    await u.click(screen.getByRole('button', { name: 'Revisar cambios' }))
    await waitFor(() => expect(http.post).toHaveBeenCalled())
    const [url, cuerpo] = http.post.mock.calls[0]
    expect(url).toBe('/ingresos/41/correcciones/vista-previa')
    expect(cuerpo.items.find((i: { referencia_id: number }) => i.referencia_id === 9).iva_porcentaje).toBe(Number(selector.value))
    expect(selector.value).toBe('19')
  })
})
