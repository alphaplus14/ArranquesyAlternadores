import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { EventoActividad } from '../api/tipos'

// S-180: la campana del admin junta las alertas y la actividad de los usuarios; los demás roles la ven como siempre.
const estado = vi.hoisted(() => ({
  rol: 'admin' as string,
  dias: [] as { fecha: string; movimientos: number; requiere_reabrir: boolean }[],
  resumen: { sin_ver: 2, ultimo_id: 12 } as { sin_ver: number; ultimo_id: number | null },
  eventos: [] as unknown[],
  vistaHasta: 9 as number | null,
}))
vi.mock('../auth/AuthProvider', () => ({
  useAuth: () => ({
    usuario: { id: 1, name: 'Admin', usuario: 'admin', rol: estado.rol, preferencias: {} },
    tieneRol: (...roles: string[]) => estado.rol === 'admin' || roles.includes(estado.rol),
    salir: () => Promise.resolve(),
    actualizarUsuario: vi.fn(),
    inicioDeSesion: false,
    terminarInicioDeSesion: vi.fn(),
  }),
}))
vi.mock('../api/cliente', () => ({
  api: {
    get: vi.fn(async (url: string) => {
      if (url === '/caja/dias-pendientes') return { data: { data: estado.dias } }
      if (url === '/actividad/resumen') return { data: estado.resumen }
      if (url === '/actividad') return { data: { data: estado.eventos, siguiente: null, sin_ver: estado.resumen.sin_ver, vista_hasta: estado.vistaHasta } }
      return { data: { data: [] } }
    }),
    post: vi.fn(async () => ({ data: null })),
  },
  mensajeError: () => 'error',
}))
vi.mock('../hooks/useVencimientos', () => ({ useVencimientos: () => ({ data: undefined }) }))
vi.mock('../hooks/useVerCostos', () => ({ useVerCostos: () => ({ historial: true, ultimo: true }) }))
vi.mock('../hooks/useVentasAbiertas', () => ({ useVentasAbiertas: () => ({ data: [] }), esDeDiaAnterior: () => false }))
vi.mock('../preferencias/preferencias', async (original) => ({ ...(await original<typeof import('../preferencias/preferencias')>()), useMenuPlegado: () => false }))

import { api } from '../api/cliente'
import { AvisosProvider } from './Avisos'
import { Alerta, BotonCentroAlertas } from './CentroAlertas'
import Layout from './Layout'

const evento = (id: number, extra: Partial<EventoActividad> = {}): EventoActividad => ({
  id,
  creado_en: new Date(Date.now() - 5 * 60_000).toISOString(),
  usuario: { id: 7, nombre: 'Ana Ruiz', rol: 'logistica' },
  tipo: 'compras',
  accion: 'confirmo',
  resumen: `confirmó la remisión R-${id} de TRANSPO por $ 30.000`,
  detalle: null,
  tabla: 'ingresos',
  registro_id: id,
  importante: false,
  ...extra,
})

function Ubicacion() {
  const l = useLocation()
  return <p data-testid="ubicacion">{l.pathname}{l.search}</p>
}

function montar(ruta = '/admin/panel') {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <MemoryRouter initialEntries={[ruta]}>
      <QueryClientProvider client={qc}>
        <AvisosProvider>
          <Routes>
            <Route element={<Layout />}>
              <Route path="*" element={<Ubicacion />} />
            </Route>
          </Routes>
        </AvisosProvider>
      </QueryClientProvider>
    </MemoryRouter>,
  )
  return userEvent.setup()
}

const campana = () => screen.getByRole('button', { name: /^Alertas/ })
const llamadasA = (prefijo: string) => vi.mocked(api.get).mock.calls.filter(([url]) => String(url).startsWith(prefijo))

