import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Ingreso } from '../../api/tipos'
import { AvisosProvider } from '../../componentes/Avisos'
import { pesos } from '../../componentes/numeros'
import referencia from '../../utilidades/totalesIngreso.referencia.json'

// RF-28 + RF-09: resumen fijo, columna «Total sin IVA» y cálculo en vivo de la corrección (solo presentación).
const get = vi.hoisted(() => vi.fn())
vi.mock('../../api/cliente', async (original) => {
  const real = await original<typeof import('../../api/cliente')>()
  return { ...real, api: { ...real.api, get } }
})
vi.mock('../../auth/AuthProvider', () => ({ useAuth: () => ({ tieneRol: () => true, usuario: { rol: 'logistica' } }) }))

import { PanelCorreccion } from './PanelCorreccion'

// Caso 2 de la referencia generada con TotalesIngreso (PHP): dos líneas de 2 × 100.000, 10 %, IVA 19 %, descuento 67.500.
const doc = referencia[2].esperado

function ingreso(): Ingreso {
  const linea = (id: number, codigo: string) => ({
    id, referencia_id: id, cantidad: 2, costo_unitario: '100000.00', descuento_porcentaje: '10.00', iva_porcentaje: '19.00',
    referencia: { codigo_referencia: codigo, descripcion: 'Pieza' },
  })
  return {
    id: 41, tipo: 'factura', numero_documento: '22512', fecha: '2026-11-26', forma_pago: 'credito', vence_el: '2026-12-26',
    descuento_documento: '67500.00', factura: null, proveedor_id: 1, proveedor: { id: 1, nombre: 'Molpartes SAS' },
    items: [linea(1, 'A-1'), linea(2, 'B-2')],
    totales: { ...doc, total_visible: doc.total },
  } as unknown as Ingreso
}

function montar() {
  render(
    <MemoryRouter>
      <QueryClientProvider client={new QueryClient()}>
        <AvisosProvider><PanelCorreccion ingreso={ingreso()} onCancelar={() => {}} onCorregido={() => {}} /></AvisosProvider>
      </QueryClientProvider>
    </MemoryRouter>,
  )
  return userEvent.setup()
}

const resumen = () => screen.getByRole('group', { name: 'Resumen de la corrección' })
const conceptoDe = (texto: string) => within(resumen()).getByText(texto).parentElement as HTMLElement
const valorDe = (texto: string) => conceptoDe(texto).querySelector('strong')?.textContent
const cantidadDe = (codigo: string) => screen.getByLabelText(`Cantidad de ${codigo}`)
const celdasNeto = () => Array.from(document.querySelectorAll<HTMLElement>('td[data-label="Total sin IVA"]'))
const sumaColumna = () => celdasNeto().reduce((s, c) => s + (Number(c.textContent?.replace(/[^\d]/g, '')) || 0), 0)

beforeEach(() => {
  get.mockReset()
  // jsdom no implementa scrollIntoView (el foco del costo de una línea nueva lo usa).
  Element.prototype.scrollIntoView = vi.fn()
})

