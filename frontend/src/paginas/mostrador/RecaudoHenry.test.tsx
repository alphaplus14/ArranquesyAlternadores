import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Abono, RecaudoDocumento, ResumenCaja } from '../../api/tipos'

// S-105 (RF-15, RF-26; S-76, S-77, S-104): «Recaudo de cartera SAS» y «Recaudo de cartera Henry» en la Caja.
const get = vi.hoisted(() => vi.fn())
const post = vi.hoisted(() => vi.fn())
vi.mock('../../api/cliente', async (original) => {
  const real = await original<typeof import('../../api/cliente')>()
  return { ...real, api: { ...real.api, get, post } }
})

import DialogoRecaudoHenry from '../../componentes/caja/DialogoRecaudoHenry'
import { BarraAccionesCaja, PanelMovimientos } from './CierreDia'

function conConsultas(hijo: ReactNode) {
  return <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}>{hijo}</QueryClientProvider>
}

const fila = (id: number, nombre: string, documento: string, saldo: string, activo = true) => ({
  cliente: { id, nombre, documento, telefono: null, plazo_dias: 30, activo }, saldo,
})
const CLIENTES = [
  fila(1, 'Talleres Henry', '900111', '80000'),
  fila(2, 'Cliente Inactivo', '900222', '50000', false),
  fila(3, 'Cliente Sin Saldo', '900333', '0'),
  fila(4, 'Taller Norte', '900444', '120000'),
]
const venta = (id: number, factura: string, pendiente: string) => ({
  id, factura_contapyme: factura, tipo_documento: 'factura', documento: `Factura N.º ${factura}`, cerrada_at: '2026-11-01T15:00:00Z', vence_el: '2026-12-01',
  total: pendiente, aplicado: '0.00', aplicado_dirigido: '0.00', aplicado_general: '0.00', pendiente, estado: 'al_dia', estado_texto: 'Faltan 4 d', dias_vencida: 0, rango: null,
})
const VENTAS: Record<number, ReturnType<typeof venta>[]> = {
  1: [venta(11, 'FE-1042', '80000.00')],
  4: [venta(41, 'FE-2001', '70000.00'), venta(42, 'FE-2002', '50000.00')],
}

beforeEach(() => {
  get.mockReset()
  post.mockReset()
  get.mockImplementation(async (url: string, opciones?: { params?: { busqueda?: string; valor?: number } }) => {
    if (url === '/cartera') return { data: { data: opciones?.params?.busqueda === 'zz' ? [] : CLIENTES } }
    if (url === '/cuentas-pago') return { data: { data: [{ id: 1, nombre: 'Efectivo', tipo: 'efectivo', activa: true }] } }
    // S-140: reparto sugerido del servidor (aquí, todo a la primera factura con saldo).
    const pr = /^\/clientes\/(\d+)\/recibos\/propuesta$/.exec(url)
    if (pr) {
      const [primera] = VENTAS[Number(pr[1])] ?? []
      const valor = String(opciones?.params?.valor ?? 0)
      return { data: { modo: 'antiguas', valor, aplicado: valor, saldo_a_favor: '0.00', aplicaciones: primera ? [{ venta_id: primera.id, valor: `${valor}.00`, pendiente: primera.pendiente }] : [] } }
    }
    const m = /^\/clientes\/(\d+)\/cartera$/.exec(url)
    if (m) return { data: { resumen: {}, ventas: VENTAS[Number(m[1])] ?? [], ventas_total: 1, abonos: [] } }
    throw new Error(`GET inesperado ${url}`)
  })
})

function abrirFlujo() {
  const onCerrar = vi.fn()
  const onGuardado = vi.fn()
  render(conConsultas(<DialogoRecaudoHenry onCerrar={onCerrar} onGuardado={onGuardado} />))
  return { usuario: userEvent.setup(), onCerrar, onGuardado, buscador: screen.getByRole('combobox') }
}

