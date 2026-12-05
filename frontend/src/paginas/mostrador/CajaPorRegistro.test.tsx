import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// RF-25 / RF-26 / S-157 (provisional): la Caja del día con el cuadre por registro (ingreso rápido, resultado del día, cierre por el admin).
const get = vi.hoisted(() => vi.fn())
const post = vi.hoisted(() => vi.fn())
const rol = vi.hoisted(() => ({ actual: 'mostrador' as 'mostrador' | 'admin' }))
vi.mock('../../api/cliente', async (original) => {
  const real = await original<typeof import('../../api/cliente')>()
  return { ...real, api: { ...real.api, get, post } }
})
vi.mock('../../auth/AuthProvider', () => ({
  useAuth: () => ({ usuario: { id: 1, name: 'U', rol: rol.actual }, tieneRol: () => true }),
}))
vi.mock('../../componentes/Avisos', () => ({ useAviso: () => ({ mostrar: vi.fn(), limpiar: vi.fn() }) }))

import { VistaDia } from './CierreDia'
import { CentroAlertasProvider } from '../../componentes/CentroAlertas'

const hoy = new Date(Date.now() - 5 * 3600 * 1000).toISOString().slice(0, 10)

const base = {
  cuadre_por_registro: false,
  cuentas: [],
  ventas_contado: '0', ventas_credito: '0', devoluciones: '0', recaudo_cartera: '0', pagos_proveedores: '0', otros_ingresos: '0', ingresos_externos: '0',
  egresos: { vario: '0', fijo: '0', financiero: '0', total: '0' },
  efectivo: { ventas: '0', recaudo: '0', otros_ingresos: '0', ingresos_externos: '0', devoluciones: '0', pagos_proveedores: '0', egresos: '0', neto: '370000' },
  total_ingreso_dia: '60000', efectivo_neto_dia: '370000',
  apertura: { valor: '135000.00', origen: 'base' },
  efectivo_esperado: '505000.00', efectivo_en_cajon_esperado: '505000.00',
  meta_venta_diaria: '10900000', faltante_meta: '10840000',
}
const registro = {
  ...base,
  cuadre_por_registro: true,
  ingresos_mostrador: '200000',
  resultado_dia: {
    efectivo_contado: null, base: '135000.00', efectivo_menos_base: null,
    recibido_otras_cuentas: { ingresos_mostrador: '200000.00', otros_ingresos: '60000.00', total: '260000.00' },
    gastos: '30000.00', resultado: null,
  },
  comparativo_ventas: { ventas_sistema: '900000.00', ingresos_mostrador: '600000.00', diferencia: '300000.00' },
  ventas_abiertas_con_items: 2,
}
const cuentas = [{ id: 1, nombre: 'Efectivo', tipo: 'efectivo', activa: true }]

function servir(resumen: unknown, extra: Record<string, unknown> = {}) {
  get.mockImplementation((url: string) => Promise.resolve({
    data: url.startsWith('/caja/dias/')
      ? { fecha: hoy, hoy, resumen, movimientos: [], recaudos: [], movimientos_empleado: [], abonos: [], cierre: null, cierres_reabiertos: [], ventas_abiertas: [], ...extra }
      : url === '/cuentas-pago' ? { data: cuentas } : url === '/caja/categorias' ? { data: [] } : [],
  }))
}
function pintar(soloConsulta = false) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(<QueryClientProvider client={qc}><MemoryRouter><VistaDia soloConsulta={soloConsulta} titulo="Caja del día" pantalla /></MemoryRouter></QueryClientProvider>)
  return userEvent.setup()
}
async function abrirCuadre(u: ReturnType<typeof userEvent.setup>) {
  await u.click(await screen.findByRole('button', { name: /Efectivo esperado y cierre/ }))
}

beforeEach(() => { get.mockReset(); post.mockReset(); rol.actual = 'mostrador' })