describe('S-180: la campana del admin con alertas y actividad', () => {
  beforeEach(() => {
    sessionStorage.clear()
    estado.rol = 'admin'
    estado.dias = []
    estado.resumen = { sin_ver: 2, ultimo_id: 12 }
    estado.vistaHasta = 9
    estado.eventos = [
      evento(12),
      evento(11, { tabla: 'ventas', tipo: 'venta', accion: 'cerro', resumen: 'cerró la venta de contado #40 por $ 90.000', registro_id: 40, usuario: { id: 8, nombre: 'Pedro Caja', rol: 'mostrador' } }),
      evento(10, { usuario: { id: 1, nombre: 'Admin', rol: 'admin' }, resumen: 'confirmó la remisión R-10 de TRANSPO por $ 30.000' }),
    ]
    vi.mocked(api.get).mockClear()
    vi.mocked(api.post).mockClear()
  })
  afterEach(() => cleanup())

  it('el número suma alertas y novedades sin ver, y el nombre dice las dos cosas', async () => {
    estado.dias = [{ fecha: '2026-12-05', movimientos: 3, requiere_reabrir: false }]
    montar()

    await waitFor(() => expect(campana().getAttribute('aria-label')).toBe('Alertas: 1 activa, 2 novedades sin ver'))
    expect(campana().getAttribute('title')).toBe('Alertas: 1 activa, 2 novedades sin ver')
    expect(campana().querySelector('.centro-contador')?.textContent).toBe('3')
  })

  it('más de 99 novedades se muestran como «99+» (el servidor cuenta hasta 100)', async () => {
    estado.resumen = { sin_ver: 100, ultimo_id: 12 }
    montar()

    await waitFor(() => expect(campana().querySelector('.centro-contador')?.textContent).toBe('99+'))
    expect(campana().getAttribute('aria-label')).toBe('Alertas: 0 activas, más de 99 novedades sin ver')
  })

  it('días sin cerrar: la franja no sale en el contenido; la alerta va a la campana con «Ver día»', async () => {
    estado.dias = [{ fecha: '2026-12-05', movimientos: 3, requiere_reabrir: false }, { fecha: '2026-12-06', movimientos: 1, requiere_reabrir: false }]
    const u = montar()

    await waitFor(() => expect(campana().getAttribute('aria-label')).toMatch(/^Alertas: 1 activa/))
    expect(document.querySelector('main.contenido .franja-caja')).toBeNull()
    expect(screen.queryByRole('status', { name: /días sin cerrar/ })).toBeNull()
    await u.click(campana())
    const panel = screen.getByRole('tabpanel', { name: /Alertas/ })
    expect(within(panel).getByText(/Hay 2 días sin cerrar: 05\/12 \(y otros\)/)).toBeTruthy()
    expect(within(panel).getByRole('link', { name: 'Ver día' }).getAttribute('href')).toBe('/admin/caja?fecha=2026-12-05')
  })

  it('las pestañas se usan con el teclado y abrir «Actividad» marca visto hasta el evento más alto', async () => {
    estado.dias = [{ fecha: '2026-12-05', movimientos: 3, requiere_reabrir: false }]
    const u = montar()
    await waitFor(() => expect(campana().getAttribute('aria-label')).toMatch(/2 novedades sin ver/))

    await u.click(campana())
    const alertas = screen.getByRole('tab', { name: /Alertas \(1\)/ })
    expect(alertas.getAttribute('aria-selected')).toBe('true')
    alertas.focus()
    await u.keyboard('{ArrowRight}')

    const actividad = screen.getByRole('tab', { name: /Actividad/ })
    expect(actividad.getAttribute('aria-selected')).toBe('true')
    expect(document.activeElement).toBe(actividad)
    const panel = screen.getByRole('tabpanel', { name: /Actividad/ })
    expect(await within(panel).findByText(/confirmó la remisión R-12/)).toBeTruthy()
    await waitFor(() => expect(api.post).toHaveBeenCalledWith('/actividad/vista', { hasta_id: 12 }))

    // Lo de otros posterior a lo visto queda resaltado; lo propio, no.
    const filas = within(panel).getAllByRole('listitem')
    expect(filas.map((f) => f.classList.contains('sin-ver'))).toEqual([true, true, false])
    expect(within(filas[0]).getByText('Ana Ruiz')).toBeTruthy()

    await u.keyboard('{Home}')
    expect(screen.getByRole('tab', { name: /Alertas/ }).getAttribute('aria-selected')).toBe('true')
  })

  it('sin alertas, la campana abre en «Actividad»; un evento con pantalla lleva a ella y cierra el panel', async () => {
    const u = montar()
    await waitFor(() => expect(campana().getAttribute('aria-label')).toBe('Alertas: 0 activas, 2 novedades sin ver'))

    await u.click(campana())
    expect(screen.getByRole('tab', { name: /Actividad/ }).getAttribute('aria-selected')).toBe('true')
    const panel = screen.getByRole('tabpanel', { name: /Actividad/ })
    const enlace = await within(panel).findByRole('link', { name: /confirmó la remisión R-12/ })
    // La venta de contado no tiene pantalla: no es enlace.
    expect(within(panel).queryByRole('link', { name: /cerró la venta de contado/ })).toBeNull()

    await u.click(enlace)
    expect(screen.getByTestId('ubicacion').textContent).toBe('/logistica/ingresos/12')
    expect(campana().getAttribute('aria-expanded')).toBe('false')
  })

  it('sin eventos muestra el aviso de que el historial empieza hoy', async () => {
    estado.resumen = { sin_ver: 0, ultimo_id: null }
    estado.eventos = []
    const u = montar()
    await waitFor(() => expect(campana().getAttribute('aria-label')).toBe('Alertas: 0 activas, 0 novedades sin ver'))

    await u.click(campana())
    await u.click(screen.getByRole('tab', { name: /Actividad/ }))
    expect(await screen.findByText('Aquí verá lo que hagan los usuarios desde hoy. Las ediciones anteriores están en Auditoría.')).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Ver todo el historial' }).getAttribute('href')).toBe('/admin/actividad')
    expect(api.post).not.toHaveBeenCalled()
  })
})

