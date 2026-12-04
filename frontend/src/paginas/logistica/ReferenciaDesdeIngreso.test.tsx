import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Ingreso, IngresoItem } from '../../api/tipos'
import { AvisosProvider } from '../../componentes/Avisos'

// RF-09 / RF-28: la referencia de cada fila de ítems abre una ventana (movimientos y edición) desde el borrador,
// la corrección y el documento confirmado. Solo presentación y navegación: no cambia datos ni reglas.
const http = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), patch: vi.fn(), put: vi.fn(), delete: vi.fn() }))
const sesion = vi.hoisted(() => ({ rol: 'logistica' as string }))
vi.mock('../../api/cliente', async (original) => ({ ...(await original<typeof import('../../api/cliente')>()), api: http }))
vi.mock('../../auth/AuthProvider', () => ({
  useAuth: () => ({ usuario: { id: 1, name: 'P', usuario: 'p', rol: sesion.rol, preferencias: {} }, tieneRol: (...r: string[]) => sesion.rol === 'admin' || r.includes(sesion.rol) }),
}))

import IngresoDetalle from './IngresoDetalle'
import DialogoReferenciaItem from '../../componentes/ingresos/DialogoReferenciaItem'

const CERO = {
  subtotal_bruto: '200000.00', descuento_lineas: '0.00', subtotal_neto: '200000.00', descuento_documento: '0.00', descuento_aplicado: '0.00', descuento_pendiente: '0.00',
  base_gravada: '200000.00', base_sin_iva: '0.00', iva: '38000.00', lineas_sin_iva: 0, total: '238000.00', total_visible: '238000.00', descuento_excede_subtotal: false,
}
const linea = (extra: Partial<IngresoItem> = {}): IngresoItem => ({
  id: 11, referencia_id: 3, referencia: { codigo_referencia: 'RN-4410', descripcion: 'ARRANQUE 12V' }, cantidad: 2, costo_unitario: '100000.00',
  descuento_porcentaje: '0', iva_porcentaje: '19', neto: '200000.00', base: '200000.00', iva: '38000.00', cantidad_cubierta: 0, ...extra,
})
const documento = (estado: Ingreso['estado'] = 'borrador'): Ingreso => ({
  id: 7, tipo: 'factura', estado, forma_pago: 'contado', proveedor_id: 1, proveedor: { id: 1, nombre: 'Proveedor Uno', asesor: null, plazo_dias: 30 },
  numero_documento: '22512', fecha: '2026-11-01', vence_el: null, descuento_documento: '0.00', descuento_documento_porcentaje: null,
  total: estado === 'confirmado' ? '238000.00' : null, confirmado_at: estado === 'confirmado' ? '2026-11-02T10:00:00-05:00' : null,
  items: [linea()], totales: CERO, factura: null, remisiones: [], diferencia_aceptada: false, diferencia_motivo: null, correcciones: [], corregido: false,
}) as unknown as Ingreso
const referencia = (extra: Record<string, unknown> = {}) => ({
  id: 3, codigo_referencia: 'RN-4410', codigo_fabricante: null, descripcion: 'ARRANQUE 12V', proveedor_id: 1, categoria_id: 2, codigo_universal_id: null, calidad: 'fino',
  precio_venta: '350000.00', iva_venta_porcentaje: '19', existencia: 7, stock_minimo: null, proveedor: { id: 1, nombre: 'Proveedor Uno' }, categoria: { id: 2, nombre: 'ARRANQUES' },
  ultimo_costo: { valor: '100000.00', fecha: '2026-11-01' }, ...extra,
})
const movimiento = (id: number, tipo: string, etiqueta: string, usuario: string) => ({
  id, tipo, created_at: '2026-11-20T10:00:00-05:00', metodo_captura: 'escaneado', usuario: { id: 1, name: usuario },
  referencia: { id: 3, codigo_referencia: 'RN-4410', descripcion: 'X', calidad: null, proveedor: { id: 1, nombre: 'P' } }, unidad: { id, codigo_barras: `A80${id}` }, origen: { tipo, id, etiqueta },
})

