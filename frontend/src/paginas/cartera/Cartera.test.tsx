import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { api } from '../../api/cliente'
import Cartera from './Cartera'

const vacia = { data: [], current_page: 1, last_page: 1, total: 0, per_page: 25, totales: null, corte: '2026-11-28' }
vi.mock('../../api/cliente', () => ({
  api: { get: vi.fn(async () => ({ data: { data: [], current_page: 1, last_page: 1, total: 0, per_page: 25, totales: null, corte: '2026-11-28' } })) },
  mensajeError: () => 'error',
}))

const css = readFileSync(join(process.cwd(), 'src', 'index.css'), 'utf8').replace(/\r\n/g, '\n')

function Url() {
  const l = useLocation()
  return <output data-testid="url">{l.search}</output>
}
const montar = (ruta = '/') => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <MemoryRouter initialEntries={[ruta]}><Cartera /><Url /></MemoryRouter>
  </QueryClientProvider>,
)
const llamadas = () => vi.mocked(api.get).mock.calls.filter(([url]) => url === '/cartera').map(([, c]) => (c as { params: Record<string, unknown> }).params)
const fila = (ventasPeriodo: string) => ({
  cliente: { id: 1, nombre: 'Ana Pérez', documento: '1001', activo: true },
  ventas: '100.00', ventas_periodo: ventasPeriodo, abonado: '0.00', saldo: '100.00', saldo_a_favor: false, vencido: '0.00', proximo_vencimiento: null, coincidencia: null,
})
const conFilas = (ventasPeriodo: string) => vi.mocked(api.get).mockResolvedValue({ data: { ...vacia, data: [fila(ventasPeriodo)], total: 1, totales: { cartera_total: '100.00', vencido_total: '0.00', clientes_con_saldo: 1, clientes_vencidos: 0, saldo_a_favor: '0.00', antiguedad: {}, ventas_periodo_total: ventasPeriodo } } } as never)

