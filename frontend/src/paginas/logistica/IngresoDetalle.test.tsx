import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Ingreso, IngresoItem } from '../../api/tipos'
import { AvisosProvider } from '../../componentes/Avisos'

const http = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() }))
vi.mock('../../api/cliente', async (original) => ({ ...(await original<typeof import('../../api/cliente')>()), api: http }))
// S-158: el resultado de una corrección (RF-28) se prueba con un doble del panel (el panel real tiene sus propias pruebas):
// al pulsarlo entrega lo que entregaría el panel al guardar.
const correccion = vi.hoisted(() => ({ resultado: null as unknown }))
vi.mock('./PanelCorreccion', () => ({
  PanelCorreccion: ({ onCorregido }: { onCorregido: (r: unknown) => void }) => <button type="button" onClick={() => onCorregido(correccion.resultado)}>Guardar corrección (doble)</button>,
  DialogoCorrecciones: () => null,
}))

import IngresoDetalle, { CifrasIngreso } from './IngresoDetalle'

// RF-09, S-96: el total de una compra confirmada se muestra una sola vez, como «Total».
const totales = {
  subtotal_bruto: '700000.00', descuento_lineas: '0.00', descuento_documento: '0.00', descuento_aplicado: '0.00', descuento_pendiente: '0.00',
  base_gravada: '607500.00', base_sin_iva: '0.00', iva: '115425.00', lineas_sin_iva: 0, total: '722925.00', total_visible: '722925.00',
}
const ingreso = { id: 1, estado: 'confirmado', total: '722925.00', totales } as unknown as Ingreso

describe('RF-09: notas del resumen (siete columnas fijas)', () => {
  it('«ítems sin IVA» y «por aplicar» van como nota bajo su concepto, solo cuando hay algo', () => {
    const conNotas = { ...ingreso, estado: 'borrador', totales: { ...totales, lineas_sin_iva: 2, descuento_pendiente: '15000.00', descuento_aplicado: '10000.00', total_visible: '1000.00' } } as unknown as Ingreso
    render(<CifrasIngreso ingreso={conNotas} borrador />)
    const caja = screen.getByLabelText('Totales del documento')
    expect(caja.querySelectorAll('.resumen-totales-concepto')).toHaveLength(7)
    const notaDe = (etiqueta: string) => within(caja).getByText(etiqueta).parentElement!.querySelector('small')!.textContent
    expect(notaDe('Descuento del documento')).toMatch(/por aplicar.*15\.000/)
    expect(notaDe('Base sin IVA')).toBe('2 ítems sin IVA')
    // En un documento confirmado no hay «por aplicar», pero sí el conteo de ítems sin IVA.
    render(<CifrasIngreso ingreso={{ ...conNotas, estado: 'confirmado' } as unknown as Ingreso} borrador={false} />)
    const confirmado = screen.getAllByLabelText('Totales del documento')[1]
    expect(within(confirmado).getByText('Descuento del documento').parentElement!.querySelector('small')?.textContent).toBe(' ')
  })
})

describe('RF-09, S-96: totales del documento confirmado', () => {
  it('muestra «Total» y no «Total guardado al confirmar»', () => {
    render(<CifrasIngreso ingreso={ingreso} borrador={false} />)
    expect(screen.getByText('Total')).toBeTruthy()
    expect(screen.queryByText('Total guardado al confirmar')).toBeNull()
    expect(screen.getAllByText(/722\.925/)).toHaveLength(1)
  })
})

/* ───────────── RF-09: el resumen fijo del borrador ───────────── */