let ingresoActual: Ingreso
function simular() {
  http.get.mockImplementation(async (url: string) => {
    if (url === '/ingresos/7') return { data: ingresoActual }
    if (url === '/referencias/3') return { data: referencia() }
    if (url === '/movimientos-inventario') return { data: { data: [movimiento(1, 'ingreso', 'Factura 22512', 'Ana'), movimiento(2, 'venta', 'Venta #5', 'Luis')], current_page: 1, last_page: 1, total: 2, per_page: 10 } }
    if (url === '/proveedores') return { data: [{ id: 1, nombre: 'Proveedor Uno', nit: '1', asesor: null, plazo_dias: 30 }] }
    if (url === '/categorias') return { data: [{ id: 2, nombre: 'ARRANQUES', admite_codigo_universal: false, nombre_producto: null }] }
    return { data: { data: [] } }
  })
}
function montar() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  return render(
    <MemoryRouter initialEntries={['/logistica/ingresos/7']}>
      <QueryClientProvider client={qc}>
        <AvisosProvider><Routes><Route path="/logistica/ingresos/:id" element={<IngresoDetalle />} /></Routes></AvisosProvider>
      </QueryClientProvider>
    </MemoryRouter>,
  )
}
const botonReferencia = () => screen.findByRole('button', { name: /RN-4410.*Ver movimientos o editar/ })

beforeEach(() => {
  Object.values(http).forEach((f) => f.mockReset())
  sesion.rol = 'logistica'
  ingresoActual = documento()
  simular()
})

