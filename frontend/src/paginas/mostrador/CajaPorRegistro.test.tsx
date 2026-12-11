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
  cuadre_dia: {
    base: '135000.00', papelito: '2853600.00', ingresos_mostrador_efectivo: '0.00', ingresos_externos: '0.00', gastos: '52600.00', empleados_neto: '0.00',
    saldo_en_caja: '2801000.00', efectivo_esperado: '2936000.00', efectivo_contado: null, arqueo: null,
    ventas_reales: { papelito: '2853600.00', ingresos_mostrador_efectivo: '0.00', otras_cuentas: { ingresos_mostrador: '200000.00', otros_ingresos: '0.00', total: '200000.00' }, credito: '0.00', total: '3053600.00' },
  },
  comparativo_ventas: { ventas_escaneadas: '900000.00', ventas_reales: '3053600.00', diferencia: '-2153600.00' },
  aparte: { recaudos_cartera: { efectivo: '70000.00', otras_cuentas: '0.00', total: '70000.00' }, pagos_proveedores: { efectivo: '20000.00', otras_cuentas: '0.00', total: '20000.00' } },
  ventas_abiertas_con_items: 2,
}
const cuentas = [{ id: 1, nombre: 'Efectivo', tipo: 'efectivo', activa: true }]

function servir(resumen: unknown, extra: Record<string, unknown> = {}) {
  get.mockImplementation((url: string) => Promise.resolve({
    data: url.startsWith('/caja/dias/')
      ? { fecha: hoy, hoy, resumen, movimientos: [], recaudos: [], movimientos_empleado: [], abonos: [], cierre: null, cierres_reabiertos: [], ventas_abiertas: [], ...extra }
      : url === '/cuentas-pago' ? { data: cuentas } : url === '/caja/categorias' || url === '/caja/cuentas-mas-usadas' ? { data: [] } : [],
  }))
}
function pintar(soloConsulta = false) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(<QueryClientProvider client={qc}><MemoryRouter><VistaDia soloConsulta={soloConsulta} titulo="Caja del día" pantalla /></MemoryRouter></QueryClientProvider>)
  return userEvent.setup()
}

beforeEach(() => { get.mockReset(); post.mockReset(); rol.actual = 'mostrador' })

