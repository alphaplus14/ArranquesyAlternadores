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

// S-132 (RF-28): al corregir un ingreso confirmado, el lector también sugiere referencias del proveedor.
const ingreso = {
  id: 41, tipo: 'factura', numero_documento: '22512', fecha: '2026-11-26', forma_pago: 'credito', vence_el: '2026-12-26', proveedor_id: 1,
  descuento_documento: '0.00', factura: null, proveedor: { id: 1, nombre: 'Molpartes SAS' }, items: [],
} as unknown as Ingreso
const nueva = { id: 9, codigo_referencia: 'NUE-1', calidad: 'fino', descripcion: 'PIEZA NUEVA', existencia: 2, iva_venta_porcentaje: '19.00', proveedor_id: 1, activo: true }

describe('S-132: sugerencias en el lector de la corrección (RF-28)', () => {
  beforeEach(() => { Object.values(http).forEach((f) => f.mockReset()); Element.prototype.scrollIntoView = vi.fn() })

  it('elegir una sugerencia agrega la línea nueva con cantidad 1', async () => {
    http.get.mockImplementation(async (url: string) => ({ data: url === '/referencias/buscar-proveedor' ? [nueva] : [] }))
    render(
      <MemoryRouter>
        <QueryClientProvider client={new QueryClient()}>
          <AvisosProvider><PanelCorreccion ingreso={ingreso} onCancelar={() => {}} onCorregido={() => {}} /></AvisosProvider>
        </QueryClientProvider>
      </MemoryRouter>,
    )
    const entrada = screen.getByLabelText('Agregar ítem por código o búsqueda') as HTMLInputElement
    const u = userEvent.setup()
    await u.type(entrada, 'nue')
    const opcion = within(await screen.findByRole('listbox', { name: 'Referencias de este proveedor' })).getByRole('option')
    expect(opcion.textContent).toMatch(/NUE-1.*Fino.*PIEZA NUEVA.*Exist\. 2/)
    expect(http.get.mock.calls.find(([url]) => url === '/referencias/buscar-proveedor')?.[1].params).toEqual({ proveedor_id: 1, q: 'nue' })
    await u.keyboard('{ArrowDown}{Enter}')
    await waitFor(() => expect(screen.getByText('PIEZA NUEVA')).toBeTruthy())
    expect(entrada.value).toBe('')
    expect(screen.queryByRole('listbox', { name: 'Referencias de este proveedor' })).toBeNull()
  })
})