describe('RF-09 / RF-28: ventana de la referencia desde la tabla de ítems', () => {
  it('borrador: la referencia es un botón con tooltip; abre datos, últimos movimientos, «Ver todos» y «Editar producto»', async () => {
    montar()
    const boton = await botonReferencia()
    expect(boton.tagName).toBe('BUTTON')
    expect(boton.getAttribute('title')).toBe('Ver movimientos o editar')
    await userEvent.click(boton)

    const modal = await screen.findByRole('dialog', { name: 'RN-4410' })
    expect(within(modal).getByText('$ 350.000')).toBeTruthy() // precio de venta
    expect(within(modal).getByText('ARRANQUES')).toBeTruthy()
    expect(within(modal).getByText('$ 100.000')).toBeTruthy() // último costo
    expect(within(modal).getByText('7')).toBeTruthy() // existencia
    const filas = await within(modal).findAllByRole('row')
    expect(filas).toHaveLength(3) // cabecera + 2 movimientos
    expect(within(modal).getByText('Entrada por compra')).toBeTruthy()
    expect(within(modal).getByText('Factura 22512')).toBeTruthy()
    expect(http.get).toHaveBeenCalledWith('/movimientos-inventario', expect.objectContaining({ params: expect.objectContaining({ referencia_id: '3', por_pagina: 10 }) }))
    const todos = within(modal).getByRole('link', { name: 'Ver todos los movimientos' })
    expect(todos.getAttribute('href')).toContain('referencia=3')
    expect(within(modal).getByRole('button', { name: 'Editar producto' })).toBeTruthy()
  })

  it('un clic en cantidad, costo, descuento, IVA o «Quitar» no abre la ventana', async () => {
    montar()
    await botonReferencia()
    const u = userEvent.setup()
    // «Quitar» pide confirmación en la fila, no abre ninguna ventana.
    await u.click(await screen.findByRole('button', { name: /Quitar el ítem RN-4410/ }))
    expect(screen.getByRole('group', { name: 'Quitar RN-4410' })).toBeTruthy()
    expect(screen.queryByRole('dialog')).toBeNull()
    await u.click(screen.getByRole('button', { name: 'No' }))
    // Un valor de la fila abre la edición de la fila, no la ventana de la referencia.
    await u.click(screen.getByRole('button', { name: /Cantidad de RN-4410/ }))
    expect(screen.getByLabelText('Cantidad de RN-4410')).toBeTruthy()
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('borrador: al cerrar la ventana el foco vuelve al campo de escaneo', async () => {
    montar()
    const u = userEvent.setup()
    await u.click(await botonReferencia())
    const modal = await screen.findByRole('dialog', { name: 'RN-4410' })
    await u.click(within(modal).getByRole('button', { name: 'Cerrar', description: '' }).closest('footer')!.querySelector('button.secundario') as HTMLElement)
    await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText('Lector de código de referencia')))
  })

  it('«Editar producto» abre el formulario de Inventario encima y, al guardar, la tabla toma los datos nuevos sin perder el resto', async () => {
    montar()
    const u = userEvent.setup()
    await u.click(await botonReferencia())
    await u.click(await screen.findByRole('button', { name: 'Editar producto' }))
    const form = await screen.findByRole('dialog', { name: 'Editar referencia' })
    expect(screen.getAllByRole('dialog')).toHaveLength(2) // la ventana de la referencia sigue debajo

    http.put.mockResolvedValue({ data: referencia({ descripcion: 'ARRANQUE 24V REFORZADO' }) })
    const campo = within(form).getByLabelText('Descripción (vehículo o detalle)')
    await u.clear(campo)
    await u.type(campo, 'ARRANQUE 24V REFORZADO')
    await u.click(within(form).getByRole('button', { name: 'Guardar' }))

    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Editar referencia' })).toBeNull())
    expect(http.put).toHaveBeenCalledWith('/referencias/3', expect.objectContaining({ descripcion: 'ARRANQUE 24V REFORZADO' }))
    // La tabla de ítems ya muestra el nombre nuevo; la cantidad y el costo siguen igual y no se volvió a pedir el documento.
    const fila = (await screen.findByRole('button', { name: /RN-4410 ARRANQUE 24V REFORZADO\. Ver movimientos o editar/ })).closest('tr') as HTMLElement
    expect(within(fila).getByRole('button', { name: /Cantidad de RN-4410: 2/ })).toBeTruthy()
    expect(within(fila).getByRole('button', { name: /Costo de RN-4410: .*100\.000/ })).toBeTruthy()
    expect(http.get.mock.calls.filter(([url]) => url === '/ingresos/7')).toHaveLength(1)
  })

  it('documento confirmado: también abre la ventana', async () => {
    ingresoActual = documento('confirmado')
    montar()
    await userEvent.click(await botonReferencia())
    expect(await screen.findByRole('dialog', { name: 'RN-4410' })).toBeTruthy()
  })

  it('corrección: abre la ventana y, al editar la referencia, conserva lo escrito en la tabla', async () => {
    ingresoActual = documento('confirmado')
    montar()
    const u = userEvent.setup()
    await u.click(await screen.findByRole('button', { name: 'Corregir' }))
    const cantidad = await screen.findByLabelText('Cantidad de RN-4410')
    await u.clear(cantidad)
    await u.type(cantidad, '9')

    await u.click(await botonReferencia())
    await u.click(await screen.findByRole('button', { name: 'Editar producto' }))
    const form = await screen.findByRole('dialog', { name: 'Editar referencia' })
    http.put.mockResolvedValue({ data: referencia({ descripcion: 'NOMBRE NUEVO' }) })
    const campo = within(form).getByLabelText('Descripción (vehículo o detalle)')
    await u.clear(campo)
    await u.type(campo, 'NOMBRE NUEVO')
    await u.click(within(form).getByRole('button', { name: 'Guardar' }))

    await screen.findByRole('button', { name: /RN-4410 NOMBRE NUEVO\. Ver movimientos o editar/ })
    expect((screen.getByLabelText('Cantidad de RN-4410') as HTMLInputElement).value).toBe('9')
  })
})

describe('RF-09: permisos de la ventana de la referencia', () => {
  function abrirComo(rol: string) {
    sesion.rol = rol
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    render(
      <MemoryRouter>
        <QueryClientProvider client={qc}><DialogoReferenciaItem referenciaId={3} onCerrar={() => {}} /></QueryClientProvider>
      </MemoryRouter>,
    )
  }

  it('un rol sin permiso (mostrador) ve los datos, pero no «Editar producto» ni los movimientos', async () => {
    abrirComo('mostrador')
    await screen.findByText('$ 350.000')
    expect(screen.queryByRole('button', { name: 'Editar producto' })).toBeNull()
    expect(screen.queryByText('Últimos movimientos')).toBeNull()
    expect(http.get.mock.calls.some(([url]) => url === '/movimientos-inventario')).toBe(false)
  })

  it('logística y administrador sí ven «Editar producto»', async () => {
    abrirComo('admin')
    expect(await screen.findByRole('button', { name: 'Editar producto' })).toBeTruthy()
  })
})