const CERO = {
  subtotal_bruto: '0.00', descuento_lineas: '0.00', subtotal_neto: '0.00', descuento_documento: '0.00', descuento_aplicado: '0.00', descuento_pendiente: '0.00',
  base_gravada: '0.00', base_sin_iva: '0.00', iva: '0.00', lineas_sin_iva: 0, total: '0.00', total_visible: '0.00', descuento_excede_subtotal: false,
}
const linea = (extra: Partial<IngresoItem> = {}): IngresoItem => ({
  id: 11, referencia_id: 3, referencia: { codigo_referencia: 'RN-4410', descripcion: 'ARRANQUE 12V' }, cantidad: 2, costo_unitario: '100000.00',
  descuento_porcentaje: '0', iva_porcentaje: '19', neto: '200000.00', base: '200000.00', iva: '38000.00', cantidad_cubierta: 0, ...extra,
})
const documento = (extra: Partial<Ingreso> = {}): Ingreso => ({
  id: 7, tipo: 'factura', estado: 'borrador', forma_pago: 'contado', proveedor_id: 1,
  proveedor: { id: 1, nombre: 'Proveedor Uno', asesor: null, plazo_dias: 30 },
  numero_documento: '22512', fecha: '2026-11-01', vence_el: null, descuento_documento: '0', descuento_documento_porcentaje: null,
  total: null, confirmado_at: null, items: [], totales: CERO, factura: null, remisiones: [], diferencia_aceptada: false, diferencia_motivo: null,
  ...extra,
}) as unknown as Ingreso
/** Un borrador con una línea de 2 × $ 100.000 al 19 % de IVA: subtotal 200.000, IVA 38.000, total 238.000. */
const T1 = { ...CERO, subtotal_bruto: '200000.00', subtotal_neto: '200000.00', base_gravada: '200000.00', iva: '38000.00', total: '238000.00', total_visible: '238000.00' }
/** Lo mismo con un 20 % de descuento en la línea: 160.000 + 30.400 = 190.400. */
const T2 = { ...T1, descuento_lineas: '40000.00', subtotal_neto: '160000.00', base_gravada: '160000.00', iva: '30400.00', total: '190400.00', total_visible: '190400.00' }
/** Con un descuento del documento de $ 50.000 prorrateado antes del IVA: 150.000 + 28.500 = 178.500. */
const T3 = { ...T1, descuento_documento: '50000.00', descuento_aplicado: '50000.00', subtotal_neto: '200000.00', base_gravada: '150000.00', iva: '28500.00', total: '178500.00', total_visible: '178500.00' }

function montar() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <MemoryRouter initialEntries={['/logistica/ingresos/7']}>
      <QueryClientProvider client={qc}>
        <AvisosProvider>
          <Routes><Route path="/logistica/ingresos/:id" element={<IngresoDetalle />} /></Routes>
        </AvisosProvider>
      </QueryClientProvider>
    </MemoryRouter>,
  )
}
const resumen = async () => screen.findByLabelText('Totales del documento')
const valorDe = (caja: HTMLElement, etiqueta: string) => within(caja).getByText(etiqueta).parentElement!.querySelector('strong')!.textContent
const lector = () => screen.findByLabelText('Lector de código de referencia') as Promise<HTMLInputElement>

