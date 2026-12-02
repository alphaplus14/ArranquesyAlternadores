import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// S-140 (RF-15; ajusta S-79, S-104, S-105): recibo de abono repartido en facturas y saldo a favor.
const get = vi.hoisted(() => vi.fn())
const post = vi.hoisted(() => vi.fn())
const rol = vi.hoisted(() => ({ actual: 'mostrador' }))
vi.mock('../../api/cliente', async (original) => {
  const real = await original<typeof import('../../api/cliente')>()
  return { ...real, api: { ...real.api, get, post } }
})
vi.mock('../../auth/AuthProvider', () => ({ useAuth: () => ({ usuario: { id: 1, rol: rol.actual } }) }))

import DialogoRegistrarAbono from '../../componentes/cartera/DialogoRegistrarAbono'
import DialogoAplicarSaldoFavor from '../../componentes/cartera/DialogoAplicarSaldoFavor'
import CarteraCliente from './CarteraCliente'
import Cartera from './Cartera'

const conConsultas = (hijo: React.ReactNode) => (
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}>{hijo}</QueryClientProvider>
)

const venta = (id: number, factura: string, pendiente: string, cierre: string) => ({
  id, factura_contapyme: factura, tipo_documento: 'factura', documento: `Factura N.º ${factura}`, cerrada_at: cierre, vence_el: '2026-12-30',
  total: pendiente, aplicado: '0.00', aplicado_dirigido: '0.00', aplicado_general: '0.00', pendiente, estado: 'al_dia', estado_texto: 'al día', dias_vencida: 0, rango: null,
})
const VENTAS = [
  venta(1, 'F-1', '300000.00', '2026-11-10T15:00:00Z'),
  venta(2, 'F-2', '400000.00', '2026-11-11T15:00:00Z'),
  venta(3, 'F-3', '500000.00', '2026-11-12T15:00:00Z'),
]
const resumen = (extra = {}) => ({
  cliente: { id: 7, nombre: 'Taller Norte', documento: '900', telefono: null, plazo_dias: 30, activo: true },
  ventas: '1200000.00', abonado: '0.00', saldo: '1200000.00', saldo_a_favor: false, a_favor_disponible: '0.00', vencido: '0.00',
  proximo_vencimiento: '2026-12-30', vencida_desde: null, antiguedad: { al_dia: '1200000.00', d1_30: '0', d31_60: '0', d61_90: '0', mas_90: '0' }, ...extra,
})

beforeEach(() => {
  get.mockReset()
  post.mockReset()
  rol.actual = 'mostrador'
  get.mockImplementation(async (url: string, opciones?: { params?: { modo?: string; valor?: number } }) => {
    if (url === '/cuentas-pago') return { data: { data: [{ id: 1, nombre: 'Efectivo', tipo: 'efectivo', activa: true }, { id: 2, nombre: 'Bancolombia', tipo: 'banco', activa: true }] } }
    if (url === '/clientes/7/recibos/propuesta') {
      const { modo, valor } = opciones!.params!
      // 800.000 sobre 300 + 400 + 500: antiguas = 300+400+100; nuevas = 500+300.
      const filas = modo === 'antiguas'
        ? [{ venta_id: 1, valor: '300000.00', pendiente: '300000.00' }, { venta_id: 2, valor: '400000.00', pendiente: '400000.00' }, { venta_id: 3, valor: '100000.00', pendiente: '500000.00' }]
        : [{ venta_id: 3, valor: '500000.00', pendiente: '500000.00' }, { venta_id: 2, valor: '300000.00', pendiente: '400000.00' }]
      return { data: { modo, valor: String(valor), aplicado: String(valor), saldo_a_favor: '0.00', aplicaciones: filas } }
    }
    if (url === '/clientes/7/cartera') return { data: { resumen: resumen(), ventas: VENTAS, ventas_total: 3, abonos: [] } }
    throw new Error(`GET inesperado ${url}`)
  })
})