describe('S-157: Caja del día del mostrador con el cuadre por registro', () => {
  it('panel «Cuadre y cierre»: contado → ventas en efectivo calculadas; «Cómo se calcula» y «Para revisar» plegados; sin papelito, saldo en caja ni esperado', async () => {
    servir(registro, { ventas_abiertas: [{ id: 9, forma_pago: 'contado', items_count: 3, usuario: 'Caja' }, { id: 10, forma_pago: 'contado', items_count: 1, usuario: 'Caja' }] })
    const u = pintar()
    await screen.findByRole('heading', { name: 'Cuadre y cierre' }, { timeout: 5000 })
    // Ya no hay tarjeta de bloques 1-3, ni «Saldo en caja», ni el bloque de ventas reales al final de la página.
    expect(screen.queryByRole('region', { name: 'Cuadre del día' })).toBeNull()
    expect(screen.queryByRole('region', { name: 'Ventas reales y aparte' })).toBeNull()
    expect(document.body.textContent).not.toMatch(/papelito|saldo en caja|en el cajón debe haber|efectivo esperado|efectivo neto del d|apertura \+ neto|Ventas a crédito del día|Ingreso rápido \(opción\)/i)
    // Tarjeta «Gastos del día» en lugar del saldo.
    expect(screen.getByText('Gastos del día')).toBeTruthy()
    expect(document.body.textContent).toMatch(/en efectivo \$\s52\.600 \/ otras cuentas \$\s0/)

    const panel = screen.getByRole('heading', { name: 'Cuadre y cierre' }).closest('section') as HTMLElement
    const campo = within(panel).getByLabelText(/Efectivo contado en caja/) as HTMLInputElement
    expect(document.activeElement).toBe(campo) // foco al entrar
    const resultado = within(panel).getByRole('group', { name: 'Ventas en efectivo del día (calculado)' })
    expect(resultado.textContent).toMatch(/Ventas en efectivo del día \(calculado\)—/) // vacío: «—»

    // Plegados por defecto.
    const verCalculo = within(panel).getByText('Cómo se calcula').closest('details') as HTMLDetailsElement
    const comparativo = within(panel).getByText('Para revisar').closest('details') as HTMLDetailsElement
    expect(verCalculo.open).toBe(false)
    expect(comparativo.open).toBe(false)

    // contado 2.936.000 − base 135.000 + gastos 52.600 = 2.853.600 (el externo, en $ 0, no se muestra)
    await u.type(campo, '2936000')
    expect(resultado.textContent).toMatch(/2\.853\.600/)
    await u.click(within(panel).getByText('Cómo se calcula'))
    expect(verCalculo.open).toBe(true)
    expect(verCalculo.textContent).toMatch(/Contado[^]*2\.936\.000[^]*− Base fija[^]*135\.000[^]*\+ Gastos en efectivo[^]*52\.600[^]*= Ventas en efectivo[^]*2\.853\.600[^]*\+ Ventas por bancos y otras cuentas[^]*200\.000[^]*\+ Ventas a crédito[^]*= Ventas reales[^]*3\.053\.600/)
    await u.click(within(panel).getByText('Para revisar'))
    expect(comparativo.open).toBe(true)
    expect(comparativo.textContent).toMatch(/Ventas descargadas en el sistema \(contado \+ crédito\)[^]*900\.000/)
    expect(comparativo.textContent).toMatch(/Diferencia \(descargadas − reales\)[^]*2\.153\.600/)
    expect(comparativo.textContent).toMatch(/Puede diferir por precios, crédito, SAS\/Henry o ítems aún sin descargar\. No bloquea el cierre\./)
    const aparte = within(comparativo).getByRole('group', { name: 'Cobros y pagos del día' })
    expect(comparativo.textContent).toMatch(/No afecta el cierre/)
    expect(comparativo.textContent).toMatch(/Ventas del sistema vs\. reales/)
    expect(document.body.textContent).not.toMatch(/Ver cálculo|Comparativo y aparte|Aparte|escaneadas/)
    expect(aparte.textContent).toMatch(/Recaudos de cartera[^]*Pagos a proveedores/)
    expect(aparte.textContent).toMatch(/Ya están incluidos en las ventas del día y en la meta\./)
    expect(aparte.textContent).not.toMatch(/no son ventas|No cuentan/)
    expect(document.body.textContent).not.toMatch(/Fuera del cajón/)
    expect(aparte.textContent).toMatch(/en efectivo \/ otras cuentas/)
    expect(screen.getByText(/2 ventas abiertas con ítems/)).toBeTruthy()
    // «Agregar observación» y «Cerrar día», sin diferencia de arqueo ni faltante/sobrante; las ventas abiertas no bloquean.
    expect(within(panel).getByRole('button', { name: /Agregar observación/ })).toBeTruthy()
    expect((within(panel).getByRole('button', { name: 'Cerrar día' }) as HTMLButtonElement).disabled).toBe(false)
    expect(panel.textContent).not.toMatch(/Sobran|Faltan|Diferencia \(contado|arqueo/i)
    // «+ Registrar ingreso» está en la barra de acciones y abre el ingreso en una modal.
    expect(screen.queryByRole('dialog')).toBeNull()
    await u.click(screen.getByRole('button', { name: '+ Registrar ingreso' }))
    const modal = await screen.findByRole('dialog', { name: 'Registrar ingreso' })
    expect(within(modal).getByText('Cuenta')).toBeTruthy()
  })

  it('reparto: título sin botones, tres tarjetas, y en la zona la barra de acciones por encima de Movimientos con «Cuadre y cierre» al lado', async () => {
    servir(registro)
    pintar()
    const panel = (await screen.findByRole('heading', { name: 'Cuadre y cierre' }, { timeout: 5000 })).closest('section') as HTMLElement
    const encabezado = document.querySelector('.caja-encabezado') as HTMLElement
    expect(within(encabezado).queryAllByRole('button')).toHaveLength(0) // fila 1: sin botones
    const tarjetas = document.querySelector('.caja-medidas') as HTMLElement
    expect(tarjetas.children).toHaveLength(3)
    // Las tres tarjetas son lo primero de la columna izquierda (misma fila superior del grid que «Cuadre y cierre»), antes de la barra y de Movimientos.
    expect((document.querySelector('.caja-columna-izquierda') as HTMLElement).firstElementChild).toBe(tarjetas)
    expect(document.querySelector('.caja-zona')?.contains(tarjetas)).toBe(true)
    expect(document.querySelector('.caja-trabajo')?.firstElementChild).toBe(document.querySelector('.caja-zona'))
    expect(tarjetas.scrollWidth).toBeLessThanOrEqual(tarjetas.clientWidth) // sin overflow
    expect(tarjetas.textContent).toMatch(/Total ingreso del día[^]*(Faltante para la meta|Sobre la meta)[^]*Gastos del día/)
    const zona = document.querySelector('.caja-zona') as HTMLElement
    const izquierda = zona.querySelector('.caja-columna-izquierda') as HTMLElement
    const barra = within(izquierda).getByRole('group', { name: 'Acciones de la caja' })
    const movimientos = izquierda.querySelector('.caja-panel-movimientos') as HTMLElement
    expect(barra.compareDocumentPosition(movimientos) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy() // la barra va ANTES en el DOM
    expect(izquierda.contains(panel)).toBe(false)
    expect(panel.parentElement).toBe(zona) // «Cuadre y cierre» es la segunda columna
    expect(within(barra).getAllByRole('button').map((b) => b.textContent)).toEqual(['Empleados', 'Recaudo SAS', 'Recaudo Henry', '+ Registrar ingreso', '+ Registrar gasto'])
    expect(within(barra).getByRole('button', { name: 'Recaudo SAS' }).getAttribute('title')).toBe('Recaudo de cartera SAS')
    expect(within(barra).getByRole('button', { name: 'Recaudo Henry' }).getAttribute('title')).toBe('Recaudo de cartera Henry')
    // Las dos secciones del panel arrancan plegadas.
    expect([...panel.querySelectorAll('details.cuadre-plegable')].map((d) => (d as HTMLDetailsElement).open)).toEqual([false, false])
    // Los cinco filtros caben en su contenedor (en jsdom sin layout vale 0 <= 0; el CSS de abajo lo garantiza en el navegador).
    const filtro = izquierda.querySelector('.caja-filtro .segmentado') as HTMLElement
    expect(filtro.querySelectorAll('[role="radio"]')).toHaveLength(5)
    expect(filtro.scrollWidth).toBeLessThanOrEqual(filtro.clientWidth)
  })

  it('«Cuadre y cierre»: arriba el campo y el resultado; en la zona con scroll solo las dos secciones; «Agregar observación» y «Cerrar día» fuera de ella', async () => {
    servir(registro)
    pintar()
    const panel = (await screen.findByRole('heading', { name: 'Cuadre y cierre' }, { timeout: 5000 })).closest('section') as HTMLElement
    const zona = panel.querySelector('.cuadre-zona-scroll') as HTMLElement
    expect(zona.querySelectorAll('details.cuadre-plegable')).toHaveLength(2)
    expect(zona.contains(within(panel).getByLabelText(/Efectivo contado en caja/))).toBe(false)
    expect(zona.contains(within(panel).getByRole('group', { name: 'Ventas en efectivo del día (calculado)' }))).toBe(false)
    expect(zona.contains(within(panel).getByRole('button', { name: 'Cerrar día' }))).toBe(false)
    expect(zona.contains(within(panel).getByRole('button', { name: /Agregar observación/ }))).toBe(false)
    expect(within(panel).getByRole('button', { name: 'Cerrar día' }).closest('.caja-cierre-pie')).toBeTruthy()
    // Orden en el panel: campo → resultado → zona con scroll → pie.
    const orden = [within(panel).getByLabelText(/Efectivo contado en caja/), within(panel).getByRole('group', { name: 'Ventas en efectivo del día (calculado)' }), zona, panel.querySelector('.caja-cierre-pie') as HTMLElement]
    for (let i = 0; i < orden.length - 1; i++) expect(orden[i].compareDocumentPosition(orden[i + 1]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('con el día cerrado el panel muestra el contado guardado y el cálculo con él, sin esperado ni diferencia', async () => {
    servir({ ...registro, ventas_abiertas_con_items: 0 }, {
      cierre: { id: 4, fecha: hoy, apertura: '135000.00', efectivo_contado: '2936000.00', base: '0.00', efectivo_para_cuadre: '2936000.00', efectivo_esperado: '0.00', diferencia: '2936000.00', observacion: null, cerrado_at: new Date().toISOString(), usuario: { id: 1, name: 'U' } },
    })
    pintar()
    const resultado = await screen.findByRole('group', { name: 'Ventas en efectivo del día (calculado)' }, { timeout: 5000 })
    expect(resultado.textContent).toMatch(/2\.853\.600/)
    expect(document.body.textContent).toMatch(/Efectivo contado en caja/)
    expect(document.body.textContent).not.toMatch(/papelito|saldo en caja|en el cajón|efectivo esperado/i)
    expect(screen.queryByRole('button', { name: 'Cerrar día' })).toBeNull()
  })

  it('antes de la vigencia no hay Ingreso rápido ni Resultado del día, y las ventas abiertas siguen bloqueando el cierre', async () => {
    servir(base, { ventas_abiertas: [{ id: 9, forma_pago: 'contado', items_count: 3, usuario: 'Caja' }] })
    pintar()
    await screen.findByText(/Apertura/, { selector: '.caja-apertura-texto' }, { timeout: 5000 })
    expect(screen.queryByRole('region', { name: 'Cuadre del día' })).toBeNull()
    expect(screen.queryByRole('region', { name: 'Ventas reales y aparte' })).toBeNull()
    expect(screen.queryByRole('group', { name: 'Ventas en efectivo del día (calculado)' })).toBeNull()
    await userEvent.setup().type(screen.getByLabelText(/Efectivo contado/), '505000')
    expect((screen.getByRole('button', { name: 'Cerrar día' }) as HTMLButtonElement).disabled).toBe(true)
  })
})

describe('S-157: cierre por el admin', () => {
  it('el admin ve el formulario de cierre y el cuadre (desde la vigencia captura) y cierra con POST /caja/cierres', async () => {
    rol.actual = 'admin'
    post.mockResolvedValue({ data: { id: 8 } })
    servir(registro)
    const u = pintar(true)
    await screen.findByRole('group', { name: 'Ventas en efectivo del día (calculado)' }, { timeout: 5000 })
    expect(screen.getByRole('button', { name: '+ Registrar ingreso' })).toBeTruthy() // S-157: desde la vigencia el admin también registra
    await u.type(screen.getByLabelText(/Efectivo contado en caja/), '505000')
    await u.click(screen.getByRole('button', { name: 'Cerrar día' }))
    const dialogo = await screen.findByRole('alertdialog')
    await u.click(within(dialogo).getByRole('button', { name: 'Cerrar día' }))
    await waitFor(() => expect(post).toHaveBeenCalledWith('/caja/cierres', expect.objectContaining({ efectivo_contado: 505000 })))
  })

  it('S-162: «Cómo se calcula» sin línea de recaudos (van dentro de las ventas en efectivo), con empleados y solo las líneas con movimientos', async () => {
    servir({
      ...registro,
      cuadre_dia: { ...registro.cuadre_dia, base: '135000.00', ingresos_externos: '200000.00', gastos: '100000.00', recaudos_efectivo: '500000.00', abonos_empleados_efectivo: '30000.00', prestamos_empleados_efectivo: '50000.00' },
    })
    const u = userEvent.setup()
    pintar()
    const panel = (await screen.findByRole('heading', { name: 'Cuadre y cierre' }, { timeout: 5000 })).closest('section') as HTMLElement
    await u.type(within(panel).getByLabelText(/Efectivo contado en caja/), '1715000')
    expect(within(panel).getByRole('group', { name: 'Ventas en efectivo del día (calculado)' }).textContent).toMatch(/1\.500\.000/) // 1.715.000 − 135.000 − 200.000 − 30.000 + 100.000 + 50.000
    await u.click(within(panel).getByText('Cómo se calcula'))
    const calculo = (within(panel).getByText('Cómo se calcula').closest('details') as HTMLDetailsElement).textContent ?? ''
    expect(calculo).toMatch(/Contado[^]*1\.715\.000[^]*− Base fija[^]*135\.000[^]*− Efectivo externo[^]*200\.000[^]*− Abonos de empleados en efectivo[^]*30\.000[^]*\+ Gastos en efectivo[^]*100\.000[^]*\+ Préstamos a empleados en efectivo[^]*50\.000[^]*= Ventas en efectivo/)
    expect(calculo).not.toMatch(/− Recaudos en efectivo/)
    expect(calculo).toMatch(/Las ventas en efectivo incluyen los recaudos en efectivo/)
    expect(within(panel).getByRole('group', { name: 'Ventas en efectivo del día (calculado)' }).textContent).toMatch(/Incluye recaudos en efectivo\./)
  })

  it('S-162: las líneas en $ 0 no se muestran (solo Contado, Base fija y los resultados)', async () => {
    servir({ ...registro, cuadre_dia: { ...registro.cuadre_dia, ingresos_externos: '0.00', gastos: '0.00', recaudos_efectivo: '0.00', abonos_empleados_efectivo: '0.00', prestamos_empleados_efectivo: '0.00' } })
    const u = userEvent.setup()
    pintar()
    const panel = (await screen.findByRole('heading', { name: 'Cuadre y cierre' }, { timeout: 5000 })).closest('section') as HTMLElement
    await u.type(within(panel).getByLabelText(/Efectivo contado en caja/), '135000')
    await u.click(within(panel).getByText('Cómo se calcula'))
    const calculo = (within(panel).getByText('Cómo se calcula').closest('details') as HTMLDetailsElement).textContent ?? ''
    expect(calculo).toMatch(/Contado[^]*− Base fija[^]*= Ventas en efectivo/)
    expect(calculo).not.toMatch(/Abonos de empleados|Préstamos a empleados|Efectivo externo|Gastos en efectivo/)
  })

  it('S-163: sin efectivo contado, el total es parcial («Falta el efectivo contado») y el faltante muestra «—»; al escribirlo se recalcula', async () => {
    servir({ ...registro, total_ingreso_dia: '350000.00', faltante_meta: null, efectivo_pendiente: true, recaudos_dia: '1050000.00' })
    const u = userEvent.setup()
    pintar()
    const panel = (await screen.findByRole('heading', { name: 'Cuadre y cierre' }, { timeout: 5000 })).closest('section') as HTMLElement
    const tarjeta = (texto: string) => Array.from(document.querySelectorAll('.caja-medidas .medida')).find((m) => m.textContent?.includes(texto)) as HTMLElement
    expect(tarjeta('Total ingreso del día').textContent).toMatch(/350\.000/)
    expect(tarjeta('Total ingreso del día').textContent).toMatch(/Falta el efectivo contado/)
    expect(tarjeta('Faltante para la meta').querySelector('.medida-numero')?.textContent).toBe('—')

    // contado 2.936.000 − base 135.000 + gastos 52.600 = 2.853.600 en efectivo; + 200.000 por cuentas = 3.053.600; meta 10.900.000
    await u.type(within(panel).getByLabelText(/Efectivo contado en caja/), '2936000')
    expect(tarjeta('Total ingreso del día').querySelector('.medida-numero')?.textContent).toMatch(/3\.053\.600/)
    expect(tarjeta('Total ingreso del día').textContent).not.toMatch(/Falta el efectivo contado/)
    expect(tarjeta('Total ingreso del día').textContent).toMatch(/incluye recaudos \$\s1\.050\.000/)
    expect(tarjeta('Faltante para la meta').querySelector('.medida-numero')?.textContent).toMatch(/7\.846\.400/)

    await u.clear(within(panel).getByLabelText(/Efectivo contado en caja/))
    expect(tarjeta('Faltante para la meta').querySelector('.medida-numero')?.textContent).toBe('—')
  })

  it('RF-25: iconos neutros en las tarjetas: objetivo con faltante, check sin faltante, recibo en gastos y nunca el de alerta', async () => {
    servir(registro)
    pintar()
    await screen.findByRole('heading', { name: 'Cuadre y cierre' }, { timeout: 5000 })
    const iconos = (etiqueta: string) => {
      const tarjeta = Array.from(document.querySelectorAll('.caja-medidas .medida')).find((m) => m.textContent?.includes(etiqueta)) as HTMLElement
      return { tarjeta, nombres: Array.from(tarjeta.querySelectorAll('svg')).map((v) => v.getAttribute('data-icono')), tinte: tarjeta.querySelector('.medida-icono')?.className }
    }
    const faltante = iconos('Faltante para la meta')
    expect(faltante.nombres).toEqual(['objetivo'])
    expect(faltante.tinte).toContain('azul')
    expect(iconos('Gastos del día')).toMatchObject({ nombres: ['recibo'], tinte: expect.stringContaining('azul') })
    expect(iconos('Total ingreso del día').nombres).toEqual(['panel'])
    expect(document.querySelectorAll('.caja-medidas [data-icono="agotados"]')).toHaveLength(0)
  })

  it('RF-25: con el faltante en 0 la tarjeta de la meta pasa a un check con el tinte de éxito', async () => {
    servir({ ...registro, faltante_meta: '0' })
    pintar()
    await screen.findByRole('heading', { name: 'Cuadre y cierre' }, { timeout: 5000 })
    const tarjeta = Array.from(document.querySelectorAll('.caja-medidas .medida')).find((m) => m.textContent?.includes('Sobre la meta')) as HTMLElement
    expect(tarjeta.querySelector('svg')?.getAttribute('data-icono')).toBe('check')
    expect(tarjeta.querySelector('.medida-icono')?.className).toContain('verde')
  })

  it('un usuario que no es admin en modo consulta no ve el formulario de cierre', async () => {
    rol.actual = 'mostrador'
    servir(registro)
    pintar(true)
    await screen.findByRole('group', { name: 'Ventas en efectivo del día (calculado)' }, { timeout: 5000 })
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
    const panel = (await screen.findByRole('heading', { name: 'Cuadre y cierre' }, { timeout: 5000 })).closest('section') as HTMLElement

    await waitFor(() => expect(centro().querySelector('.alerta.atencion')?.textContent).toMatch(/Hay 2 ventas abiertas con ítems sin cerrar\. No impide cerrar la caja/))
    expect(centro().querySelector('.alerta.atencion')?.classList.contains('temporal')).toBe(false)
    expect(within(panel).queryByText(/ventas abiertas con ítems/)).toBeNull()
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

    await waitFor(() => expect(centro().querySelector('.alerta.atencion')?.textContent)
      .toContain('Hay ventas abiertas con ítems: #9 (Caja), #12. Ciérrelas o anule sus ítems antes de cerrar el día.'))
    expect(centro().querySelector('.alerta.atencion')?.classList.contains('temporal')).toBe(false)
    expect(within(centro()).queryByRole('button', { name: 'Cerrar aviso' })).toBeNull()
    await u.type(screen.getByLabelText(/Efectivo contado/), '505000')
    expect(cerrarDia().disabled).toBe(true) // la regla de bloqueo no cambia
  })

  it('S-158: sin el cuadre por registro y sin ventas abiertas no hay explicación de bloqueo', async () => {
    servir(base)
    pintarConCentro()
    await screen.findByText(/Apertura/, { selector: '.caja-apertura-texto' }, { timeout: 5000 })
    expect(centro().textContent).not.toMatch(/Hay ventas abiertas/)
  })
})