// RF-15 (S-89, S-102): barra en una fila con botones que se encienden.
describe('Cartera: barra de filtros', () => {
  beforeEach(() => vi.mocked(api.get).mockClear())

  it('buscador con su ayuda, selector «Ventas del período» y botones «Con saldo» y «Vencidos» (sin casillas); sin Desde/Hasta mientras no sea Personalizado', () => {
    const { container } = montar()
    const barra = container.querySelector('.barra-filtros') as HTMLElement
    expect(barra.className).toContain('barra-lista')
    expect((screen.getByRole('searchbox', { name: 'Buscar' }) as HTMLInputElement).placeholder).toBe('Cliente, NIT, n.º de venta o factura')
    expect(barra.querySelectorAll('input[type="checkbox"]').length).toBe(0)
    expect(screen.getByLabelText('Ventas del período')).toBeTruthy()
    expect(screen.queryByLabelText('Desde')).toBeNull()
    expect(screen.queryByLabelText('Hasta')).toBeNull()
    expect(screen.getByRole('button', { name: /Con saldo/ })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Vencidos' })).toBeTruthy()
  })

  it('«Con saldo» arranca encendido y no cuenta como filtro; «Limpiar» solo aparece con algún filtro distinto del predeterminado', async () => {
    const { container } = montar()
    expect(screen.getByRole('button', { name: /Con saldo/ }).getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByRole('button', { name: 'Vencidos' }).getAttribute('aria-pressed')).toBe('false')
    expect(screen.queryByRole('button', { name: /Limpiar los filtros/ })).toBeNull()
    expect(screen.queryByRole('button', { name: /Quitar el filtro/ })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Vencidos' }))
    const limpiar = await screen.findByRole('button', { name: /Limpiar los filtros/ })
    expect(limpiar.textContent).toBe('Limpiar')
    expect(limpiar.querySelector('svg[data-icono="filtro-limpiar"]')).toBeTruthy()
    expect(limpiar.className).not.toContain('primario')
    // El chip activo usa el tinte de acento, no el relleno sólido de las acciones.
    expect(screen.getByRole('button', { name: 'Vencidos' }).className).toContain('chip-tinte')
    expect(container.querySelector('.barra-cartera .primario')).toBeNull()
  })

  it('«Limpiar» restablece los predeterminados (Con saldo encendido, Este mes, sin Vencidos, búsqueda vacía), no todo apagado', async () => {
    montar('/?saldo=0&vencidos=1&q=ana&desde=&hasta=')
    await waitFor(() => expect(llamadas().length).toBeGreaterThan(0))
    expect(screen.getByRole('button', { name: /Con saldo/ }).getAttribute('aria-pressed')).toBe('false')
    fireEvent.click(await screen.findByRole('button', { name: /Limpiar los filtros/ }))
    await waitFor(() => expect(screen.getByRole('button', { name: /Con saldo/ }).getAttribute('aria-pressed')).toBe('true'))
    expect(screen.getByRole('button', { name: 'Vencidos' }).getAttribute('aria-pressed')).toBe('false')
    expect((screen.getByLabelText('Ventas del período') as HTMLSelectElement).value).toBe('este_mes')
    expect((screen.getByRole('searchbox', { name: 'Buscar' }) as HTMLInputElement).value).toBe('')
    expect(screen.getByTestId('url').textContent).toBe('')
    await waitFor(() => expect(screen.queryByRole('button', { name: /Limpiar los filtros/ })).toBeNull())
  })

  it('pulsar un botón de filtro activo lo apaga (interruptor con aria-pressed) y no hay × ni segmentos internos', async () => {
    const { container } = montar('/?vencidos=1')
    await waitFor(() => expect(llamadas().length).toBeGreaterThan(0))
    const vencidos = screen.getByRole('button', { name: 'Vencidos' })
    expect(vencidos.getAttribute('aria-pressed')).toBe('true')
    expect(screen.queryByRole('button', { name: /Quitar el filtro/ })).toBeNull()
    expect(container.querySelector('.chip-quitar, .chip-filtro-grupo')).toBeNull()
    fireEvent.click(vencidos)
    await waitFor(() => expect(llamadas().at(-1)).toMatchObject({ solo_vencidos: 0, solo_con_saldo: 1 }))
    expect(screen.getByRole('button', { name: 'Vencidos' }).getAttribute('aria-pressed')).toBe('false')
    expect(screen.getByTestId('url').textContent).toBe('')
    // «Con saldo» también es un interruptor: al pulsarlo activo se apaga.
    fireEvent.click(screen.getByRole('button', { name: /Con saldo/ }))
    await waitFor(() => expect(screen.getByRole('button', { name: /Con saldo/ }).getAttribute('aria-pressed')).toBe('false'))
  })

  it('«Limpiar» solo ocupa sitio cuando hay filtros y lo toma del buscador: lo demás queda pegado al borde derecho', async () => {
    const { container } = montar()
    expect(container.querySelector('.barra-cartera > .limpiar-reserva')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Vencidos' }))
    await screen.findByRole('button', { name: /Limpiar los filtros/ })
    expect(container.querySelectorAll('.barra-cartera > .limpiar-reserva')).toHaveLength(1)
    expect(css).toMatch(/\.barra-cartera > \.limpiar-reserva:has\(> \[hidden\]\) \{ display: none; \}/)
    expect(css).toMatch(/\.barra-cartera > \.limpiar-reserva \{ order: 1; \}/)
    expect(css).toMatch(/\.barra-lista\.barra-cartera > \.barra-filtros-busqueda \{ flex: 1 1 0; min-width: 0; \}/)
    expect(css).toMatch(/\.ghost-limpiar:focus-visible/)
    // Los chips también reservan su ancho (✓ incluido): encender o apagar un filtro no mueve la fila.
    expect(css).toMatch(/\.barra-cartera > \.chip-tinte \{ min-width: 7\.4rem/)
  })

  it('la antigüedad se muestra en cinco cajitas con un solo título', () => {
    const { container } = montar()
    expect(container.querySelector('.cartera-antiguedad.en-cajas')).toBeTruthy()
    expect(container.querySelectorAll('.cartera-antiguedad-rangos li')).toHaveLength(5)
    expect(screen.getAllByText('Antigüedad de la cartera')).toHaveLength(1)
    expect(container.querySelector('.cartera-antiguedad-titulo')?.textContent).toBe('Antigüedad de la cartera')
  })

  it('el resumen desplegado no tiene la tarjeta «Corte»', () => {
    const { container } = montar()
    fireEvent.click(container.querySelector('button.resumen-barra') as HTMLElement)
    const etiquetas = [...container.querySelectorAll('.medida-etiqueta')].map((e) => e.textContent)
    expect(etiquetas).toEqual(['Cartera total', 'Vencido', 'Clientes con saldo', 'Ventas del período'])
    fireEvent.click(container.querySelector('button.resumen-barra') as HTMLElement)
  })

  it('el resumen es el compacto, en una fila de columnas iguales', () => {
    const { container } = montar()
    expect(container.querySelector('.resumen.resumen-bajo')).toBeTruthy()
    expect(css).toMatch(/\.pagina-cartera \.resumen\.resumen-bajo\.abierto \.medidas \{[^}]*grid-auto-columns: minmax\(0, 1fr\)/)
  })

  it('los botones se encienden y apagan y guardan los mismos parámetros de la URL (saldo, vencidos)', async () => {
    montar()
    await waitFor(() => expect(llamadas().length).toBeGreaterThan(0))
    fireEvent.click(screen.getByRole('button', { name: 'Vencidos' }))
    await waitFor(() => expect(llamadas().at(-1)).toMatchObject({ solo_vencidos: 1, solo_con_saldo: 1 }))
    expect(screen.getByTestId('url').textContent).toContain('vencidos=1')
    expect(screen.getByRole('button', { name: 'Vencidos' }).getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(screen.getByRole('button', { name: /Con saldo/ }))
    await waitFor(() => expect(llamadas().at(-1)).toMatchObject({ solo_con_saldo: 0, solo_vencidos: 1 }))
    expect(screen.getByTestId('url').textContent).toContain('saldo=0')
    fireEvent.click(screen.getByRole('button', { name: 'Vencidos' }))
    await waitFor(() => expect(llamadas().at(-1)).toMatchObject({ solo_vencidos: 0 }))
  })
})

// RF-15, RF-18 (S-102): «Este mes» = del día 1 a HOY; Personalizado muestra el rango y no admite fechas futuras.
describe('Cartera: período', () => {
  beforeEach(() => {
    vi.mocked(api.get).mockClear()
    // 15 nov 2026 10:00 en Bogotá: Hasta debe ser el 15, no el 30.
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-11-15T15:00:00Z'))
  })
  afterEach(() => vi.useRealTimers())

  it('la primera consulta ya lleva «Este mes»: Desde = día 1, Hasta = hoy, en una sola petición y sin «corte»', async () => {
    montar()
    await waitFor(() => expect(llamadas().length).toBeGreaterThan(0))
    await new Promise((r) => setTimeout(r, 50))
    const todas = llamadas()
    expect(todas).toHaveLength(1)
    expect(todas[0]).toMatchObject({ desde: '2026-11-01', hasta: '2026-11-15' })
    expect(todas[0]).not.toHaveProperty('corte')
    expect((screen.getByLabelText('Ventas del período') as HTMLSelectElement).value).toBe('este_mes')
  })

  it('«Personalizado» muestra Desde y Hasta en un solo control de rango y «Hasta» no admite fechas futuras', async () => {
    const { container } = montar()
    fireEvent.change(screen.getByLabelText('Ventas del período'), { target: { value: 'personalizado' } })
    const rango = container.querySelector('.barra-filtros-rango') as HTMLElement
    expect(rango.getAttribute('role')).toBe('group')
    const hasta = screen.getByLabelText('Hasta') as HTMLInputElement
    expect(rango.contains(hasta) && rango.contains(screen.getByLabelText('Desde'))).toBe(true)
    expect(hasta.max).toBe('2026-11-15')
    expect((screen.getByLabelText('Desde') as HTMLInputElement).value).toBe('2026-11-01')
  })

  it('«Todo» deja las fechas vacías y se conserva al volver con ?desde=&hasta=', async () => {
    montar()
    await waitFor(() => expect(llamadas().length).toBeGreaterThan(0))
    fireEvent.change(screen.getByLabelText('Ventas del período'), { target: { value: 'todos' } })
    await waitFor(() => {
      expect(llamadas().at(-1)!.desde).toBeUndefined()
      expect(llamadas().at(-1)!.hasta).toBeUndefined()
    })
  })

  it('al volver con las fechas vacías en la URL tampoco se repone el mes', async () => {
    montar('/?desde=&hasta=')
    await waitFor(() => expect(llamadas().length).toBeGreaterThan(0))
    expect(llamadas()[0].desde).toBeUndefined()
    expect(llamadas()[0].hasta).toBeUndefined()
    expect((screen.getByLabelText('Ventas del período') as HTMLSelectElement).value).toBe('todos')
  })
})

// S-102: la columna «Ventas del período» solo existe si algún valor es mayor que 0.
describe('Cartera: columna «Ventas del período»', () => {
  afterEach(() => vi.mocked(api.get).mockResolvedValue({ data: vacia } as never))

  it('se oculta cuando todos los valores de la consulta son 0', async () => {
    conFilas('0.00')
    montar()
    await screen.findByText('Ana Pérez')
    expect(screen.queryByRole('columnheader', { name: 'Ventas del período' })).toBeNull()
  })

  it('reaparece si algún valor es mayor que 0', async () => {
    conFilas('50000.00')
    montar()
    await screen.findByText('Ana Pérez')
    expect(screen.getByRole('columnheader', { name: 'Ventas del período' })).toBeTruthy()
  })

  it('se decide con el total del servidor: una página sin ventas del período no la esconde si otras páginas sí tienen', async () => {
    vi.mocked(api.get).mockResolvedValue({ data: { ...vacia, data: [fila('0.00')], total: 40, totales: { cartera_total: '100.00', vencido_total: '0.00', clientes_con_saldo: 1, clientes_vencidos: 0, saldo_a_favor: '0.00', antiguedad: {}, ventas_periodo_total: '50000.00' } } } as never)
    montar()
    await screen.findByText('Ana Pérez')
    expect(screen.getByRole('columnheader', { name: 'Ventas del período' })).toBeTruthy()
  })
})

// S-124 / S-102: el scroll vive solo en la tabla, con el encabezado fijo y la paginación siempre visible.
describe('Cartera: scroll solo en la tabla', () => {
  afterEach(() => vi.mocked(api.get).mockResolvedValue({ data: vacia } as never))

  it('la página es de alto fijo y la tabla va en un contenedor con scroll (sticky), con la paginación fuera de él', async () => {
    conFilas('0.00')
    const { container } = montar()
    await screen.findByText('Ana Pérez')
    const pagina = container.querySelector('.pagina-cartera') as HTMLElement
    expect(pagina.className).toContain('pagina-tabla-fija')
    const caja = container.querySelector('.tabla-viva.llena') as HTMLElement
    expect(caja.getAttribute('role')).toBe('region')
    expect(caja.querySelector('table.tabla-cartera')).toBeTruthy()
    expect(container.querySelector('.tarjeta-tabla')?.contains(caja)).toBe(true)
    expect(caja.querySelector('.paginacion, nav')).toBeNull()
  })

  it('el CSS fija el alto de la página, deja el scroll en la tabla y pega el encabezado (sticky, fondo sólido)', () => {
    expect(css).toMatch(/\.pagina-tabla-fija \{\r?\n\s*display: flex;\r?\n\s*flex-direction: column;\r?\n\s*min-height: 0;/)
    expect(css).toMatch(/\.marco \.contenido > \.pagina-tabla-fija \{ flex: 1 1 0; \}/)
    expect(css).toMatch(/\.tabla-viva\.llena \{ max-height: none; overflow: auto; \}/)
    expect(css).toMatch(/\.tabla-viva thead th \{\n\s*position: sticky; top: 0;/)
    expect(css).toMatch(/thead th \{\n\s*background: var\(--encabezado-tabla\);/)
    expect(css).toMatch(/\.tabla-cartera td\.col-numero[^{]*\{[^}]*tabular-nums/)
  })
})