function abrir(extra: Partial<Parameters<typeof DialogoRegistrarAbono>[0]> = {}) {
  const onGuardado = vi.fn()
  render(conConsultas(<DialogoRegistrarAbono cliente={{ id: 7, nombre: 'Taller Norte' }} saldo="1200000" onGuardado={onGuardado} onCerrar={vi.fn()} {...extra} />))
  return { usuario: userEvent.setup(), onGuardado }
}
const registrar = () => screen.getByRole('button', { name: 'Registrar abono' }) as HTMLButtonElement
const resumenRecibo = () => screen.getByLabelText('Resumen del abono')
const marcada = (nombre: string) => (screen.getByLabelText(`Aplicar a ${nombre}`) as HTMLInputElement).checked
const valorDe = (nombre: string) => (screen.getByLabelText(`Valor a aplicar a ${nombre}`) as HTMLInputElement).value

describe('S-140: diálogo «Registrar abono»', () => {
  it('«Aplicar a las más antiguas» reparte $800.000 y el botón se habilita cuando cuadra', async () => {
    const { usuario } = abrir()
    await screen.findByLabelText('Aplicar a Factura F-1')
    expect(registrar().disabled).toBe(true)

    await usuario.type(screen.getByLabelText(/Valor recibido/), '800000')
    await usuario.click(screen.getByRole('button', { name: 'Aplicar a las más antiguas' }))

    await vi.waitFor(() => expect(marcada('Factura F-3')).toBe(true))
    expect(get).toHaveBeenCalledWith('/clientes/7/recibos/propuesta', { params: { modo: 'antiguas', valor: 800000 } })
    expect([valorDe('Factura F-1'), valorDe('Factura F-2'), valorDe('Factura F-3')]).toEqual(['300.000', '400.000', '100.000'])
    expect(registrar().disabled).toBe(false)
    expect(within(resumenRecibo()).queryByText('Saldo a favor')).toBeNull()
  })

  it('«Aplicar a las más nuevas» empieza por la factura más nueva y deja las viejas sin marcar', async () => {
    const { usuario } = abrir()
    await screen.findByLabelText('Aplicar a Factura F-1')

    await usuario.type(screen.getByLabelText(/Valor recibido/), '800000')
    await usuario.click(screen.getByRole('button', { name: 'Aplicar a las más nuevas' }))

    await vi.waitFor(() => expect(marcada('Factura F-3')).toBe(true))
    expect(marcada('Factura F-1')).toBe(false)
    expect([valorDe('Factura F-3'), valorDe('Factura F-2')]).toEqual(['500.000', '300.000'])
  })

  it('ajuste a mano: marcar una factura propone lo que falta y se puede editar; lo que sobra es saldo a favor', async () => {
    const { usuario } = abrir()
    await screen.findByLabelText('Aplicar a Factura F-1')
    await usuario.type(screen.getByLabelText(/Valor recibido/), '350000')

    await usuario.click(screen.getByLabelText('Aplicar a Factura F-1'))
    expect(valorDe('Factura F-1')).toBe('300.000') // hasta su pendiente
    expect(within(resumenRecibo()).getByText('Saldo a favor').nextSibling?.textContent).toMatch(/50\.000/)
    expect(registrar().disabled).toBe(false) // no se obliga a repartir todo

    const campo = screen.getByLabelText('Valor a aplicar a Factura F-1')
    await usuario.clear(campo)
    await usuario.type(campo, '100000')
    expect(within(resumenRecibo()).getByText('Saldo a favor').nextSibling?.textContent).toMatch(/250\.000/)
  })

  it('aplicar más de lo recibido muestra «Por aplicar» como error y bloquea el botón', async () => {
    const { usuario } = abrir()
    await screen.findByLabelText('Aplicar a Factura F-1')
    await usuario.type(screen.getByLabelText(/Valor recibido/), '100000')
    await usuario.click(screen.getByLabelText('Aplicar a Factura F-1'))
    const campo = screen.getByLabelText('Valor a aplicar a Factura F-1')
    await usuario.clear(campo)
    await usuario.type(campo, '150000')

    expect(within(resumenRecibo()).getByRole('alert').textContent).toMatch(/Por aplicar.*50\.000 de más/)
    expect(registrar().disabled).toBe(true)
  })

  it('aplicar más que lo pendiente de una factura bloquea el botón y avisa en la fila', async () => {
    const { usuario } = abrir()
    await screen.findByLabelText('Aplicar a Factura F-1')
    await usuario.type(screen.getByLabelText(/Valor recibido/), '900000')
    await usuario.click(screen.getByLabelText('Aplicar a Factura F-1'))
    const campo = screen.getByLabelText('Valor a aplicar a Factura F-1')
    await usuario.clear(campo)
    await usuario.type(campo, '300001')

    expect(screen.getByText(/Máx\./)).toBeTruthy()
    expect(registrar().disabled).toBe(true)
  })

  it('registra UN recibo con el valor recibido y las aplicaciones elegidas; el excedente no se envía', async () => {
    post.mockResolvedValue({ data: { recibo: { id: 5, cliente_id: 7, valor: '350000.00', aplicaciones: [] }, resumen: resumen() } })
    const { usuario, onGuardado } = abrir()
    await screen.findByLabelText('Aplicar a Factura F-1')
    await usuario.type(screen.getByLabelText(/Valor recibido/), '350000')
    await usuario.click(screen.getByLabelText('Aplicar a Factura F-1'))
    await usuario.type(screen.getByLabelText('Referencia (opcional)'), 'TR-9')
    await usuario.click(registrar())

    await vi.waitFor(() => expect(onGuardado).toHaveBeenCalledTimes(1))
    expect(post).toHaveBeenCalledTimes(1)
    expect(post).toHaveBeenCalledWith('/clientes/7/recibos', {
      valor: 350000, cuenta_pago_id: 1, referencia: 'TR-9', nota: null, aplicaciones: [{ venta_id: 1, valor: 300000 }],
    })
  })

  it('un recibo todo a saldo a favor (sin facturas marcadas) se puede registrar', async () => {
    post.mockResolvedValue({ data: { recibo: { id: 6, cliente_id: 7, valor: '40000.00', aplicaciones: [] }, resumen: resumen() } })
    const { usuario } = abrir()
    await screen.findByLabelText('Aplicar a Factura F-1')
    await usuario.type(screen.getByLabelText(/Valor recibido/), '40000')

    expect(registrar().disabled).toBe(false)
    await usuario.click(registrar())
    await vi.waitFor(() => expect(post).toHaveBeenCalledWith('/clientes/7/recibos', expect.objectContaining({ valor: 40000, aplicaciones: [] })))
  })
})