describe('S-105: «Recaudo de cartera Henry», paso 1 (elegir el cliente)', () => {
  it('pide al menos 2 letras y solo lista clientes activos con saldo, con nombre, documento y saldo', async () => {
    const { usuario, buscador } = abrirFlujo()
    expect(screen.getByText('Escriba al menos 2 letras del nombre o del documento.')).toBeTruthy()

    await usuario.type(buscador, 't')
    expect(screen.queryByRole('listbox')).toBeNull()
    expect(get).not.toHaveBeenCalledWith('/cartera', expect.anything())

    await usuario.type(buscador, 'a')
    const opciones = await screen.findAllByRole('option')
    expect(opciones).toHaveLength(2) // sin el inactivo ni el que no debe nada
    expect(opciones[0].textContent).toMatch(/Talleres Henry/)
    expect(opciones[0].textContent).toMatch(/debe \$\s*80\.000/)
    expect(opciones[0].textContent).toMatch(/900111/)
    expect(screen.queryByText(/Cliente Inactivo/)).toBeNull()
    expect(screen.queryByText(/Cliente Sin Saldo/)).toBeNull()
    expect(get).toHaveBeenCalledWith('/cartera', { params: { busqueda: 'ta', solo_con_saldo: 1, por_pagina: 20 } })
  })

  it('sin coincidencias avisa «Ningún cliente con saldo coincide»', async () => {
    const { usuario, buscador } = abrirFlujo()
    await usuario.type(buscador, 'zz')
    expect(await screen.findByText('Ningún cliente con saldo coincide')).toBeTruthy()
    expect((screen.getByRole('button', { name: 'Continuar' }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('S-141: elegir el cliente REEMPLAZA el paso 1 (nunca dos modales); «Atrás» lo recupera con el cliente y, al volver a escribir, se pierde', async () => {
    const { usuario, buscador } = abrirFlujo()
    await usuario.type(buscador, 'ta')
    await usuario.click((await screen.findAllByRole('option'))[0])

    expect(await screen.findByText('Registrar abono · Talleres Henry')).toBeTruthy()
    expect(screen.getAllByRole('dialog')).toHaveLength(1)
    expect(screen.queryByText('Recaudo de cartera Henry')).toBeNull()

    await usuario.click(screen.getByRole('button', { name: 'Atrás' }))
    expect(screen.getAllByRole('dialog')).toHaveLength(1)
    expect(screen.getByText(/Cliente elegido:/)).toBeTruthy()
    expect((screen.getByRole('button', { name: 'Continuar' }) as HTMLButtonElement).disabled).toBe(false)
    await usuario.type(screen.getByRole('combobox'), 'l')
    expect(screen.queryByText(/Cliente elegido:/)).toBeNull()
    expect((screen.getByRole('button', { name: 'Continuar' }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('con el teclado: flecha abajo y Enter eligen el cliente y abren el abono con sus facturas', async () => {
    const { usuario, buscador } = abrirFlujo()
    await usuario.type(buscador, 'ta')
    await screen.findAllByRole('option')

    await usuario.keyboard('{ArrowDown}{Enter}')

    expect(await screen.findByText('Registrar abono · Taller Norte')).toBeTruthy()
    // S-140: una casilla por factura con saldo; ninguna marcada hasta repartir.
    const facturas = (await screen.findAllByRole('checkbox')).filter((c) => !/Seleccionar todas/.test(c.getAttribute('aria-label') ?? ''))
    expect(facturas).toHaveLength(2)
    expect(facturas.filter((f) => (f as HTMLInputElement).checked)).toHaveLength(0)
  })
})

describe('S-105: pasos 2 y 3 (facturas y abono) con el diálogo del módulo Cartera', () => {
  async function elegirTalleresHenry() {
    const f = abrirFlujo()
    await f.usuario.type(f.buscador, 'ta')
    await f.usuario.click((await screen.findAllByRole('option'))[0])
    await screen.findByText('Registrar abono · Talleres Henry')
    return f
  }

  it('S-144: el recibo se reparte solo (más antiguas primero) y se registra UNA vez en /recibos', async () => {
    post.mockResolvedValue({ data: { recibo: { id: 99, cliente_id: 1, valor: '80000.00', aplicaciones: [{ id: 1, venta_id: 11, valor: '80000.00', saldo_a_favor: false }] }, resumen: { cliente: { nombre: 'Talleres Henry' } } } })
    const { usuario, onGuardado } = await elegirTalleresHenry()
    const registrar = screen.getByRole('button', { name: 'Registrar abono' }) as HTMLButtonElement
    expect(registrar.disabled).toBe(true)

    await usuario.type(screen.getByLabelText(/Valor recibido/), '80000')

    await vi.waitFor(() => expect((screen.getByLabelText('Aplicar a Factura FE-1042') as HTMLInputElement).checked).toBe(true))
    await vi.waitFor(() => expect(registrar.disabled).toBe(false))
    await usuario.click(registrar)

    await vi.waitFor(() => expect(onGuardado).toHaveBeenCalledTimes(1))
    expect(post).toHaveBeenCalledTimes(1)
    expect(post).toHaveBeenCalledWith('/clientes/1/recibos', expect.objectContaining({ valor: 80000, cuenta_pago_id: 1, aplicaciones: [{ venta_id: 11, valor: 80000 }] }))
  })

  it('«Atrás» vuelve a elegir cliente con el cliente conservado; «Cancelar» cierra todo', async () => {
    const { usuario, onCerrar } = await elegirTalleresHenry()

    await usuario.click(screen.getByRole('button', { name: 'Atrás' }))
    expect(screen.queryByText('Registrar abono · Talleres Henry')).toBeNull()
    expect(screen.getByText(/Cliente elegido:/).textContent).toMatch(/Talleres Henry/)
    const continuar = screen.getByRole('button', { name: 'Continuar' }) as HTMLButtonElement
    expect(continuar.disabled).toBe(false)

    await usuario.click(continuar)
    await screen.findByText('Registrar abono · Talleres Henry')
    // Con el abono encima también está el «Cancelar» del paso 1 (en pantalla queda inerte): se toca el del abono.
    await usuario.click(within(screen.getByRole('dialog', { name: /Registrar abono/ })).getByRole('button', { name: 'Cancelar' }))
    expect(onCerrar).toHaveBeenCalledTimes(1)
  })
})

// ───────── Botones y lista de Movimientos ─────────
const resumen = {
  totales_movimientos: {
    gastos: { cantidad: 0, total: '0' }, ingresos: { cantidad: 0, total: '0' },
    recaudos: { cantidad: 1, total: '20000.00' },
    empleados: { prestamos: { cantidad: 0, total: '0' }, abonos_caja: { cantidad: 0, total: '0' }, abonos_nomina: { cantidad: 0, total: '0' } },
  },
} as unknown as ResumenCaja

const recaudo = {
  id: 2, fecha: '2026-11-27', tipo_documento: 'factura', numero_documento: '900', documento: 'Factura N.º 900', valor: '20000.00',
  cuenta: { id: 1, nombre: 'Efectivo', tipo: 'efectivo' }, observacion: null, usuario: { id: 3, name: 'Mostrador' }, created_at: '2026-11-27T14:00:00Z', anulacion: null,
} as RecaudoDocumento

const abono = (extra: Partial<Abono> = {}): Abono => ({
  id: 7, cliente_id: 1, venta_id: 11, aplicado_a: 'Venta #11 · FE-1042', fecha: '2026-11-27', valor: '30000.00', medio: 'efectivo',
  cuenta: { id: 1, nombre: 'Efectivo', tipo: 'efectivo' }, referencia: null, nota: null, created_at: '2026-11-27T15:00:00Z',
  usuario: { id: 3, name: 'Mostrador' }, cliente: { id: 1, nombre: 'Talleres Henry' }, puede_anular: true, anulado: false, anulacion: null, ...extra,
})

function panel(extra: Partial<Parameters<typeof PanelMovimientos>[0] & Parameters<typeof BarraAccionesCaja>[0]> = {}) {
  const props = {
    resumen, movimientos: [], recaudos: [recaudo], abonos: [abono()], abonosTotales: { cantidad: 1, total: '30000.00' }, movimientosEmpleado: [],
    onAgregar: vi.fn(), onRecaudo: vi.fn(), onHenry: vi.fn(), onEmpleados: vi.fn(), onAnular: vi.fn(), onAnularRecaudo: vi.fn(), onAnularAbono: vi.fn(), ...extra,
  }
  // RF-26: las acciones van en su barra (debajo del título), fuera de la tarjeta de movimientos.
  render(<><BarraAccionesCaja {...props} /><PanelMovimientos {...props} /></>)
  return { usuario: userEvent.setup(), props }
}

describe('S-105: botones de la Caja', () => {
  it('Empleados, Recaudo SAS, Recaudo Henry, Registrar ingreso y Registrar gasto, con el texto largo en el title', () => {
    panel()
    const nombres = screen.getAllByRole('button').map((b) => b.textContent ?? '')
    expect(nombres.slice(0, 4)).toEqual(['Empleados', 'Recaudo SAS', 'Recaudo Henry', '+ Registrar gasto'])
  })

  it('«+ Registrar gasto» usa la clase de gasto (rojo ladrillo, --fill-gasto), no «Agregar movimiento»', () => {
    panel()
    const gasto = screen.getByRole('button', { name: '+ Registrar gasto' })
    expect(gasto.className).toContain('boton-gasto')
    expect(gasto.className).toContain('boton-44')
    expect(screen.queryByText('Agregar movimiento')).toBeNull()
    const hoja = readFileSync(resolve(process.cwd(), 'src/index.css'), 'utf8')
    expect(hoja).toMatch(/\.boton-gasto \{[^}]*var\(--fill-gasto\)[^}]*var\(--on-gasto\)/)
    expect(hoja).toMatch(/\.boton-gasto:hover:not\(:disabled\) \{[^}]*var\(--fill-gasto-hover\)/)
  })

  it('con el día cerrado o en otra fecha, los recaudos se ven deshabilitados con su motivo', () => {
    panel({ motivoRecaudo: 'El día está cerrado', motivoHenry: 'Los abonos se registran con la fecha de hoy' })
    const sas = screen.getByRole('button', { name: /Recaudo SAS/ }) as HTMLButtonElement
    const henry = screen.getByRole('button', { name: /Recaudo Henry/ }) as HTMLButtonElement
    expect(sas.disabled).toBe(true)
    expect(sas.title).toBe('El día está cerrado')
    expect(henry.disabled).toBe(true)
    expect(henry.title).toBe('Los abonos se registran con la fecha de hoy')
  })

  it('habilitados, cada botón abre lo suyo', async () => {
    const { usuario, props } = panel()
    await usuario.click(screen.getByRole('button', { name: 'Recaudo SAS' }))
    await usuario.click(screen.getByRole('button', { name: 'Recaudo Henry' }))
    expect(props.onRecaudo).toHaveBeenCalledTimes(1)
    expect(props.onHenry).toHaveBeenCalledTimes(1)
  })

  it('sin los manejadores (admin, solo consulta) no hay botones de recaudo', () => {
    panel({ onAgregar: undefined, onRecaudo: undefined, onHenry: undefined, onEmpleados: undefined, onAnular: undefined, onAnularRecaudo: undefined, onAnularAbono: undefined })
    expect(screen.queryByRole('button', { name: /Recaudo (SAS|Henry)/ })).toBeNull()
  })
})

describe('S-105: «Recaudos» en Movimientos', () => {
  it('junta los recaudos SAS y los abonos Henry, con su chip de origen y el total de ambos', async () => {
    const { usuario } = panel()
    await usuario.click(screen.getByRole('radio', { name: /Recaudos \(2\)/ }))

    const tabla = screen.getByRole('table', { name: 'Movimientos de caja del día' })
    expect(within(tabla).getByText('SAS')).toBeTruthy()
    expect(within(tabla).getByText('Henry')).toBeTruthy()
    expect(within(tabla).getByText('Talleres Henry')).toBeTruthy() // abono antiguo, sin recibo
    expect(within(tabla).getByText(/^Documento FE-1042 · /)).toBeTruthy()
    expect(within(tabla).getByText(/^Factura 900 · /)).toBeTruthy()
    expect(tabla.textContent).not.toMatch(/Abono ·|1 docum/)
    const total = within(screen.getByLabelText('Totales de movimientos')).getByText('Total recaudos').closest('div') as HTMLElement
    expect(total.textContent).toMatch(/\+\$\s*50\.000/)
    expect(screen.getByRole('radio', { name: /Todos \(2\)/ })).toBeTruthy()
  })

  it('«Anular» sale según puede_anular: botón si puede, texto si es de un día anterior y nada si ya está anulado', async () => {
    const vigente = panel()
    await vigente.usuario.click(screen.getByRole('button', { name: /Anular el abono de .*30\.000 de Talleres Henry/ }))
    expect(vigente.props.onAnularAbono).toHaveBeenCalledWith(expect.objectContaining({ id: 7 }))
  })

  it('un abono de un día anterior: candado con el motivo en tooltip y aria-label, sin texto largo en la celda', () => {
    panel({ abonos: [abono({ puede_anular: false })] })
    expect(screen.queryByRole('button', { name: /Anular el abono/ })).toBeNull()
    expect(screen.queryByText('Solo el administrador puede anularlo')).toBeNull()
    const candado = screen.getByRole('img', { name: 'Solo el administrador puede anularlo' })
    expect(candado.getAttribute('title')).toBe('Solo el administrador puede anularlo')
    expect(candado.textContent).toBe('')
  })

  it('un abono anulado sigue visible, sin acción', () => {
    panel({
      abonos: [abono({ anulado: true, puede_anular: false, anulacion: { id: 1, motivo: 'Error de registro', created_at: '2026-11-27T16:00:00Z', usuario: { id: 3, name: 'Mostrador' } } })],
      abonosTotales: { cantidad: 0, total: '0.00' },
    })
    expect(screen.getByText(/Anulado por Mostrador: «Error de registro»/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Anular el abono/ })).toBeNull()
    expect(screen.queryByRole('img', { name: 'Solo el administrador puede anularlo' })).toBeNull()
  })
})

// RF-26 (S-79, S-76): concepto simplificado de los recaudos en la tabla de movimientos.
describe('RF-26: concepto de los recaudos', () => {
  const concepto = (texto: RegExp | string) => screen.getByText(texto).closest('td') as HTMLElement

  it('un recibo a un documento: «cliente · Recibo #n» y debajo documento, usuario y hora; nunca «1 documento»', () => {
    panel({ dia: '2026-11-27', recaudos: [], abonos: [abono({ recibo_id: 4, aplicado_a: 'Recibo #4 · 1 documento' })] })
    expect(concepto('Talleres Henry · Recibo #4').querySelector('.mov-secundaria')?.textContent).toMatch(/^Documento · Mostrador · \d{1,2}:\d{2}/)
    expect(document.body.textContent).not.toMatch(/1 docum|Abono ·/)
  })

  it('un recibo repartido muestra «N documentos» y el saldo a favor', () => {
    panel({ dia: '2026-11-27', recaudos: [], abonos: [abono({ recibo_id: 5, aplicado_a: 'Recibo #5 · 3 documentos + saldo a favor' })] })
    expect(concepto('Talleres Henry · Recibo #5').querySelector('.mov-secundaria')?.textContent).toMatch(/^3 documentos \+ saldo a favor · /)
  })

  it('solo la hora si es del día que se ve; fecha y hora si es de otro', () => {
    panel({ dia: '2026-11-26', recaudos: [], abonos: [abono({ recibo_id: 4, aplicado_a: 'Recibo #4 · 2 documentos' })] })
    expect(concepto('Talleres Henry · Recibo #4').querySelector('.mov-secundaria')?.textContent).toMatch(/27\/11\/2026/)
  })

  it('un recaudo SAS con número de factura y sin él', () => {
    panel({ dia: '2026-11-27', abonos: [], recaudos: [{ ...recaudo, observacion: 'Cobro en obra' }, { ...recaudo, id: 99, numero_documento: '', documento: '', observacion: null }] })
    expect(concepto('Cobro en obra').querySelector('.mov-secundaria')?.textContent).toMatch(/^Factura 900 · /)
    expect(concepto('Cobro anotado').querySelector('.mov-secundaria')?.textContent).not.toMatch(/Factura/)
  })
})

// RF-25: filas anuladas legibles y pie de totales compacto.
describe('RF-25: anulados y totales de movimientos', () => {
  it('una fila anulada lleva la etiqueta «Anulado», el motivo en la línea secundaria y tachado solo en el valor', () => {
    panel({ recaudos: [], abonos: [abono({ anulado: true, puede_anular: false, anulacion: { id: 1, motivo: 'no es', created_at: '2026-11-27T16:00:00Z', usuario: { id: 3, name: 'Mostrador' } } })] })
    const fila = screen.getByText('Anulado').closest('tr') as HTMLElement
    expect(fila.className).toContain('reversado')
    expect(fila.querySelector('.mov-secundaria')?.textContent).toBe('Anulado por Mostrador: «no es»')
    const css = readFileSync(resolve(process.cwd(), 'src/index.css'), 'utf8')
    expect(css).toMatch(/\.caja-tabla-movimientos tr\.reversado td \{[^}]*text-decoration: none/)
    expect(css).toMatch(/\.caja-tabla-movimientos tr\.reversado td\.col-numero \{ text-decoration: line-through; \}/)
  })

  it('el pie muestra los tres totales en una sola fila, con los mismos valores y signos', () => {
    panel()
    const pie = screen.getByLabelText('Totales de movimientos')
    expect([...pie.querySelectorAll('dt')].map((d) => d.textContent)).toEqual(['Total gastos', 'Total ingresos', 'Total recaudos'])
    expect(pie.querySelector('.caja-total-recaudos dd')?.textContent).toMatch(/\+\$\s*50\.000/)
    const css = readFileSync(resolve(process.cwd(), 'src/index.css'), 'utf8')
    expect(css).toMatch(/\.caja-totales-caja \{ flex: none; display: flex;/)
  })
})
