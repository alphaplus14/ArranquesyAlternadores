import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { readFileSync } from 'node:fs'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// RF-06 / RF-07 / RF-11 / RF-12 / S-152 / S-153: la venta abierta agrupa las unidades iguales en una fila con Cantidad.
const get = vi.hoisted(() => vi.fn())
const post = vi.hoisted(() => vi.fn())
const mostrar = vi.hoisted(() => vi.fn())
vi.mock('../../api/cliente', async (original) => {
  const real = await original<typeof import('../../api/cliente')>()
  return { ...real, api: { ...real.api, get, post } }
})
vi.mock('../../auth/AuthProvider', () => ({
  useAuth: () => ({ usuario: { id: 2, name: 'Caja', rol: 'mostrador' }, tieneRol: (...r: string[]) => r.includes('mostrador') }),
}))
vi.mock('../../componentes/Avisos', () => ({ useAviso: () => ({ mostrar, limpiar: vi.fn() }), useAvisoTexto: () => vi.fn() }))

import Venta from './Venta'

const TIMEOUT = { timeout: 5000 }
const ref = (id: number, codigo: string, descripcion: string) => ({ id, codigo_referencia: codigo, descripcion, calidad: null, proveedor: { id: 1, nombre: 'Prov' } })
const REFS: Record<string, ReturnType<typeof ref>> = { A: ref(1, 'RN-4410', 'REGULADOR MAZDA 3'), B: ref(2, 'RN-5520', 'ALTERNADOR CHEVROLET') }

const item = (id: number, r: 'A' | 'B', hora: string, extra: Record<string, unknown> = {}) => ({
  id, precio_unitario: '100000.00', iva_porcentaje: '19.00', metodo_captura: 'escaneado', origen_codigo: null, created_at: `2026-12-10T${hora}:00-05:00`,
  usuario: { id: 2, name: 'Caja' }, reverso_id: null,
  unidad: { id: id * 10, codigo_barras: `A80000${id}`, estado: 'vendida', referencia: REFS[r] }, ...extra,
})
const totales = (n: number) => ({ subtotal: '0.00', base_gravada: '0.00', base_sin_iva: '0.00', iva: '0.00', total: `${n * 100000}.00` })
const venta = (items: ReturnType<typeof item>[], reversos: unknown[] = []) => ({
  id: 7, estado: 'abierta', forma_pago: 'contado', cliente: null, factura_contapyme: null, usuario: { id: 2, name: 'Caja' }, created_at: '2026-12-10T09:00:00-05:00',
  cerrada_at: null, vence_el: null, reversos, pagos: [], items, totales: totales(items.filter((i) => !i.reverso_id).length),
})

let actual: ReturnType<typeof venta>
function montar(items: ReturnType<typeof item>[]) {
  actual = venta(items)
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(<MemoryRouter><QueryClientProvider client={qc}><Venta /></QueryClientProvider></MemoryRouter>)
  return userEvent.setup()
}

beforeEach(() => {
  vi.stubGlobal('matchMedia', (q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }))
  get.mockReset(); post.mockReset(); mostrar.mockReset()
  get.mockImplementation(async (url: string, cfg?: { params?: { estado?: string } }) => {
    if (url === '/ventas') {
      const abiertas = [{ id: 7, forma_pago: 'contado', cliente: null, factura_contapyme: null, created_at: actual.created_at, usuario: { id: 2, name: 'Caja' }, items_count: actual.items.length, total: actual.totales.total }]
      return { data: { data: cfg?.params?.estado === 'abierta' ? abiertas : [], current_page: 1, last_page: 1, per_page: 15, total: 0, from: null, to: null } }
    }
    return url === '/ventas/7' ? { data: actual } : { data: [] }
  })
})
afterEach(() => vi.useRealTimers())

const filas = () => [...document.querySelectorAll('tbody tr.fila-grupo')] as HTMLElement[]
const celdas = (f: HTMLElement) => [...f.querySelectorAll('td')].map((c) => c.textContent ?? '')