describe('S-140: «Aplicar saldo a favor»', () => {
  it('reparte el saldo a favor en facturas, sin cuenta de pago, y no deja aplicar más que lo disponible', async () => {
    post.mockResolvedValue({ data: { resumen: resumen({ a_favor_disponible: '30000.00' }) } })
    const onGuardado = vi.fn()
    render(conConsultas(<DialogoAplicarSaldoFavor cliente={{ id: 7, nombre: 'Taller Norte' }} disponible="100000.00" onGuardado={onGuardado} onCerrar={vi.fn()} />))
    const usuario = userEvent.setup()
    await screen.findByLabelText('Aplicar a Factura F-2')
    const boton = () => screen.getByRole('button', { name: 'Aplicar saldo a favor' }) as HTMLButtonElement
    expect(screen.queryByText('Cuenta')).toBeNull() // no mueve la caja
    expect(boton().disabled).toBe(true)

    await usuario.click(screen.getByLabelText('Aplicar a Factura F-2'))
    expect(screen.getByLabelText('Valor a aplicar a Factura F-2')).toHaveProperty('value', '100.000') // tope = disponible
    const campo = screen.getByLabelText('Valor a aplicar a Factura F-2')
    await usuario.clear(campo)
    await usuario.type(campo, '120000')
    expect(boton().disabled).toBe(true)
    await usuario.clear(campo)
    await usuario.type(campo, '70000')
    expect(boton().disabled).toBe(false)

    await usuario.click(boton())
    await vi.waitFor(() => expect(onGuardado).toHaveBeenCalledTimes(1))
    expect(post).toHaveBeenCalledWith('/clientes/7/saldo-a-favor/aplicaciones', { aplicaciones: [{ venta_id: 2, valor: 70000 }] })
  })
})

