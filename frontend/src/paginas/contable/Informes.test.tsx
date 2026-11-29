import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// S-89 / S-97: la barra de Informes es una cuadrícula uniforme y la Vista de Cartera recuperada es un select.
const get = vi.hoisted(() => vi.fn())
vi.mock('../../api/cliente', async (original) => {
  const real = await original<typeof import('../../api/cliente')>()
  return { ...real, api: { ...real.api, get } }
})
vi.mock('../../auth/AuthProvider', () => ({ useAuth: () => ({ tieneRol: () => true, usuario: { rol: 'contable' } }) }))

import Informes from './Informes'

const vacia = {
  data: [], meta: { current_page: 1, last_page: 1, per_page: 50, total: 0 },
  totales: { total_recuperado: '0', cantidad_abonos: 0, clientes: 0, total_anulado: '0', cantidad_anulados: 0, por_cuenta: [] },
}

beforeEach(() => {
  get.mockReset()
  get.mockImplementation(async (url: string) => {
    if (url.startsWith('/reportes/')) return { data: vacia }
    if (url === '/cuentas-pago') return { data: { data: [] } }
    return { data: [] }
  })
})

function abrir(ruta: string) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(<QueryClientProvider client={qc}><MemoryRouter initialEntries={[ruta]}><Informes /></MemoryRouter></QueryClientProvider>)
}

describe('Informes: barra de filtros', () => {
  it('usa la cuadrícula uniforme en todos los informes', async () => {
    const { container } = abrir('/contable/informes')
    await waitFor(() => expect(get).toHaveBeenCalled())
    expect(container.querySelector('.barra-filtros')?.classList.contains('barra-uniforme')).toBe(true)
    // El selector de proveedor llena su celda (hijo directo del campo de la barra).
    expect(container.querySelector('.barra-uniforme .barra-filtros-campo .selector')).not.toBeNull()
  })

  it('la Vista de Cartera recuperada es un select «Vista» (no un control segmentado) y cambia la consulta', async () => {
    const { container } = abrir('/contable/informes?informe=cartera-recuperada')
    const vista = await screen.findByLabelText('Vista') as HTMLSelectElement
    expect(vista.tagName).toBe('SELECT')
    expect(Array.from(vista.options).map((o) => o.text)).toEqual(['Detalle', 'Por cliente'])
    // Solo queda el control segmentado del Informe, no el de Vista.
    expect(container.querySelectorAll('[role="radiogroup"]').length).toBe(1)
    await userEvent.setup().selectOptions(vista, 'por_cliente')
    await waitFor(() => {
      const ultima = get.mock.calls.filter((c) => c[0] === '/reportes/cartera-recuperada').pop()
      expect(ultima?.[1].params.vista).toBe('por_cliente')
    })
  })
})