describe('RF-28: resumen y «Total sin IVA» de la corrección', () => {
  it('al abrir sin cambios el resumen coincide con el del documento confirmado y no marca diferencias', () => {
    montar()
    for (const [texto, valor] of [
      ['Subtotal', doc.subtotal_bruto], ['Descuento de ítems', doc.descuento_lineas], ['Descuento del documento', doc.descuento_documento],
      ['Base gravada', doc.base_gravada], ['Base sin IVA', doc.base_sin_iva], ['IVA', doc.iva], ['Total', doc.total],
    ]) {
      expect(valorDe(texto)).toBe(pesos(valor))
    }
    expect(within(resumen()).queryByText(/antes/)).toBeNull()
  })

  it('la columna «Total sin IVA» va después de IVA %, a la derecha, y suma el subtotal neto', () => {
    montar()
    const encabezados = Array.from(document.querySelectorAll('thead th')).map((t) => t.textContent)
    expect(encabezados.slice(0, 6)).toEqual(['Referencia', 'Cant.', 'Costo', 'Desc. %', 'IVA %', 'Total sin IVA'])
    expect(celdasNeto().map((c) => c.textContent)).toEqual([pesos(180000), pesos(180000)])
    expect(celdasNeto()[0].className).toContain('col-numero')
    expect(sumaColumna()).toBe(Math.round(Number(doc.subtotal_neto)))
  })

  it('cambiar una cantidad actualiza al instante la columna y el total, con el valor de antes y la diferencia', async () => {
    const usuario = montar()
    await usuario.clear(cantidadDe('A-1'))
    await usuario.type(cantidadDe('A-1'), '3')
    expect(celdasNeto()[0].textContent).toBe(pesos(270000))
    // 3 + 2 unidades: subtotal 500.000, ítems −50.000, documento −67.500, base 382.500, IVA 72.675, total 455.175.
    expect(valorDe('Subtotal')).toBe(pesos(500000))
    expect(valorDe('Total')).toBe(pesos(455175))
    expect(conceptoDe('Total').textContent).toContain(`antes ${pesos(doc.total)}, +${pesos(455175 - Number(doc.total))}`)
    expect(sumaColumna()).toBe(450000)
  })

  it('cambiar la condición del descuento recalcula el resumen', async () => {
    const usuario = montar()
    await usuario.click(screen.getByRole('radio', { name: 'Sin descuento' }))
    await usuario.click(within(document.querySelector('.confirmar-condicion') as HTMLElement).getByRole('button', { name: 'Cambiar' }))
    expect(valorDe('Descuento de ítems')).toBe(pesos(0))
    expect(valorDe('Descuento del documento')).toBe(pesos(0))
    expect(valorDe('Total')).toBe(pesos(476000)) // 400.000 + IVA 76.000
    expect(conceptoDe('Total').textContent).toContain(`antes ${pesos(doc.total)}, +${pesos(476000 - Number(doc.total))}`)
  })

  it('quitar un ítem baja el resumen y «Deshacer» lo devuelve; la línea quitada no suma en la columna', async () => {
    const usuario = montar()
    const fila = screen.getByText('B-2').closest('tr') as HTMLElement
    await usuario.click(within(fila).getByRole('button', { name: /^Quitar · / }))
    expect(valorDe('Subtotal')).toBe(pesos(200000))
    expect(fila.querySelector('td[data-label="Total sin IVA"]')?.textContent).toBe('—')
    expect(sumaColumna()).toBe(180000)
    await usuario.click(within(fila).getByRole('button', { name: /^Deshacer · / }))
    expect(valorDe('Subtotal')).toBe(pesos(doc.subtotal_bruto))
    expect(within(resumen()).queryByText(/antes/)).toBeNull()
  })

  it('agregar un ítem nuevo lo suma al resumen cuando se le pone costo', async () => {
    get.mockResolvedValue({ data: { data: [{ id: 9, codigo_referencia: 'N-9', descripcion: 'Nueva', activo: true, iva_venta_porcentaje: '19.00' }] } })
    const usuario = montar()
    await usuario.type(screen.getByLabelText('Agregar ítem por código o búsqueda'), 'N-9{Enter}')
    const costo = await screen.findByLabelText('Costo de N-9')
    // Escribir de golpe parece una ráfaga de lector (< 30 ms): la pantalla la descarta, así que se cambia el valor directo.
    fireEvent.change(costo, { target: { value: '50.000' } })
    await waitFor(() => expect(valorDe('Subtotal')).toBe(pesos(450000))) // 400.000 + 1 × 50.000
    expect(sumaColumna()).toBe(410000) // 180.000 + 180.000 + 50.000 (la línea nueva no tiene descuento propio)
    expect(conceptoDe('Total').textContent).toContain('antes')
  })
})