describe('S-157: Caja del día del mostrador con el cuadre por registro', () => {
  it('muestra la barra de Ingreso rápido, el Resultado del día con sus componentes y el comparativo informativo', async () => {
    servir(registro, { ventas_abiertas: [{ id: 9, forma_pago: 'contado', items_count: 3, usuario: 'Caja' }, { id: 10, forma_pago: 'contado', items_count: 1, usuario: 'Caja' }] })
    const u = pintar()
    expect(await screen.findByRole('region', { name: 'Ingreso rápido' }, { timeout: 5000 })).toBeTruthy()
    await abrirCuadre(u)

    const resultado = screen.getByRole('region', { name: 'Resultado del día' })
    expect(within(resultado).getByText(/Base de caja/)).toBeTruthy()
    expect(within(resultado).getByText(/Ingresos de mostrador por otras cuentas/)).toBeTruthy()
    expect(within(resultado).getByText(/Otros ingresos por otras cuentas/)).toBeTruthy()
    expect(within(resultado).getByText(/Gastos registrados del día/)).toBeTruthy()
    expect(within(resultado).getByText(/se cuenta al cerrar/)).toBeTruthy() // sin cierre todavía
    const comparativo = within(resultado).getByRole('group', { name: 'Comparativo informativo' })
    expect(comparativo.textContent).toMatch(/Ventas del día en el sistema/)
    expect(comparativo.textContent).toMatch(/Ingresos de mostrador registrados/)
    expect(comparativo.textContent).toMatch(/puede diferir por crédito, SAS\/Henry o ítems aún sin descargar/i)
    // Aviso de ventas abiertas, sin bloquear el cierre.
    expect(within(resultado).getByRole('status').textContent).toMatch(/2 ventas abiertas con ítems/)
    expect((screen.getByRole('button', { name: 'Cerrar día' }) as HTMLButtonElement).disabled).toBe(true) // sin contado todavía, no por las ventas
    await u.type(screen.getByLabelText(/Efectivo contado/), '505000')
    expect((screen.getByRole('button', { name: 'Cerrar día' }) as HTMLButtonElement).disabled).toBe(false)
  })

  it('con el día cerrado el Resultado del día trae el valor calculado por el servidor', async () => {
    servir({ ...registro, resultado_dia: { ...registro.resultado_dia, efectivo_contado: '505000.00', efectivo_menos_base: '370000.00', resultado: '600000.00' }, ventas_abiertas_con_items: 0 }, {
      cierre: { id: 4, fecha: hoy, apertura: '135000.00', efectivo_contado: '505000.00', base: '0.00', efectivo_para_cuadre: '505000.00', efectivo_esperado: '505000.00', diferencia: '0.00', observacion: null, cerrado_at: new Date().toISOString(), usuario: { id: 1, name: 'U' }, reapertura: null },
    })
    const u = pintar()
    await abrirCuadre(u)
    const resultado = await screen.findByRole('region', { name: 'Resultado del día' }, { timeout: 5000 })
    expect(resultado.textContent).toMatch(/600\.000/)
    expect(screen.queryByRole('region', { name: 'Ingreso rápido' })).toBeNull() // día cerrado: nada que registrar
    expect(screen.queryByRole('button', { name: 'Cerrar día' })).toBeNull()
  })

  it('antes de la vigencia no hay Ingreso rápido ni Resultado del día, y las ventas abiertas siguen bloqueando el cierre', async () => {
    servir(base, { ventas_abiertas: [{ id: 9, forma_pago: 'contado', items_count: 3, usuario: 'Caja' }] })
    const u = pintar()
    await screen.findByText(/Apertura/, { selector: '.caja-apertura-texto' }, { timeout: 5000 })
    expect(screen.queryByRole('region', { name: 'Ingreso rápido' })).toBeNull()
    await abrirCuadre(u)
    expect(screen.queryByRole('region', { name: 'Resultado del día' })).toBeNull()
    await u.type(screen.getByLabelText(/Efectivo contado/), '505000')
    expect((screen.getByRole('button', { name: 'Cerrar día' }) as HTMLButtonElement).disabled).toBe(true)
  })
})

describe('S-157: cierre por el admin', () => {
  it('el admin ve el formulario de cierre (y no la barra de ingreso rápido) y cierra con POST /caja/cierres', async () => {
    rol.actual = 'admin'
    post.mockResolvedValue({ data: { id: 8 } })
    servir(registro)
    const u = pintar(true)
    await abrirCuadre(u)
    await screen.findByRole('region', { name: 'Resultado del día' }, { timeout: 5000 })
    expect(screen.queryByRole('region', { name: 'Ingreso rápido' })).toBeNull() // registrar ingresos es del mostrador
    await u.type(screen.getByLabelText(/Efectivo contado/), '505000')
    await u.click(screen.getByRole('button', { name: 'Cerrar día' }))
    const dialogo = await screen.findByRole('alertdialog')
    await u.click(within(dialogo).getByRole('button', { name: 'Cerrar día' }))
    await waitFor(() => expect(post).toHaveBeenCalledWith('/caja/cierres', expect.objectContaining({ efectivo_contado: 505000 })))
  })

  it('un usuario que no es admin en modo consulta no ve el formulario de cierre', async () => {
    rol.actual = 'mostrador'
    servir(registro)
    const u = pintar(true)
    await abrirCuadre(u)
    await screen.findByRole('region', { name: 'Resultado del día' }, { timeout: 5000 })
    expect(screen.queryByRole('button', { name: 'Cerrar día' })).toBeNull()
  })
})

