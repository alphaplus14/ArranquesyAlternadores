import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Ingreso } from '../../api/tipos'
import { AvisosProvider } from '../../componentes/Avisos'

// RF-16 / RF-28 (solo presentación): filas bajas, «Quitar» compacto y encabezado del detalle de ingreso.
const http = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() }))
vi.mock('../../api/cliente', async (original) => ({ ...(await original<typeof import('../../api/cliente')>()), api: http }))
vi.mock('../../auth/AuthProvider', () => ({ useAuth: () => ({ tieneRol: () => true, usuario: { rol: 'logistica' } }) }))

import IngresoDetalle from './IngresoDetalle'
import { PanelCorreccion } from './PanelCorreccion'

// vitest no procesa CSS: se lee el archivo y se buscan sus reglas.
const css = readFileSync(resolve(process.cwd(), 'src/index.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
const regla = (selector: string) => [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
  .filter((m) => m[1].split(',').some((s) => s.trim() === selector)).map((m) => m[2]).join(' ')

const CERO = {
  subtotal_bruto: '0.00', descuento_lineas: '0.00', subtotal_neto: '0.00', descuento_documento: '0.00', descuento_aplicado: '0.00', descuento_pendiente: '0.00',
  base_gravada: '0.00', base_sin_iva: '0.00', iva: '0.00', lineas_sin_iva: 0, total: '0.00', total_visible: '0.00', descuento_excede_subtotal: false,
}
function documento(extra: Partial<Ingreso> = {}): Ingreso {
  const linea = (id: number) => ({
    id, referencia_id: id, cantidad: 2, costo_unitario: '100000.00', descuento_porcentaje: '0', iva_porcentaje: '19',
    neto: '200000.00', referencia: { codigo_referencia: `RN-${id}`, descripcion: 'ARRANQUE 12V' },
  })
  return {
    id: 7, tipo: 'factura', estado: 'confirmado', forma_pago: 'credito', proveedor_id: 1, proveedor: { id: 1, nombre: 'Molpartes SAS', asesor: 'Mario', plazo_dias: 30 },
    numero_documento: '22512', fecha: '2026-11-26', vence_el: '2026-12-26', descuento_documento: '0', descuento_documento_porcentaje: null, total: '238000.00',
    items: [linea(1), linea(2)], totales: CERO, factura: null, remisiones: [], correcciones: [], ...extra,
  } as unknown as Ingreso
}

function montarPanel(doc: Ingreso = documento()) {
  render(
    <MemoryRouter>
      <QueryClientProvider client={new QueryClient()}>
        <AvisosProvider><PanelCorreccion ingreso={doc} onCancelar={() => {}} onCorregido={() => {}} /></AvisosProvider>
      </QueryClientProvider>
    </MemoryRouter>,
  )
  return userEvent.setup()
}
function montarDetalle(doc: Ingreso = documento()) {
  http.get.mockResolvedValue({ data: doc })
  render(
    <MemoryRouter initialEntries={['/logistica/ingresos/7']}>
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <AvisosProvider><Routes><Route path="/logistica/ingresos/:id" element={<IngresoDetalle />} /></Routes></AvisosProvider>
      </QueryClientProvider>
    </MemoryRouter>,
  )
}

beforeEach(() => {
  Object.values(http).forEach((f) => f.mockReset())
  Element.prototype.scrollIntoView = vi.fn()
})

describe('RF-28: filas de la corrección más bajas', () => {
  it('inputs y selector de 36 px, relleno vertical menor y contenido centrado, solo en la tabla de la corrección', () => {
    const campos = regla('.tabla-lineas.tabla-correccion input.celda-numero')
    expect(campos).toMatch(/min-height:\s*36px/)
    expect(campos).toMatch(/height:\s*36px/)
    expect(regla('.tabla-lineas.tabla-correccion select')).toMatch(/height:\s*36px/)
    const celdas = regla('.tabla-correccion td')
    expect(celdas).toMatch(/vertical-align:\s*middle/)
    expect(celdas).toMatch(/padding-top:\s*8px/)
    expect(regla('.tabla-correccion td.celda-referencia button.boton-referencia')).toMatch(/white-space:\s*nowrap/)
  })

  it('la celda de la referencia lleva la clase que mantiene el código en una línea', () => {
    montarPanel()
    const celda = screen.getByRole('button', { name: /RN-1 ARRANQUE 12V/ }).closest('td')!
    expect(celda.classList.contains('celda-referencia')).toBe(true)
  })
})

describe('RF-28: «Quitar» compacto', () => {
  it('32 px, texto e icono de 13 px, sin relleno de más y en contorno de peligro también con el cursor o el foco', () => {
    const base = regla('.tabla-correccion .acciones-linea .boton.boton-fila')
    expect(base).toMatch(/height:\s*32px/)
    expect(base).toMatch(/font-size:\s*13px/)
    expect(regla('.tabla-correccion .acciones-linea .boton.boton-fila svg')).toMatch(/width:\s*13px/)
    const hover = regla('.tabla-correccion .acciones-linea .boton.boton-fila-anular:hover:not(:disabled)')
    expect(hover).toMatch(/background:\s*var\(--error-fondo\)/) // no se llena de rojo sólido
    expect(hover).toMatch(/color:\s*var\(--peligro\)/)
  })

  it('el nombre accesible es «Quitar <referencia>» y la acción es la de siempre (marca la línea como quitada)', async () => {
    const usuario = montarPanel()
    const boton = screen.getByRole('button', { name: 'Quitar RN-1' })
    expect(boton.className).toContain('boton-fila-anular')
    await usuario.click(boton)
    const fila = screen.getByRole('button', { name: 'Deshacer · RN-1' }).closest('tr')!
    expect(fila.className).toContain('reversado') // la línea se marca como quitada (se puede deshacer)
    expect(within(fila).queryByRole('button', { name: 'Quitar RN-1' })).toBeNull()
  })
})