describe('S-140: saldo a favor visible', () => {
  it('Cartera (lista) muestra el chip «A favor $ X» del saldo por aplicar', async () => {
    get.mockImplementation(async () => ({ data: { data: [resumen({ a_favor_disponible: '50000.00' })], current_page: 1, last_page: 1, total: 1, per_page: 25, totales: null, corte: '2026-12-02' } }))
    render(conConsultas(<MemoryRouter><Cartera /></MemoryRouter>))

    expect((await screen.findByText(/A favor\s+\$\s*50\.000/)).className).toContain('saldo-favor')
  })

  function ficha(resumenCliente: ReturnType<typeof resumen>, movimientos: unknown[] = []) {
    get.mockImplementation(async (url: string) => {
      if (url === '/clientes/7/cartera') return { data: { resumen: resumenCliente, ventas: VENTAS, ventas_total: 3, abonos: [] } }
      if (url === '/clientes/7/estado-cuenta') return { data: { cliente: { id: 7, nombre: 'Taller Norte', documento: '900' }, desde: null, hasta: null, saldo_inicial: '0.00', movimientos, saldo_final: '0.00', caja_hoy_cerrada: false } }
      if (url === '/cuentas-pago') return { data: { data: [] } }
      throw new Error(`GET inesperado ${url}`)
    })
    render(conConsultas(<MemoryRouter initialEntries={['/cartera/7']}><Routes><Route path="/cartera/:clienteId" element={<CarteraCliente />} /></Routes></MemoryRouter>))
    return userEvent.setup()
  }

  it('la ficha del cliente muestra «A favor» y la acción «Aplicar saldo a favor» solo si hay saldo por aplicar', async () => {
    ficha(resumen({ a_favor_disponible: '80000.00' }))
    expect(await screen.findByText(/A favor\s+\$\s*80\.000/)).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Aplicar saldo a favor' })).toBeTruthy()
  })

  it('sin saldo a favor no hay chip ni acción', async () => {
    ficha(resumen())
    await screen.findByText('Taller Norte')
    expect(screen.queryByRole('button', { name: 'Aplicar saldo a favor' })).toBeNull()
    expect(screen.queryByText(/^A favor/)).toBeNull()
  })

  it('el historial muestra un recibo como UNA fila con sus aplicaciones desplegables y su «Anular»', async () => {
    const usuario = ficha(resumen(), [{
      tipo: 'abono', dia: '2026-12-02', momento: '2026-12-02T10:00:00-05:00', descripcion: 'Recibo #5 · efectivo', abono_id: 11, medio: 'efectivo', referencia: null, nota: null,
      venta_id: null, aplicado_a: 'Recibo #5', recibo_id: 5, con_saldo_a_favor: true, usuario: 'Mostrador', anulado: false, anulacion: null, puede_anular: true,
      aplicaciones: [{ venta_id: 1, documento: 'Venta #1 · F-1', valor: '300000.00', saldo_a_favor: false }, { venta_id: null, documento: 'Saldo a favor', valor: '50000.00', saldo_a_favor: true }],
      cargo: '0', abono: '350000.00', saldo: '850000.00',
    }])
    await usuario.click(await screen.findByRole('tab', { name: 'Estado de cuenta' }).catch(() => screen.getByText('Estado de cuenta')))

    const fila = (await screen.findByText(/Recibo #5/)).closest('tr') as HTMLElement
    expect(within(fila).getByText(/Aplicado a 1 documento\(s\) y saldo a favor/)).toBeTruthy()
    expect(within(fila).getByText(/Saldo a favor: \$\s*50\.000/)).toBeTruthy()
    expect(within(fila).getByRole('button', { name: /Anular/ })).toBeTruthy()
    expect(screen.getAllByText(/Recibo #5/)).toHaveLength(1)
  })
})

// S-141 (presentación sobre S-140): la cajera ELIGE las facturas; resumen y motivo en el pie.
describe('S-141: selección libre de facturas', () => {
  const resumenTexto = () => screen.getByLabelText('Resumen del abono').textContent ?? ''

  it('abre sin ninguna factura marcada y con todos los «Aplicar» vacíos y deshabilitados', async () => {
    abrir()
    await screen.findByLabelText('Aplicar a Factura F-1')
    for (const n of ['F-1', 'F-2', 'F-3']) {
      expect(marcada(`Factura ${n}`)).toBe(false)
      expect(valorDe(`Factura ${n}`)).toBe('')
      expect((screen.getByLabelText(`Valor a aplicar a Factura ${n}`) as HTMLInputElement).disabled).toBe(true)
    }
    // El foco abre en «Valor recibido».
    expect(document.activeElement).toBe(screen.getByLabelText(/Valor recibido/))
  })

  it('marcar llena min(pendiente, lo que falta) y desmarcar lo devuelve a «por aplicar»', async () => {
    const { usuario } = abrir()
    await screen.findByLabelText('Aplicar a Factura F-1')
    await usuario.type(screen.getByLabelText(/Valor recibido/), '500000')

    await usuario.click(screen.getByLabelText('Aplicar a Factura F-2'))
    expect(valorDe('Factura F-2')).toBe('400.000')
    await usuario.click(screen.getByLabelText('Aplicar a Factura F-3'))
    expect(valorDe('Factura F-3')).toBe('100.000') // solo lo que faltaba
    expect(resumenTexto()).toMatch(/Aplicado a facturas\s*\$\s*500\.000/)

    await usuario.click(screen.getByLabelText('Aplicar a Factura F-2'))
    expect(valorDe('Factura F-2')).toBe('')
    expect(resumenTexto()).toMatch(/Aplicado a facturas\s*\$\s*100\.000/)
    expect(resumenTexto()).toMatch(/Saldo a favor\s*\$\s*400\.000/)
  })

  it('«Seleccionar todas» reparte en el orden visible hasta agotar lo recibido; otra vez las desmarca', async () => {
    const { usuario } = abrir()
    await screen.findByLabelText('Aplicar a Factura F-1')
    await usuario.type(screen.getByLabelText(/Valor recibido/), '500000')

    await usuario.click(screen.getByLabelText('Seleccionar todas las facturas visibles'))
    expect([valorDe('Factura F-1'), valorDe('Factura F-2')]).toEqual(['300.000', '200.000'])
    expect(marcada('Factura F-3')).toBe(false) // ya no quedaba valor
    expect(resumenTexto()).not.toMatch(/Saldo a favor/)

    await usuario.click(screen.getByLabelText('Seleccionar todas las facturas visibles'))
    expect(marcada('Factura F-1')).toBe(false)
  })

  it('el control «Orden» invierte la lista y «Seleccionar todas» sigue ese orden', async () => {
    const { usuario } = abrir()
    await screen.findByLabelText('Aplicar a Factura F-1')
    await usuario.type(screen.getByLabelText(/Valor recibido/), '600000')
    await usuario.selectOptions(screen.getByLabelText('Orden de las facturas'), 'nuevas')

    const nombres = screen.getAllByLabelText(/^Aplicar a Factura/).map((c) => c.getAttribute('aria-label'))
    expect(nombres).toEqual(['Aplicar a Factura F-3', 'Aplicar a Factura F-2', 'Aplicar a Factura F-1'])
    await usuario.click(screen.getByLabelText('Seleccionar todas las facturas visibles'))
    expect([valorDe('Factura F-3'), valorDe('Factura F-2')]).toEqual(['500.000', '100.000'])
  })

  it('marcar salteadas (la más vieja y la más nueva) y editar a mano; el resumen y el envío siguen el contrato', async () => {
    post.mockResolvedValue({ data: { recibo: { id: 9, cliente_id: 7, valor: '700000.00', aplicaciones: [] }, resumen: resumen() } })
    const { usuario, onGuardado } = abrir()
    await screen.findByLabelText('Aplicar a Factura F-1')
    await usuario.type(screen.getByLabelText(/Valor recibido/), '700000')
    await usuario.click(screen.getByLabelText('Aplicar a Factura F-3'))
    await usuario.click(screen.getByLabelText('Aplicar a Factura F-1'))
    expect([valorDe('Factura F-3'), valorDe('Factura F-1')]).toEqual(['500.000', '200.000'])

    const campo = screen.getByLabelText('Valor a aplicar a Factura F-1')
    await usuario.clear(campo)
    await usuario.type(campo, '150000')
    expect(resumenTexto()).toMatch(/Saldo a favor\s*\$\s*50\.000/)
    expect(screen.getByText('El resto queda como saldo a favor del cliente.')).toBeTruthy()

    await usuario.click(registrar())
    await vi.waitFor(() => expect(onGuardado).toHaveBeenCalledTimes(1))
    expect(post).toHaveBeenCalledWith('/clientes/7/recibos', expect.objectContaining({
      valor: 700000, aplicaciones: [{ venta_id: 1, valor: 150000 }, { venta_id: 3, valor: 500000 }],
    }))
  })

  it('el botón dice por qué no se puede registrar y la cuenta se muestra sin repetir el tipo', async () => {
    const { usuario } = abrir()
    await screen.findByLabelText('Aplicar a Factura F-1')
    expect(screen.getByText('Escriba el valor recibido.')).toBeTruthy()
    expect(registrar().disabled).toBe(true)
    const opciones = Array.from((screen.getByLabelText(/Cuenta de pago/) as HTMLSelectElement).options).map((o) => o.textContent)
    expect(opciones).toEqual(['Efectivo', 'Bancolombia'])

    await usuario.type(screen.getByLabelText(/Valor recibido/), '100000')
    expect(screen.queryByText('Escriba el valor recibido.')).toBeNull()
    expect(registrar().disabled).toBe(false)
    expect(screen.queryByText(/obligatorios/)).toBeNull()
  })

  it('con muchas facturas aparecen el buscador y «Solo vencidas»', async () => {
    const muchas = Array.from({ length: 8 }, (_, i) => ({ ...venta(100 + i, `M-${i}`, '10000.00', `2026-10-0${i + 1}T15:00:00Z`), estado: i === 0 ? 'vencida' : 'al_dia' }))
    get.mockImplementation(async (url: string) => {
      if (url === '/cuentas-pago') return { data: { data: [{ id: 1, nombre: 'Efectivo', tipo: 'efectivo', activa: true }] } }
      return { data: { resumen: resumen(), ventas: muchas, ventas_total: 8, abonos: [] } }
    })
    const { usuario } = abrir()
    await screen.findByLabelText('Aplicar a Factura M-0')
    await usuario.type(screen.getByLabelText('Buscar la factura por número de venta o de factura'), 'M-3')
    expect(screen.getAllByLabelText(/^Aplicar a Factura/)).toHaveLength(1)
    await usuario.clear(screen.getByLabelText('Buscar la factura por número de venta o de factura'))
    await usuario.click(screen.getByLabelText('Solo vencidas'))
    expect(screen.getAllByLabelText(/^Aplicar a Factura/)).toHaveLength(1)
  })
})