describe('S-158: las ventas abiertas del cierre llegan al centro de alertas', () => {
  beforeEach(() => { sessionStorage.clear() })
  const dosVentas = [{ id: 9, forma_pago: 'contado', items_count: 3, usuario: 'Caja' }, { id: 12, forma_pago: 'contado', items_count: 1, usuario: null }]
  // Avisos está simulado en este archivo: el centro lo monta su propio proveedor (el mismo que monta AvisosProvider).
  function pintarConCentro() {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    render(<QueryClientProvider client={qc}><MemoryRouter><CentroAlertasProvider><VistaDia soloConsulta={false} titulo="Caja del día" pantalla /></CentroAlertasProvider></MemoryRouter></QueryClientProvider>)
    return userEvent.setup()
  }
  const centro = () => document.querySelector('[data-centro-alertas]') as HTMLElement
  const cerrarDia = () => screen.getByRole('button', { name: 'Cerrar día' }) as HTMLButtonElement

  it('S-158: con el cuadre por registro, el aviso de ventas abiertas del Resultado del día va al centro como atención persistente y abre el panel', async () => {
    servir(registro, { ventas_abiertas: dosVentas })
    const u = pintarConCentro()
    await waitFor(() => expect(document.querySelector('.centro-boton')?.getAttribute('aria-expanded')).toBe('true'))
    await abrirCuadre(u)
    const resultado = await screen.findByRole('region', { name: 'Resultado del día' }, { timeout: 5000 })

    await waitFor(() => expect(centro().querySelector('.alerta.atencion')?.textContent).toMatch(/Hay 2 ventas abiertas con ítems sin cerrar\. No impide cerrar la caja/))
    expect(centro().querySelector('.alerta.atencion')?.classList.contains('temporal')).toBe(false)
    expect(within(resultado).queryByText(/ventas abiertas con ítems/)).toBeNull()
    // No bloquea: tampoco aparece la explicación del cierre bloqueado.
    expect(centro().textContent).not.toMatch(/Ciérrelas o anule sus ítems/)
    await u.type(screen.getByLabelText(/Efectivo contado/), '505000')
    expect(cerrarDia().disabled).toBe(false)
  })

  it('S-158: sin el cuadre por registro, el centro explica por qué «Cerrar día» está deshabilitado (atención persistente, abre el panel)', async () => {
    servir(base, { ventas_abiertas: dosVentas })
    const u = pintarConCentro()
    await screen.findByText(/Apertura/, { selector: '.caja-apertura-texto' }, { timeout: 5000 })
    await waitFor(() => expect(document.querySelector('.centro-boton')?.getAttribute('aria-expanded')).toBe('true'))
    await abrirCuadre(u)

    await waitFor(() => expect(centro().querySelector('.alerta.atencion')?.textContent)
      .toContain('Hay ventas abiertas con ítems: #9 (Caja), #12. Ciérrelas o anule sus ítems antes de cerrar el día.'))
    expect(centro().querySelector('.alerta.atencion')?.classList.contains('temporal')).toBe(false)
    expect(within(centro()).queryByRole('button', { name: 'Cerrar aviso' })).toBeNull()
    await u.type(screen.getByLabelText(/Efectivo contado/), '505000')
    expect(cerrarDia().disabled).toBe(true) // la regla de bloqueo no cambia
  })

  it('S-158: sin el cuadre por registro y sin ventas abiertas no hay explicación de bloqueo', async () => {
    servir(base)
    const u = pintarConCentro()
    await screen.findByText(/Apertura/, { selector: '.caja-apertura-texto' }, { timeout: 5000 })
    await abrirCuadre(u)
    expect(centro().textContent).not.toMatch(/Hay ventas abiertas/)
  })
})
