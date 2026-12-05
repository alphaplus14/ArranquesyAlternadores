import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// RF-24 / RF-25 / RF-26 / S-164 (provisional): «Cuadre y cierre» con la meta sin recaudos (ventas en efectivo restando recaudos).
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
  meta_sin_recaudos: true,
  ingresos_mostrador: '0',
  total_ingreso_dia: '100000.00', faltante_meta: null, efectivo_pendiente: true, recaudos_dia: '80000.00',
  cuadre_dia: {
    meta_sin_recaudos: true, base: '135000.00', papelito: '0.00', ingresos_mostrador_efectivo: '0.00', ingresos_externos: '0.00', gastos: '0.00',
    recaudos_efectivo: '80000.00', abonos_empleados_efectivo: '0.00', prestamos_empleados_efectivo: '0.00', empleados_neto: '0.00',
    saldo_en_caja: '0.00', efectivo_esperado: '135000.00', efectivo_contado: null, arqueo: null,
    ventas_reales: { papelito: '0.00', ingresos_mostrador_efectivo: '0.00', otras_cuentas: { ingresos_mostrador: '0.00', otros_ingresos: '0.00', recaudos: '0.00', total: '0.00' }, credito: '100000.00', total: '100000.00' },
  },
  comparativo_ventas: { ventas_escaneadas: '315000.00', ventas_reales: '100000.00', diferencia: '215000.00' },
  aparte: { recaudos_cartera: { efectivo: '80000.00', otras_cuentas: '0.00', total: '80000.00' }, pagos_proveedores: { efectivo: '0.00', otras_cuentas: '0.00', total: '0.00' } },
  ventas_abiertas_con_items: 0,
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

beforeEach(() => { get.mockReset(); post.mockReset(); rol.actual = 'mostrador' })

const tarjeta = (texto: string) => Array.from(document.querySelectorAll('.caja-medidas .medida')).find((m) => m.textContent?.includes(texto)) as HTMLElement
const calculoDe = (panel: HTMLElement) => (within(panel).getByText('Cómo se calcula').closest('details') as HTMLDetailsElement).textContent ?? ''

