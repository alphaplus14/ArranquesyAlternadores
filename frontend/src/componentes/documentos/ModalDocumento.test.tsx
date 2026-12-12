import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import BotonFila from '../BotonFila'
import ModalDocumento from './ModalDocumento'
import { useDocumentoUrl } from './useDocumentoUrl'

const get = vi.hoisted(() => vi.fn())
vi.mock('../../api/cliente', () => ({ api: { get }, mensajeError: () => 'No se pudo' }))

// S-124: modal de solo consulta de una venta o compra.
const documento = {
  clase: 'venta', id: 221, tipo: 'factura', numero: null, estado: 'vencida', forma_pago: 'credito', fecha: '2026-11-01',
  titular: { nombre: 'Taller Norte', documento: '900' }, vence_el: '2026-12-01', usuario: 'Mostrador',
  total: '400000.00', pagado: '100000.00', pendiente: '300000.00', saldo_inicial: false, corregida: false, cubierta_por: null,
  items: [{ codigo: 'IM204', descripcion: 'REGULADOR', cantidad: 2, precio: '200000.00' }],
}

function Pantalla() {
  const doc = useDocumentoUrl()
  const { search } = useLocation()
  return (
    <>
      <p data-testid="url">{search}</p>
      <BotonFila variante="ver" cuadrado title="Ver venta" descripcion="Ver la venta #221" onClick={() => doc.abrir(221)} />
      {doc.id !== null && <ModalDocumento clase={doc.clase} id={doc.id} onCerrar={doc.cerrar} />}
    </>
  )
}

const abrirEn = (entrada = '/cartera/7?page=2&q=F') => {
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><MemoryRouter initialEntries={[entrada]}><Pantalla /></MemoryRouter></QueryClientProvider>)
  return userEvent.setup()
}
const url = () => screen.getByTestId('url').textContent

beforeEach(() => { get.mockReset(); get.mockResolvedValue({ data: documento }) })

describe('S-124: modal de documento', () => {
  it('abre desde el ojo con ?doc, muestra los datos y no tiene botones de escritura', async () => {
    const u = abrirEn()
    await u.click(screen.getByRole('button', { name: 'Ver la venta #221' }))

    const modal = await screen.findByRole('dialog', { name: 'Venta #221 · Sin número' })
    expect(url()).toBe('?page=2&q=F&doc=221')
    expect(get).toHaveBeenCalledWith('/documentos/ventas/221')
    expect(within(modal).getByText(/Vencida · Crédito · 01\/11\/2026/)).toBeTruthy()
    expect(within(modal).getByText('IM204')).toBeTruthy()
    // Solo la X y «Cerrar».
    expect(within(modal).getAllByRole('button').map((b) => b.getAttribute('aria-label') ?? b.textContent)).toEqual(['Cerrar', 'Cerrar'])
    expect(within(modal).queryByRole('button', { name: /Anular|Abonar|Pagar/ })).toBeNull()
  })

  it.each(['X', 'pie', 'Esc', 'fondo'])('cierra con %s, quita solo ?doc y devuelve el foco al ojo', async (como) => {
    const u = abrirEn()
    const ojo = screen.getByRole('button', { name: 'Ver la venta #221' })
    await u.click(ojo)
    const modal = await screen.findByRole('dialog')
    const botones = within(modal).getAllByRole('button', { name: 'Cerrar' })

    if (como === 'X') await u.click(botones[0])
    if (como === 'pie') await u.click(botones[1])
    if (como === 'Esc') await u.keyboard('{Escape}')
    if (como === 'fondo') await u.click(modal.parentElement as HTMLElement)

    expect(screen.queryByRole('dialog')).toBeNull()
    expect(url()).toBe('?page=2&q=F')
    expect(document.activeElement).toBe(ojo)
  })

  it('al recargar con ?doc se abre sola; una compra sin ítems no muestra la sección', async () => {
    get.mockResolvedValue({ data: { ...documento, clase: 'ingreso', id: 5, numero: 'FC-9', items: null, saldo_inicial: true, corregida: true } })
    abrirEn('/contable/vencimientos?doc=5&doc_tipo=ingreso')

    const modal = await screen.findByRole('dialog', { name: 'Compra #5 · FC-9' })
    expect(get).toHaveBeenCalledWith('/documentos/ingresos/5')
    expect(within(modal).queryByText('Ítems')).toBeNull()
    expect(within(modal).getByText('Saldo inicial')).toBeTruthy()
    expect(within(modal).getByText('Corregida')).toBeTruthy()
  })
})