describe('RF-09: resumen fijo del borrador (Subtotal … Total) sobre el lector', () => {
  beforeEach(() => { Object.values(http).forEach((f) => f.mockReset()) })

  it('un borrador vacío muestra $ 0 en todo, sin «Ver desglose» y con solo el contador en el pie', async () => {
    http.get.mockResolvedValue({ data: documento() })
    montar()
    const caja = await resumen()
    for (const etiqueta of ['Subtotal', 'Descuento de ítems', 'Descuento del documento', 'Base gravada', 'Base sin IVA', 'IVA', 'Total']) {
      expect(valorDe(caja, etiqueta), etiqueta).toMatch(/^\$\s?0$/)
    }
    // Siete columnas fijas; «Ítems sin IVA» y «Descuento por aplicar» ya no son columnas: son una nota bajo su concepto y solo si hay algo.
    expect(caja.querySelectorAll('.resumen-totales-concepto')).toHaveLength(7)
    expect(caja.querySelectorAll('.resumen-totales-sec:not(.vacia)')).toHaveLength(0)
    expect(screen.queryByText('Ver desglose')).toBeNull()
    expect(document.querySelector('.ingreso-barra-resumen')?.textContent?.trim()).toBe('0 ítems')
    // El resumen va dentro del bloque fijo, antes del campo de escaneo.
    const fijo = caja.closest('.ingreso-fijo') as HTMLElement
    expect(fijo.contains(screen.getByLabelText('Lector de código de referencia'))).toBe(true)
    expect(caja.compareDocumentPosition(screen.getByLabelText('Lector de código de referencia')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('al escanear un ítem el resumen se actualiza y el lector conserva el foco', async () => {
    http.get.mockResolvedValue({ data: documento() })
    http.post.mockResolvedValue({ data: { ...documento({ items: [linea()], totales: T1 }), item_escaneado_id: 11 } })
    montar()
    const entrada = await lector()
    await userEvent.type(entrada, 'RN-4410{Enter}')
    await waitFor(() => expect(valorDe(screen.getByLabelText('Totales del documento'), 'Total')).toMatch(/238\.000/))
    const caja = screen.getByLabelText('Totales del documento')
    expect(valorDe(caja, 'Subtotal')).toMatch(/200\.000/)
    expect(valorDe(caja, 'IVA')).toMatch(/38\.000/)
    expect(document.querySelector('.ingreso-barra-resumen')?.textContent?.trim()).toBe('1 ítem')
    expect(document.activeElement).toBe(entrada)
  })

  it('al quitar el ítem el resumen vuelve a $ 0', async () => {
    http.get.mockResolvedValue({ data: documento({ items: [linea()], totales: T1 }) })
    http.delete.mockResolvedValue({ data: documento() })
    montar()
    expect(valorDe(await resumen(), 'Total')).toMatch(/238\.000/)
    const u = userEvent.setup()
    await u.click(await screen.findByRole('button', { name: 'Quitar el ítem RN-4410' }))
    await u.click(screen.getByRole('button', { name: 'Sí' }))
    await waitFor(() => expect(valorDe(screen.getByLabelText('Totales del documento'), 'Total')).toMatch(/^\$\s?0$/))
  })

  it('al cambiar el descuento de una línea el resumen refleja lo que devuelve el backend', async () => {
    http.get.mockResolvedValue({ data: documento({ items: [linea()], totales: T1 }) })
    http.patch.mockResolvedValue({ data: documento({ items: [linea({ descuento_porcentaje: '20', neto: '160000.00' })], totales: T2 }) })
    montar()
    await resumen()
    const u = userEvent.setup()
    await u.click(await screen.findByRole('button', { name: /Desc\. % de RN-4410: 0 %/ }))
    const campo = await screen.findByLabelText('Desc. % de RN-4410')
    await u.clear(campo)
    await u.type(campo, '20{Enter}')
    await waitFor(() => expect(valorDe(screen.getByLabelText('Totales del documento'), 'Total')).toMatch(/190\.400/))
    const caja = screen.getByLabelText('Totales del documento')
    expect(valorDe(caja, 'Descuento de ítems')).toMatch(/40\.000/)
    expect(valorDe(caja, 'Base gravada')).toMatch(/160\.000/)
    expect(http.patch).toHaveBeenCalledWith('/ingresos/7/items/11', expect.objectContaining({ descuento_porcentaje: 20 }))
  })

  it('al editar las condiciones (forma de pago y vencimiento) el resumen sigue lo que devuelve el backend', async () => {
    http.get.mockResolvedValue({ data: documento({ items: [linea()], totales: T1 }) })
    http.patch.mockResolvedValue({ data: documento({ items: [linea()], totales: T3, forma_pago: 'credito', vence_el: '2026-12-01', descuento_documento: '50000.00' }) })
    montar()
    await resumen()
    const u = userEvent.setup()
    await u.click(await screen.findByRole('button', { name: 'Editar las condiciones del documento' }))
    await u.selectOptions(await screen.findByLabelText('Forma de pago'), 'credito')
    await u.click(screen.getByRole('button', { name: 'Guardar' }))
    await waitFor(() => expect(valorDe(screen.getByLabelText('Totales del documento'), 'Total')).toMatch(/178\.500/))
    const caja = screen.getByLabelText('Totales del documento')
    expect(valorDe(caja, 'Descuento del documento')).toMatch(/50\.000/)
    expect(valorDe(caja, 'Base gravada')).toMatch(/150\.000/)
    expect(await screen.findByText('Crédito')).toBeTruthy()
  })

  it('«Cómo se agrega un ítem» es un botón «?» con globo: se abre, se cierra con Esc y el foco vuelve al lector', async () => {
    http.get.mockResolvedValue({ data: documento() })
    montar()
    const entrada = await lector()
    expect(document.querySelector('details.ayuda-lector')).toBeNull()
    const u = userEvent.setup()
    const boton = screen.getByRole('button', { name: 'Cómo se agrega un ítem' })
    expect(boton.getAttribute('aria-expanded')).toBe('false')
    await u.click(boton)
    expect(boton.getAttribute('aria-expanded')).toBe('true')
    expect(screen.getByRole('note').textContent).toContain('Leer el mismo código otra vez suma 1')
    await u.keyboard('{Escape}')
    expect(screen.queryByRole('note')).toBeNull()
    await waitFor(() => expect(document.activeElement).toBe(entrada))
  })

  it('al agregar un ítem la tabla se desplaza hasta la línea nueva y el foco sigue en el lector', async () => {
    const aVista = vi.fn()
    Element.prototype.scrollIntoView = aVista
    http.get.mockResolvedValue({ data: documento({ items: [linea()], totales: T1 }) })
    http.post.mockResolvedValue({ data: { ...documento({ items: [linea(), linea({ id: 12, referencia_id: 4, referencia: { codigo_referencia: 'RN-9', descripcion: 'OTRO' } })], totales: T1 }), item_escaneado_id: 12 } })
    montar()
    const entrada = await lector()
    await userEvent.type(entrada, 'RN-9{Enter}')
    await waitFor(() => expect(aVista).toHaveBeenCalledWith({ block: 'nearest' }))
    expect(aVista.mock.instances[0]).toBe(document.querySelector('.ingreso-tabla [data-item-id="12"]'))
    expect(document.activeElement).toBe(entrada)
  })

  it('al confirmar, el documento muestra las mismas cifras que tenía el resumen del borrador', async () => {
    const borrador = documento({ items: [linea()], totales: T3, descuento_documento: '50000.00' })
    http.get.mockResolvedValue({ data: borrador })
    http.post.mockResolvedValue({ data: { ...borrador, estado: 'confirmado', total: T3.total, confirmado_at: '2026-11-30T10:00:00-05:00', totales: { ...T3, total: T3.total } } })
    montar()
    const antes = (await resumen()).textContent
    const u = userEvent.setup()
    await u.click(await screen.findByRole('button', { name: 'Confirmar ingreso y crear unidades' }))
    await screen.findByRole('button', { name: 'Corregir' })
    const despues = screen.getByLabelText('Totales del documento').textContent
    expect(despues).toBe(antes)
    expect(document.querySelector('.ingreso-fijo')).toBeNull() // confirmado: ya no hay lector ni bloque fijo
  })
})

/* ───────────── S-158: corrección y descuentos del documento en el centro de alertas ───────────── */

describe('S-158: la corrección guardada y los descuentos del documento llegan al centro de alertas', () => {
  beforeEach(() => { Object.values(http).forEach((f) => f.mockReset()); sessionStorage.clear() })
  const centro = () => document.querySelector('[data-centro-alertas]') as HTMLElement

  it('S-158: «Corrección guardada» va al centro, persistente y con su enlace a las etiquetas pendientes', async () => {
    const confirmado = documento({ estado: 'confirmado', total: '238000.00', confirmado_at: '2026-11-30T10:00:00-05:00', items: [linea()], totales: T1 })
    correccion.resultado = {
      ingreso: confirmado,
      correccion: { id: 1, created_at: '2026-12-01T10:00:00-05:00', motivo: 'Faltaba una unidad', unidades_creadas: 1, unidades_retiradas: 0, total_anterior: '238000.00', total_nuevo: '238000.00' },
    }
    http.get.mockResolvedValue({ data: confirmado })
    montar()
    const u = userEvent.setup()
    await u.click(await screen.findByRole('button', { name: 'Corregir' }))
    await u.click(await screen.findByRole('button', { name: 'Guardar corrección (doble)' }))

    await waitFor(() => expect(centro().textContent).toMatch(/Corrección guardada: 1 unidad\(es\) creada\(s\) y 0 retirada\(s\)\. Total \$\s?238\.000\./))
    const alerta = centro().querySelector('.alerta.ok') as HTMLElement
    expect(alerta.classList.contains('temporal')).toBe(false)
    expect(within(alerta).getByRole('link', { name: 'Imprimir etiquetas pendientes' }).getAttribute('href')).toBe('/logistica/etiquetas?ingreso=7&pendientes=1')
    expect(document.querySelector('.detalle-compra .aviso')).toBeNull()
  })

  it('S-158: el descuento guardado sin ítems va al centro como información', async () => {
    http.get.mockResolvedValue({ data: documento({ descuento_documento: '50000.00', totales: { ...CERO, descuento_documento: '50000.00' } }) })
    montar()
    await waitFor(() => expect(centro().querySelector('.alerta.info')?.textContent).toMatch(/El descuento de \$\s?50\.000 se guardó y se aplicará cuando agregue los ítems\./))
    expect(document.querySelector('.detalle-compra .aviso')).toBeNull()
  })

  it('S-158: un descuento mayor que el subtotal va al centro como atención', async () => {
    http.get.mockResolvedValue({ data: documento({
      items: [linea()], descuento_documento: '300000.00',
      totales: { ...T1, descuento_documento: '300000.00', descuento_aplicado: '200000.00', descuento_pendiente: '100000.00' },
    }) })
    montar()
    await waitFor(() => expect(centro().querySelector('.alerta.atencion')?.textContent)
      .toMatch(/El descuento \(\$\s?300\.000\) es mayor que el subtotal de los ítems \(\$\s?200\.000\): faltan \$\s?100\.000 por aplicar\./))
    expect(document.querySelector('.detalle-compra .aviso')).toBeNull()
  })
})

describe('S-169: detalle de un saldo inicial (documento de solo valor)', () => {
  beforeEach(() => { Object.values(http).forEach((f) => f.mockReset()) })

  it('muestra proveedor, número, fecha, valor, vencimiento y estado; sin tabla de líneas, «Corregir» ni «Imprimir etiquetas»', async () => {
    http.get.mockResolvedValue({ data: documento({ estado: 'confirmado', forma_pago: 'credito', saldo_inicial: true, total: '1643934.00', vence_el: '2026-09-24', fecha: '2026-08-25', numero_documento: 'LUC1252' }) })
    montar()
    const resumen = await screen.findByLabelText('Resumen del saldo inicial')
    for (const texto of ['Proveedor Uno', 'LUC1252', 'Confirmada']) expect(within(resumen).getByText(texto)).toBeTruthy()
    expect(within(resumen).getByText('Valor').nextSibling!.textContent).toMatch(/1\.643\.934/)
    expect(screen.getByRole('heading', { name: 'Saldo inicial LUC1252' })).toBeTruthy()
    expect(screen.queryByRole('table')).toBeNull()
    expect(screen.queryByText('Escanee el primer producto.')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Corregir' })).toBeNull()
    expect(screen.queryByText('Imprimir etiquetas')).toBeNull()
  })

  it('un documento normal confirmado conserva «Corregir» e «Imprimir etiquetas»', async () => {
    http.get.mockResolvedValue({ data: documento({ estado: 'confirmado', items: [linea()], totales: T1 }) })
    montar()
    expect(await screen.findByRole('button', { name: 'Corregir' })).toBeTruthy()
    expect(screen.getByText('Imprimir etiquetas')).toBeTruthy()
  })
})