describe('RF-25 / S-164: «Cuadre y cierre» con la meta sin recaudos', () => {
  it('caso de la captura: contado 215.000, base 135.000, recaudos 80.000 y crédito 100.000 → ventas en efectivo $ 0 y meta (ventas reales) $ 100.000', async () => {
    servir(registro)
    const u = pintar()
    const panel = (await screen.findByRole('heading', { name: 'Cuadre y cierre' }, { timeout: 5000 })).closest('section') as HTMLElement
    await u.type(within(panel).getByLabelText(/Efectivo contado en caja/), '215000')
    expect(within(panel).getByRole('group', { name: 'Ventas en efectivo del día (calculado)' }).textContent).toMatch(/\$\s0$/)
    expect(tarjeta('Total ingreso del día').querySelector('.medida-numero')?.textContent).toMatch(/100\.000/)
    expect(tarjeta('Faltante para la meta').querySelector('.medida-numero')?.textContent).toMatch(/10\.800\.000/)
  })

  it('los textos «incluye recaudos» ya no existen y el subtítulo del total queda en una línea con solo la meta', async () => {
    servir(registro)
    const u = pintar()
    const panel = (await screen.findByRole('heading', { name: 'Cuadre y cierre' }, { timeout: 5000 })).closest('section') as HTMLElement
    await u.type(within(panel).getByLabelText(/Efectivo contado en caja/), '215000')
    await u.click(within(panel).getByText('Cómo se calcula'))
    expect(document.body.textContent).not.toMatch(/Las ventas en efectivo incluyen los recaudos|Incluye recaudos en efectivo\.|incluye recaudos/)
    expect(within(panel).getByRole('group', { name: 'Ventas en efectivo del día (calculado)' }).querySelector('.cuadre-resultado-nota')).toBeNull()
    expect(tarjeta('Total ingreso del día').textContent).toMatch(/Meta \$\s10\.900\.000$/)
    expect(calculoDe(panel)).not.toMatch(/Recaudos por cuenta|van en «Ventas por bancos/)
  })

  it('«Cómo se calcula» sale en el orden indicado y solo con las líneas de ajuste distintas de 0', async () => {
    servir({
      ...registro,
      cuadre_dia: { ...registro.cuadre_dia, ingresos_externos: '200000.00', gastos: '100000.00', abonos_empleados_efectivo: '30000.00', prestamos_empleados_efectivo: '50000.00' },
    })
    const u = pintar()
    const panel = (await screen.findByRole('heading', { name: 'Cuadre y cierre' }, { timeout: 5000 })).closest('section') as HTMLElement
    // 1.015.000 − 135.000 − 80.000 − 200.000 − 30.000 + 100.000 + 50.000 = 720.000
    await u.type(within(panel).getByLabelText(/Efectivo contado en caja/), '1015000')
    await u.click(within(panel).getByText('Cómo se calcula'))
    const etiquetas = Array.from((within(panel).getByText('Cómo se calcula').closest('details') as HTMLElement).querySelectorAll('dt')).map((d) => d.textContent)
    expect(etiquetas).toEqual([
      'Contado', '− Base fija', '− Recaudos (efectivo)', '− Caja General', '− Abonos de empleados', '+ Gastos en efectivo', '+ Préstamos a empleados',
      '= Ventas en efectivo', '+ Ventas por bancos y otras cuentas', '+ Ventas a crédito', '= Ventas reales (meta)',
    ])
    expect(within(panel).getByRole('group', { name: 'Ventas en efectivo del día (calculado)' }).textContent).toMatch(/720\.000/)
    expect(calculoDe(panel)).toMatch(/= Ventas reales \(meta\)[^]*820\.000/) // 720.000 + crédito 100.000
  })

  it('las líneas en $ 0 no se muestran (Contado, Base fija y los resultados siempre)', async () => {
    servir({ ...registro, cuadre_dia: { ...registro.cuadre_dia, recaudos_efectivo: '0.00' } })
    const u = pintar()
    const panel = (await screen.findByRole('heading', { name: 'Cuadre y cierre' }, { timeout: 5000 })).closest('section') as HTMLElement
    await u.type(within(panel).getByLabelText(/Efectivo contado en caja/), '135000')
    await u.click(within(panel).getByText('Cómo se calcula'))
    const etiquetas = Array.from((within(panel).getByText('Cómo se calcula').closest('details') as HTMLElement).querySelectorAll('dt')).map((d) => d.textContent)
    expect(etiquetas).toEqual(['Contado', '− Base fija', '= Ventas en efectivo', '+ Ventas por bancos y otras cuentas', '+ Ventas a crédito', '= Ventas reales (meta)'])
  })

  it('un efectivo negativo se muestra tal cual (no se corta a 0)', async () => {
    servir(registro)
    const u = pintar()
    const panel = (await screen.findByRole('heading', { name: 'Cuadre y cierre' }, { timeout: 5000 })).closest('section') as HTMLElement
    await u.type(within(panel).getByLabelText(/Efectivo contado en caja/), '135000') // 135.000 − 135.000 − 80.000 = −80.000
    expect(within(panel).getByRole('group', { name: 'Ventas en efectivo del día (calculado)' }).textContent).toMatch(/-\s?\$?\s?80\.000|\$\s?-80\.000|−\s?\$?\s?80\.000/)
  })

  it('sin contado: «Falta el efectivo contado» y el faltante «—»; el modo anterior (sin la marca) conserva sus textos', async () => {
    servir(registro)
    pintar()
    await screen.findByRole('heading', { name: 'Cuadre y cierre' }, { timeout: 5000 })
    expect(tarjeta('Total ingreso del día').textContent).toMatch(/Falta el efectivo contado/)
    expect(tarjeta('Faltante para la meta').querySelector('.medida-numero')?.textContent).toBe('—')
  })

  it('en el modo anterior (meta_sin_recaudos ausente) siguen los textos de siempre', async () => {
    servir({ ...registro, meta_sin_recaudos: false, cuadre_dia: { ...registro.cuadre_dia, meta_sin_recaudos: false } })
    const u = pintar()
    const panel = (await screen.findByRole('heading', { name: 'Cuadre y cierre' }, { timeout: 5000 })).closest('section') as HTMLElement
    await u.type(within(panel).getByLabelText(/Efectivo contado en caja/), '215000')
    await u.click(within(panel).getByText('Cómo se calcula'))
    expect(calculoDe(panel)).toMatch(/Las ventas en efectivo incluyen los recaudos en efectivo/)
    expect(within(panel).getByRole('group', { name: 'Ventas en efectivo del día (calculado)' }).textContent).toMatch(/Incluye recaudos en efectivo\./)
    expect(tarjeta('Total ingreso del día').textContent).toMatch(/incluye recaudos/)
  })
})
