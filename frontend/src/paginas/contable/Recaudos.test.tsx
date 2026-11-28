import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// S-76 / S-99: totales en un Resumen plegable (con chips por cuenta), tabla de 7 columnas sin fila de total,
// barra en una fila y diálogo del motivo de la anulación.
const get = vi.hoisted(() => vi.fn())
vi.mock('../../api/cliente', async (original) => {
  const real = await original<typeof import('../../api/cliente')>()
  return { ...real, api: { ...real.api, get } }
})
vi.mock('../../auth/AuthProvider', () => ({ useAuth: () => ({ tieneRol: () => true, usuario: { rol: 'contable' } }) }))

import Recaudos from './Recaudos'

const cuenta = { id: 1, nombre: 'Efectivo', tipo: 'efectivo' }
const fila = (id: number, extra = {}) => ({
  id, fecha: '2026-11-20', tipo_documento: 'factura', numero_documento: `F-${id}`, documento: `Factura N.º F-${id}`, valor: '50000',
  cuenta, observacion: 'Pagó en mostrador', usuario: { id: 2, name: 'Marta' }, created_at: '2026-11-20T10:30:00-05:00', anulacion: null, ...extra,
})
const respuesta = {
  data: [
    fila(1),
    fila(2, { anulacion: { motivo: 'Valor mal digitado', created_at: '2026-11-21T09:00:00-05:00', usuario: { id: 3, name: 'Luis' } } }),
  ],
  meta: { current_page: 1, last_page: 1, per_page: 50, total: 2 },
  totales: { total_vigente: '50000', cantidad_vigente: 1, por_cuenta: [{ cuenta_pago_id: 1, nombre: 'Efectivo', total: '50000' }] },
}

beforeEach(() => {
  get.mockReset()
  get.mockImplementation(async (url: string) => (url === '/recaudos-documento' ? { data: respuesta } : { data: { data: [] } }))
})

function abrir() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(<QueryClientProvider client={qc}><MemoryRouter><Recaudos /></MemoryRouter></QueryClientProvider>)
}

describe('Recaudos de cartera', () => {
  it('7 columnas, documento con tipo y número juntos, y sin fila de total', async () => {
    const { container } = abrir()
    await screen.findAllByText('Pagó en mostrador')
    const columnas = Array.from(container.querySelectorAll('thead th')).map((n) => n.textContent)
    expect(columnas).toEqual(['Fecha', 'Documento', 'Valor', 'Cuenta', 'Observación', 'Registrado por', 'Estado'])
    expect(container.querySelector('.recaudo-total')).toBeNull()
    const primera = container.querySelectorAll('tbody tr')[0]
    expect(within(primera as HTMLElement).getByText('N.º F-1')).toBeTruthy()
  })

  it('los totales van en un Resumen plegable con un chip por cuenta', async () => {
    const { container } = abrir()
    await screen.findAllByText('Pagó en mostrador')
    expect(container.querySelector('.medidas')).toBeNull()
    await userEvent.setup().click(screen.getByRole('button', { name: /Resumen/ }))
    const lista = screen.getByRole('list', { name: 'Recaudado por cuenta' })
    expect(within(lista).getByText(/Efectivo/)).toBeTruthy()
  })

  it('la barra va en una fila (Buscar, Período, Tipo, Cuenta) y «Ver motivo» abre el diálogo', async () => {
    const { container } = abrir()
    await screen.findAllByText('Pagó en mostrador')
    const etiquetas = Array.from(container.querySelectorAll('.barra-filtros .etiqueta-campo')).map((n) => n.textContent)
    expect(etiquetas.slice(0, 2)).toEqual(['Buscar', 'Período'])
    expect(etiquetas.slice(-2)).toEqual(['Tipo', 'Cuenta'])
    await userEvent.setup().click(screen.getByRole('button', { name: /Ver el motivo de la anulación/ }))
    expect(await screen.findByText('«Valor mal digitado»', { selector: 'p' })).toBeTruthy()
  })

  it('con error de carga muestra el aviso y no «Cargando…» a la vez', async () => {
    get.mockImplementation(async (url: string) => {
      if (url === '/recaudos-documento') throw new Error('Sin conexión')
      return { data: { data: [] } }
    })
    abrir()
    expect(await screen.findByRole('alert')).toBeTruthy()
    expect(screen.queryByText('Cargando…')).toBeNull()
  })

  it('el título coincide con el del menú', async () => {
    abrir()
    expect(await screen.findByRole('heading', { level: 1, name: 'Recaudos de cartera SAS' })).toBeTruthy()
  })
})