describe('S-153: filas agrupadas de la venta abierta', () => {
  it('la misma referencia escaneada a las 9:09 y a las 15:40 es UNA fila con Cantidad 2 y su subtotal; el pie cuenta unidades y referencias', async () => {
    montar([item(1, 'A', '09:09'), item(2, 'B', '10:00'), item(3, 'A', '15:40')])
    await screen.findByRole('button', { name: 'Ver las unidades de RN-4410' }, TIMEOUT)
    expect(filas()).toHaveLength(2)
    const a = celdas(filas()[0])
    expect(a[0]).not.toContain('unidades') // la cantidad ya está en su columna
    expect(a[0]).toContain('A800003') // el código de la última unidad escaneada
    expect(a[1]).toContain('RN-4410')
    expect(a[1]).toMatch(/9:09\sa\.\sm\.\s–\s3:40\sp\.\sm\./) // hora del primer y del último escaneo
    expect(a[2]).toBe('2')
    expect(a[4]).toMatch(/200\.000/)
    expect(celdas(filas()[1])[0]).toContain('A800002') // una sola: su propio código
    expect(screen.getByText(/3 unidades · 2 referencias/)).toBeTruthy()
    expect(screen.getAllByRole('columnheader').map((h) => h.textContent)).toEqual(['Código', 'Referencia', 'Cant.', 'Precio unit.IVA incl.', 'Subtotal', 'Acciones'])
    expect(screen.getByRole('columnheader', { name: /Precio unit\./ }).querySelector('small')?.textContent).toBe('IVA incl.') // segunda línea, sin cortes
  })

  it('S-154: Referencia en una línea con title, sin «IVA 19 %» (solo si es otro), «Quitar 1» neutro y «Quitar todas» como icono con aria-label', async () => {
    montar([item(1, 'A', '09:09'), item(3, 'A', '15:40'), item(2, 'B', '10:00', { iva_porcentaje: '5.00' })])
    await screen.findAllByRole('button', { name: 'Quitar todas las unidades' }, TIMEOUT)
    const [a, b] = filas()
    expect(a.querySelector('.ref-linea1')?.getAttribute('title')).toBe('RN-4410 REGULADOR MAZDA 3')
    expect(a.querySelector('.ref-linea2')?.textContent).toContain('Prov')
    expect(a.querySelector('.ref-linea2')?.textContent).toContain('escaneado')
    expect(a.textContent).not.toMatch(/IVA 19/)
    expect(b.textContent).toMatch(/IVA 5 %/) // solo si es distinto de 19 %
    const quitarUno = within(a).getByRole('button', { name: 'Quitar una unidad · RN-4410' })
    expect(quitarUno.textContent).toBe('Quitar 1')
    expect(quitarUno.className).toContain('boton-neutro')
    expect(quitarUno.className).not.toContain('anular') // el rojo es solo de la confirmación
    const todas = within(a).getByRole('button', { name: 'Quitar todas las unidades' })
    expect(todas.getAttribute('title')).toBe('Quitar todas las unidades')
    expect(todas.textContent).toBe('') // solo icono
    expect(within(b).queryByRole('button', { name: 'Quitar todas las unidades' })).toBeNull() // una sola unidad
  })

  it('precios distintos de la misma referencia no se mezclan', async () => {
    montar([item(1, 'A', '09:09'), item(2, 'A', '09:10', { precio_unitario: '90000.00' })])
    await screen.findAllByRole('button', { name: 'Ver las unidades de RN-4410' }, TIMEOUT)
    expect(filas()).toHaveLength(2)
    expect(filas().map((f) => celdas(f)[2])).toEqual(['1', '1'])
  })

  it('expandir muestra cada unidad con su código, «por referencia», hora, usuario y escaneado/digitado, y un Quitar por unidad', async () => {
    const user = montar([item(1, 'A', '09:09'), item(3, 'A', '15:40', { metodo_captura: 'digitado', origen_codigo: 'referencia' })])
    await user.click(await screen.findByRole('button', { name: 'Ver las unidades de RN-4410' }, TIMEOUT))
    const unidades = [...document.querySelectorAll('tbody tr.fila-unidad')] as HTMLElement[]
    expect(unidades).toHaveLength(2)
    expect(unidades[0].textContent).toContain('A800001')
    expect(unidades[0].textContent).toContain('escaneado')
    expect(unidades[0].textContent).toContain('Caja')
    expect(unidades[0].textContent).toMatch(/9:09/)
    expect(unidades[1].textContent).toContain('A800003')
    expect(unidades[1].textContent).toContain('digitado')
    expect(unidades[1].textContent).toContain('por referencia')
    expect(screen.getByRole('button', { name: 'Quitar la unidad A800003' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Ocultar las unidades de RN-4410' }).getAttribute('aria-expanded')).toBe('true')
  })

  it('«−» pide confirmación con código y nombre y quita UNA unidad (la más reciente); sin motivo ni modal', async () => {
    const user = montar([item(1, 'A', '09:09'), item(3, 'A', '15:40')])
    await user.click(await screen.findByRole('button', { name: 'Quitar una unidad · RN-4410' }, TIMEOUT))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.queryByLabelText(/motivo/i)).toBeNull()
    const grupo = screen.getByRole('group', { name: '¿Quitar 1 unidad de RN-4410 REGULADOR MAZDA 3?' })
    // S-155: texto corto; el producto ya está en la misma fila (el nombre completo va en el aria-label).
    expect(grupo.textContent).toContain('¿Quitar 1?')
    expect(grupo.textContent).not.toContain('REGULADOR MAZDA 3')
    expect(post).not.toHaveBeenCalled()
    post.mockResolvedValue({ data: venta([item(1, 'A', '09:09'), item(3, 'A', '15:40', { reverso_id: 9 })]) })
    await user.click(within(grupo).getByRole('button', { name: 'Sí' }))
    await waitFor(() => expect(post).toHaveBeenCalledWith('/ventas/7/quitar-items', { venta_item_ids: [3] }))
    await waitFor(() => expect(mostrar).toHaveBeenCalledWith('ok', 'Ítem quitado'))
  })

  it('«Quitar todas» quita las N unidades en una sola llamada (todas o ninguna)', async () => {
    const user = montar([item(1, 'A', '09:09'), item(3, 'A', '15:40'), item(4, 'A', '16:00')])
    await user.click(within((await screen.findAllByRole('button', { name: 'Quitar todas las unidades' }, TIMEOUT))[0].closest('tr') as HTMLElement).getByRole('button', { name: 'Quitar todas las unidades' }))
    const grupo = screen.getByRole('group', { name: '¿Quitar las 3 unidades de RN-4410 REGULADOR MAZDA 3?' })
    post.mockResolvedValue({ data: venta([]) })
    await user.click(within(grupo).getByRole('button', { name: 'Sí' }))
    await waitFor(() => expect(post).toHaveBeenCalledWith('/ventas/7/quitar-items', { venta_item_ids: [1, 3, 4] }))
    await waitFor(() => expect(mostrar).toHaveBeenCalledWith('ok', '3 ítems quitados'))
  })

  it('S-155: la confirmación vive DENTRO de la celda de Acciones, dice «¿Quitar N?», resalta la fila y no cambia sus celdas', async () => {
    const user = montar([item(1, 'A', '09:09'), item(3, 'A', '15:40'), item(4, 'A', '16:00')])
    await screen.findAllByRole('button', { name: 'Quitar todas las unidades' }, TIMEOUT)
    const fila = filas()[0]
    const antes = fila.querySelectorAll('td').length
    await user.click(within(fila).getByRole('button', { name: 'Quitar todas las unidades' }))
    const grupo = within(fila).getByRole('group', { name: /¿Quitar las 3 unidades/ })
    expect(grupo.closest('td')?.className).toContain('celda-accion') // dentro de la celda de acciones
    expect(grupo.textContent).toContain('¿Quitar 3?')
    expect(within(grupo).getByRole('button', { name: 'Sí' })).toBeTruthy()
    expect(fila.className).toContain('fila-quitando') // fondo rojo suave y borde izquierdo
    expect(fila.querySelectorAll('td').length).toBe(antes) // ninguna columna se corre
    expect([...fila.querySelectorAll('td')].filter((c) => c.contains(grupo))).toHaveLength(1)
    await user.click(within(grupo).getByRole('button', { name: 'No' }))
    expect(fila.className).not.toContain('fila-quitando')
    const css = readFileSync('src/index.css', 'utf8')
    const regla = (sel: string) => { const i = css.indexOf(`${sel} {`); return i < 0 ? 'NO ENCONTRADA' : css.slice(i, css.indexOf('}', i)) }
    expect(regla('.tabla-venta-grupos .quitar-confirmar')).not.toMatch(/position:\s*(absolute|fixed)/) // en el flujo de la tabla
    expect(regla('.tabla-venta-grupos .quitar-confirmar')).not.toMatch(/transform|box-shadow/)
    expect(css).toMatch(/col\.col-acc \{ width: 180px; \}/)
  })

  it('quitar una unidad desde la fila expandida manda solo ese ítem', async () => {
    const user = montar([item(1, 'A', '09:09'), item(3, 'A', '15:40')])
    await user.click(await screen.findByRole('button', { name: 'Ver las unidades de RN-4410' }, TIMEOUT))
    await user.click(screen.getByRole('button', { name: 'Quitar la unidad A800001' }))
    post.mockResolvedValue({ data: venta([item(1, 'A', '09:09', { reverso_id: 9 }), item(3, 'A', '15:40')]) })
    await user.click(screen.getByRole('button', { name: 'Sí' }))
    await waitFor(() => expect(post).toHaveBeenCalledWith('/ventas/7/quitar-items', { venta_item_ids: [1] }))
  })

  it('«No» y Escape cancelan sin llamar al servidor; solo una confirmación a la vez', async () => {
    const user = montar([item(1, 'A', '09:09'), item(2, 'B', '10:00')])
    await user.click(await screen.findByRole('button', { name: 'Quitar · RN-4410' }, TIMEOUT))
    await user.click(screen.getByRole('button', { name: 'No' }))
    expect(screen.queryByRole('group', { name: /¿Quitar/ })).toBeNull()

    await user.click(screen.getByRole('button', { name: 'Quitar · RN-4410' }))
    fireEvent.keyDown(screen.getByRole('group', { name: /¿Quitar/ }), { key: 'Escape' })
    expect(screen.queryByRole('group', { name: /¿Quitar/ })).toBeNull()

    await user.click(screen.getByRole('button', { name: 'Quitar · RN-4410' }))
    await user.click(screen.getByRole('button', { name: 'Quitar · RN-5520' }))
    expect(screen.getAllByRole('group', { name: /¿Quitar/ })).toHaveLength(1)
    expect(screen.getByRole('group', { name: '¿Quitar RN-5520 ALTERNADOR CHEVROLET?' })).toBeTruthy()
    expect(post).not.toHaveBeenCalled()
  })

  it('la confirmación se cancela sola a los 4 s y el foco pasa a «Sí»', async () => {
    const espia = vi.spyOn(globalThis, 'setTimeout')
    const user = montar([item(1, 'A', '09:09')])
    await user.click(await screen.findByRole('button', { name: 'Quitar · RN-4410' }, TIMEOUT))
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Sí' }))
    const llamada = espia.mock.calls.find((c) => c[1] === 4000)
    expect(llamada).toBeTruthy()
    act(() => { (llamada![0] as () => void)() })
    expect(screen.queryByRole('group', { name: /¿Quitar/ })).toBeNull()
    espia.mockRestore()
  })

  it('al escanear otra vez la misma referencia la fila sube de cantidad (1 → 2), se resalta ~1 s y el foco sigue en el campo de escaneo', async () => {
    const user = montar([item(1, 'A', '09:09')])
    await screen.findByRole('button', { name: 'Ver las unidades de RN-4410' }, TIMEOUT)
    expect(celdas(filas()[0])[2]).toBe('1')
    const nuevo = item(2, 'A', '15:40')
    post.mockResolvedValue({ data: {
      venta_id: 7, item: nuevo, items: [nuevo], venta_item_id: 2, metodo_captura: 'digitado', unidad: { id: 20, codigo_barras: 'A800002', estado: 'vendida' },
      referencia: { id: 1, codigo_referencia: 'RN-4410', descripcion: 'REGULADOR MAZDA 3', calidad: null, proveedor: 'Prov', existencia: 3 }, totales: totales(2),
    } })
    const campo = screen.getByLabelText('Etiqueta del local o código del proveedor')
    await user.type(campo, 'A800002{Enter}')
    await waitFor(() => expect(celdas(filas()[0])[2]).toBe('2'), TIMEOUT)
    expect(filas()).toHaveLength(1) // no aparece una fila nueva
    await waitFor(() => expect(filas()[0].className).toContain('fila-resaltada'))
    await waitFor(() => expect(document.activeElement).toBe(campo), TIMEOUT)
    await waitFor(() => expect(filas()[0].className).not.toContain('fila-resaltada'), TIMEOUT) // ~1 s
  })

  it('con 15+ ítems la tabla está dentro de su contenedor con scroll; la ventana no', async () => {
    const muchos = Array.from({ length: 16 }, (_, k) => item(k + 1, k % 2 ? 'A' : 'B', '09:00', { precio_unitario: `${(k + 1) * 1000}.00` }))
    montar(muchos)
    await screen.findAllByRole('button', { name: /Ver las unidades de/ }, TIMEOUT)
    expect(filas()).toHaveLength(16)
    expect(document.querySelector('.tabla-venta-scroll')?.contains(document.querySelector('table.tabla-venta'))).toBe(true)
    expect(document.querySelector('.pagina-venta')).toBeTruthy()
    const css = readFileSync('src/index.css', 'utf8')
    const regla = (sel: string) => css.match(new RegExp(`${sel.replace(/[.[\]>]/g, '\\$&')}\\s*\\{([^}]*)\\}`))?.[1] ?? ''
    expect(regla('.pagina-venta')).toMatch(/height:\s*calc\(100dvh/)
    expect(regla('.pagina-venta')).toMatch(/overflow:\s*hidden/) // la ventana no hace scroll
    expect(regla('.pagina-venta .venta-cuerpo > .tabla-venta-scroll')).toMatch(/overflow:\s*auto/) // la tabla sí
    expect(regla('.tabla-venta thead th')).toMatch(/position:\s*sticky/)
    expect(regla('.pagina-venta .lista-recientes')).toMatch(/overflow-y:\s*auto/)
    // S-154: la tarjeta crece con su contenido hasta el alto disponible (max-height), no con un alto fijo.
    expect(css).toMatch(/@media \(min-width: 900px\) and \(min-height: 601px\) \{\s*\.pagina-venta, \.contenido:has\(> \.franja-caja\) \.pagina-venta \{ height: auto; \}\s*\.pagina-venta \{ max-height: calc\(100dvh/)
    expect(css).toMatch(/\.pagina-venta > \.venta \{ flex: 0 1 auto; align-items: start; \}/)
    expect(css).toMatch(/@media \(max-width: 899px\), \(max-height: 600px\) \{\s*\.pagina-venta \{ height: auto; overflow: visible; \}/)
  })
})