describe('S-180: los demás roles ven la campana de siempre', () => {
  beforeEach(() => {
    sessionStorage.clear()
    estado.dias = []
    vi.mocked(api.get).mockClear()
  })
  afterEach(() => cleanup())

  it.each(['mostrador', 'logistica'])('%s: sin pestaña «Actividad» ni consultas de actividad', async (rol) => {
    estado.rol = rol
    const u = montar('/productos')

    expect(campana().getAttribute('aria-label')).toBe('Alertas, 0 activas')
    await u.click(campana())
    expect(screen.queryByRole('tab', { name: /Actividad/ })).toBeNull()
    expect(screen.getByRole('region', { name: 'Alertas activas' })).toBeTruthy()
    expect(llamadasA('/actividad')).toHaveLength(0)
  })

  it('mostrador con días sin cerrar: la franja sigue en el contenido como hoy', async () => {
    estado.rol = 'mostrador'
    estado.dias = [{ fecha: '2026-12-05', movimientos: 3, requiere_reabrir: false }]
    montar('/caja')

    await waitFor(() => expect(document.querySelector('main.contenido .franja-caja')).not.toBeNull())
    expect(document.querySelector('main.contenido .franja-caja')?.textContent).toContain('Hay 1 día sin cerrar: 05/12')
    expect(screen.getByRole('link', { name: 'Ir a cerrar' })).toBeTruthy()
    expect(campana().getAttribute('aria-label')).toBe('Alertas, 0 activas')
  })
})

describe('S-180: alerta fija', () => {
  afterEach(() => { cleanup(); vi.useRealTimers() })

  it('no se desvanece a los 3 s, sigue contando y no abre el panel sola', async () => {
    vi.useFakeTimers()
    sessionStorage.clear()
    render(<MemoryRouter><AvisosProvider><header><BotonCentroAlertas /></header><Alerta tono="atencion" fija>Hay 1 día sin cerrar</Alerta></AvisosProvider></MemoryRouter>)

    await act(async () => { vi.advanceTimersByTime(10_000) })

    const boton = screen.getByRole('button', { name: /^Alertas/ })
    expect(boton.getAttribute('aria-label')).toBe('Alertas, 1 activa')
    expect(boton.getAttribute('aria-expanded')).toBe('false')
    expect(sessionStorage.getItem('centro-alertas-vistas')).toBeNull()
  })
})

