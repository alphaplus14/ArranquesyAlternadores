import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Ingreso } from '../../api/tipos'

// RF-20 / RF-28: jerarquía visual del detalle de un ingreso. Solo presentación.
const http = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() }))
vi.mock('../../api/cliente', async (original) => ({ ...(await original<typeof import('../../api/cliente')>()), api: http }))
vi.mock('../../auth/AuthProvider', () => ({ useAuth: () => ({ tieneRol: () => true, usuario: { rol: 'logistica' } }) }))

import { AvisosProvider } from '../../componentes/Avisos'
import IngresoDetalle from './IngresoDetalle'

const TOTALES = {
  subtotal_bruto: '200000.00', descuento_lineas: '0.00', subtotal_neto: '200000.00', descuento_documento: '0.00', descuento_aplicado: '0.00', descuento_pendiente: '0.00',
  base_gravada: '200000.00', base_sin_iva: '0.00', iva: '38000.00', lineas_sin_iva: 0, total: '238000.00', total_visible: '238000.00', descuento_excede_subtotal: false,
}
const linea = (id: number, extra: object = {}) => ({
  id, referencia_id: id, cantidad: 2, costo_unitario: '100000.00', descuento_porcentaje: '0', iva_porcentaje: '19',
  neto: '200000.00', iva: '38000.00', referencia: { codigo_referencia: `RN-${id}`, descripcion: `ARRANQUE ${id}` }, ...extra,
})
const documento = (extra: object = {}) => ({
  id: 7, tipo: 'factura', estado: 'confirmado', forma_pago: 'credito', proveedor_id: 1, proveedor: { id: 1, nombre: 'Molpartes SAS', asesor: 'Mario', plazo_dias: 30 },
  numero_documento: '22512', fecha: '2026-11-26', vence_el: '2026-12-26', descuento_documento: '0', descuento_documento_porcentaje: null, total: '238000.00',
  items: [linea(1), linea(2, { cantidad: 0, neto: '0.00', iva: '0.00' })], totales: TOTALES, factura: null, remisiones: [], correcciones: [], ...extra,
}) as unknown as Ingreso

async function montar(doc: Ingreso = documento()) {
  http.get.mockResolvedValue({ data: doc })
  render(
    <MemoryRouter initialEntries={['/logistica/ingresos/7']}>
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <AvisosProvider><Routes><Route path="/logistica/ingresos/:id" element={<IngresoDetalle />} /></Routes></AvisosProvider>
      </QueryClientProvider>
    </MemoryRouter>,
  )
  await screen.findByRole('heading', { level: 1 })
}
const encabezado = () => document.querySelector('.encabezado-volver') as HTMLElement
const filaDe = (codigo: string) => screen.getByText(codigo).closest('tr') as HTMLElement

beforeEach(() => {
  Object.values(http).forEach((f) => f.mockReset())
  Element.prototype.scrollIntoView = vi.fn()
})

describe('RF-20: encabezado del ingreso confirmado', () => {
  it('insignia verde con icono si está confirmado; ámbar y sin icono si es borrador', async () => {
    await montar()
    const confirmada = within(encabezado()).getByText('Confirmada')
    expect(confirmada.className).toContain('al-dia')
    expect(confirmada.querySelector('svg')).not.toBeNull()
  })

  it('borrador: insignia «Borrador» y ningún botón de documento confirmado', async () => {
    await montar(documento({ estado: 'borrador', items: [] }))
    const borrador = within(encabezado()).getByText('Borrador')
    expect(borrador.className).toContain('por-vencer')
    expect(borrador.querySelector('svg')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Corregir' })).toBeNull()
    expect(screen.queryByRole('link', { name: 'Imprimir etiquetas' })).toBeNull()
  })

  it('«Corregir» (secundario) e «Imprimir etiquetas» (único primario) van en el encabezado; «Correcciones» solo si las hay', async () => {
    await montar()
    expect(within(encabezado()).getByRole('button', { name: 'Corregir' }).className).toBe('secundario')
    expect(within(encabezado()).getByRole('link', { name: 'Imprimir etiquetas' }).getAttribute('href')).toBe('/logistica/etiquetas?ingreso=7')
    expect(document.querySelectorAll('.primario')).toHaveLength(1)
    expect(screen.queryByRole('button', { name: /^Correcciones/ })).toBeNull()
  })

  it('una remisión confirmada conserva las mismas acciones', async () => {
    await montar(documento({ tipo: 'remision', factura: { id: 9, numero_documento: 'F-9' } }))
    expect(within(encabezado()).getByRole('button', { name: 'Corregir' })).toBeTruthy()
    expect(within(encabezado()).getByRole('link', { name: 'Imprimir etiquetas' })).toBeTruthy()
  })

  it('«Corregir» abre la corrección de RF-28 y oculta las acciones mientras dura', { timeout: 15000 }, async () => {
    await montar()
    await userEvent.click(screen.getByRole('button', { name: 'Corregir' }))
    expect(await screen.findByLabelText('Cantidad de RN-1', {}, { timeout: 5000 })).toBeTruthy()
    expect(within(encabezado()).getByText('En corrección')).toBeTruthy()
    expect(within(encabezado()).queryByRole('link', { name: 'Imprimir etiquetas' })).toBeNull()
  })

  it('crédito con color de estado, vencimiento con calendario y «Sin descuento» tenue', async () => {
    await montar()
    const chips = screen.getByRole('list', { name: 'Condiciones del documento' })
    expect(within(chips).getByText('Crédito').className).toContain('insignia')
    expect(within(chips).getByText(/Vence 26\/12\/2026/).querySelector('svg')).not.toBeNull()
    expect(within(chips).getByText('Sin descuento').className).toContain('chip-tenue')
  })
})

describe('RF-20: totales y líneas', () => {
  it('los montos en cero quedan atenuados y la franja conserva sus 7 celdas', async () => {
    await montar()
    const caja = screen.getByLabelText('Totales del documento')
    expect(caja.className).toContain('totales-confirmado')
    expect(caja.querySelectorAll('.resumen-totales-concepto')).toHaveLength(7)
    const ceros = [...caja.querySelectorAll('.es-cero')].map((e) => e.getAttribute('data-clave'))
    expect(ceros).toEqual(['descuento_lineas', 'descuento_documento', 'base_sin_iva'])
  })

  it('las columnas numéricas y sus encabezados van a la derecha', async () => {
    await montar()
    for (const nombre of ['Cant.', 'Costo', 'Desc. %', 'IVA %', 'Neto', 'IVA']) {
      expect(screen.getByRole('columnheader', { name: nombre }).className).toBe('col-numero')
    }
    expect(screen.getByRole('columnheader', { name: 'Referencia' }).className).toBe('')
    const celdas = [...filaDe('RN-1').querySelectorAll('td')].slice(1)
    expect(celdas.every((td) => td.classList.contains('col-numero'))).toBe(true)
    expect(celdas[2].classList.contains('es-cero')).toBe(true) // Desc. 0 %
    expect(celdas[4].classList.contains('col-neto')).toBe(true)
  })

  it('la descripción va primero y el código debajo; la línea en cantidad 0 queda marcada', async () => {
    await montar()
    const boton = within(filaDe('RN-1')).getByRole('button', { name: /RN-1 ARRANQUE 1/ })
    expect(boton.firstElementChild?.className).toBe('ref-descripcion')
    expect(boton.querySelector('.ref-codigo')?.textContent).toBe('RN-1')
    expect(filaDe('RN-1').className).toBe('')
    expect(filaDe('RN-2').className).toBe('linea-quitada')
  })
})