describe('S-185: la campana del contable trae «Novedades» (solo recaudos de cartera SAS)', () => {
  const recaudo = (id: number, extra: Partial<EventoActividad> = {}) => evento(id, {
    tipo: 'caja', tabla: 'recaudos_documento', accion: 'registro', registro_id: id,
    usuario: { id: 8, nombre: 'Pedro Caja', rol: 'mostrador' }, resumen: 'registró un recaudo de cartera SAS de $ 150.000 (factura 1042) en Efectivo', ...extra,
  })
  beforeEach(() => {
    sessionStorage.clear()
    estado.rol = 'contable'
    estado.dias = [{ fecha: '2026-12-05', movimientos: 3, requiere_reabrir: false }] // el contable no ve los días sin cerrar
    estado.resumen = { sin_ver: 1, ultimo_id: 31 }
    estado.vistaHasta = 30
    estado.eventos = [recaudo(31)]
    vi.mocked(api.get).mockClear()
    vi.mocked(api.post).mockClear()
  })
  afterEach(() => { cleanup(); document.documentElement.classList.remove('app-contable') })

  it('el número cuenta la novedad sin ver y la pestaña se llama «Novedades», no «Actividad»', async () => {
    const u = montar('/contable/recaudos')
    await waitFor(() => expect(campana().getAttribute('aria-label')).toBe('Alertas: 0 activas, 1 novedad sin ver'))
    expect(document.documentElement.classList.contains('app-contable')).toBe(true)

    await u.click(campana())
    expect(screen.getByRole('tab', { name: /Novedades/ }).getAttribute('aria-selected')).toBe('true')
    expect(screen.queryByRole('tab', { name: /^Actividad/ })).toBeNull()
    // Sin franja ni alerta de días sin cerrar: eso es del mostrador y del admin.
    expect(document.querySelector('main.contenido .franja-caja')).toBeNull()
    expect(screen.queryByText(/días sin cerrar|día sin cerrar/)).toBeNull()
  })

  it('el evento lleva al informe «Recaudos de cartera SAS» con ese día, y abrirlo marca visto', async () => {
    const u = montar('/productos')
    await waitFor(() => expect(campana().getAttribute('aria-label')).toMatch(/1 novedad sin ver/))

    await u.click(campana())
    const panel = screen.getByRole('tabpanel', { name: /Novedades/ })
    const enlace = await within(panel).findByRole('link', { name: /registró un recaudo de cartera SAS de \$ 150\.000/ })
    await waitFor(() => expect(api.post).toHaveBeenCalledWith('/actividad/vista', { hasta_id: 31 }))

    await u.click(enlace)
    expect(screen.getByTestId('ubicacion').textContent).toMatch(/^\/contable\/recaudos\?desde=\d{4}-\d{2}-\d{2}&hasta=\d{4}-\d{2}-\d{2}$/)
  })

  it('sin novedades explica qué recibirá y el pie lleva a «Recaudos de cartera SAS» (no al historial del admin)', async () => {
    estado.resumen = { sin_ver: 0, ultimo_id: null }
    estado.eventos = []
    const u = montar('/productos')
    await waitFor(() => expect(campana().getAttribute('aria-label')).toBe('Alertas: 0 activas, 0 novedades sin ver'))

    await u.click(campana())
    await u.click(screen.getByRole('tab', { name: /Novedades/ }))
    expect(await screen.findByText(/Aquí verá los recaudos de cartera SAS que registre el mostrador/)).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Ver los recaudos de cartera SAS' }).getAttribute('href')).toBe('/contable/recaudos')
    expect(screen.queryByRole('link', { name: 'Ver todo el historial' })).toBeNull()
  })
})
