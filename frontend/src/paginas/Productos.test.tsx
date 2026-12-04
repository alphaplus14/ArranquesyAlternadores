import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AvisosProvider } from '../componentes/Avisos'

// Inventario: sin columna IVA para ningún rol; sin los selectores Orden, Existencia ni Tipo (S-91); la categoría va en la URL y al servidor.
const get = vi.hoisted(() => vi.fn())
const rol = vi.hoisted(() => ({ actual: 'logistica' as 'admin' | 'logistica' | 'mostrador' }))
vi.mock('../api/cliente', async (original) => {
  const real = await original<typeof import('../api/cliente')>()
  return { ...real, api: { ...real.api, get } }
})
vi.mock('../auth/AuthProvider', () => ({
  useAuth: () => ({
    usuario: { rol: rol.actual, id: 1, name: 'Prueba' },
    tieneRol: (r: string) => rol.actual === 'admin' || rol.actual === r,
  }),
}))

import Productos from './Productos'

const referencia = {
  tipo: 'referencia', id: 1, codigo_referencia: 'ARR-12V', descripcion: 'ARRANQUE 12V', precio_venta: '250000.00', iva_venta_porcentaje: '19.00',
  existencia: 3, activo: true, calidad: null, proveedor_id: 1, categoria_id: 2, codigo_universal_id: null,
  proveedor: { id: 1, nombre: 'Aurora' }, categoria: { id: 2, nombre: 'Arranque' },
}
const pagina = (data: unknown[]) => ({ data: { data, current_page: 1, last_page: 1, per_page: 100, total: data.length, from: 1, to: data.length } })

// jsdom no mide ni tiene ResizeObserver: ancho 0 = modo completo; la lista virtual pinta sus primeras filas.
class ResizeObserverFalso { observe() {} unobserve() {} disconnect() {} }
vi.stubGlobal('ResizeObserver', ResizeObserverFalso)

beforeEach(() => {
  rol.actual = 'logistica'
  get.mockReset()
  get.mockImplementation(async (url: string) => {
    if (url === '/inventario') return pagina([referencia])
    if (url === '/inventario/resumen') return { data: { referencias: 1, unidades: 3, agotados: 0 } }
    if (url === '/categorias') return { data: [{ id: 2, nombre: 'Arranque', admite_codigo_universal: false }, { id: 3, nombre: 'Alternador', admite_codigo_universal: false }] }
    return { data: [] }
  })
  localStorage.clear()
})

function montar(url = '/') {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(<MemoryRouter initialEntries={[url]}><QueryClientProvider client={qc}><Productos /></QueryClientProvider></MemoryRouter>)
}
const llamadas = () => get.mock.calls.filter(([u]) => u === '/inventario')
/** Elige una categoría en el filtro (combobox): abre la lista y pulsa la opción. */
async function elegirCategoria(u: ReturnType<typeof userEvent.setup>, nombre: string) {
  await u.click(screen.getByRole('combobox', { name: 'Categoría' }))
  await u.click(await screen.findByRole('option', { name: nombre }))
}
const llamadasResumen = () => get.mock.calls.filter(([u]) => u === '/inventario/resumen')
/** Texto de la barra compacta del Resumen (cerrado). */
const barra = () => screen.getByRole('button', { name: /^Resumen/ }).textContent?.replace(/\s+/g, ' ') ?? ''

describe('Inventario: sin columna IVA', () => {
  it.each(['admin', 'logistica', 'mostrador'] as const)('%s no ve la columna IVA', async (r) => {
    rol.actual = r
    montar()
    await screen.findByText('ARR-12V')
    const tabla = screen.getByRole('table', { name: 'Productos' })
    expect(within(tabla).queryByRole('columnheader', { name: 'IVA' })).toBeNull()
    // La categoría no es columna; sigue en el filtro de la barra.
    expect(within(tabla).queryByRole('columnheader', { name: 'Categoría' })).toBeNull()
    expect(screen.getByLabelText('Categoría')).toBeTruthy()
    expect(within(tabla).queryByText('19 %')).toBeNull()
  })
})

describe('Inventario: filtros (S-91: sin Orden, Existencia ni Tipo)', () => {
  it.each(['admin', 'logistica', 'mostrador'] as const)('%s no ve los selectores Orden, Existencia ni Tipo', async (r) => {
    rol.actual = r
    montar()
    await screen.findByText('ARR-12V')
    expect(screen.queryByLabelText('Orden')).toBeNull()
    expect(screen.queryByLabelText('Existencia')).toBeNull()
    expect(screen.queryByLabelText('Tipo')).toBeNull()
    expect(screen.queryByRole('option', { name: /Más recientemente editados/ })).toBeNull()
    expect(screen.queryByRole('option', { name: /Sin existencia/ })).toBeNull()
    expect(screen.queryByRole('option', { name: /Códigos universales/ })).toBeNull()
    // Quedan la categoría y el proveedor.
    expect(screen.getByLabelText('Categoría')).toBeTruthy()
    expect(screen.getByLabelText('Proveedor')).toBeTruthy()
  })

  it('por defecto la consulta no envía orden, existencia, tipo ni categoría', async () => {
    montar()
    await screen.findByText('ARR-12V')
    const p = llamadas()[0][1].params
    expect(p.orden).toBeUndefined()
    expect(p.con_existencia).toBeUndefined()
    expect(p.tipo).toBeUndefined()
    expect(p.categoria_id).toBeUndefined()
  })

  it('una URL vieja con ?orden=editados&existencia=sin&tipo=universales carga sin errores y sin aplicar esos filtros; la categoría sí', async () => {
    montar('/?orden=editados&existencia=sin&tipo=universales&categoria=3')
    await screen.findByText('ARR-12V')
    expect(screen.queryByRole('alert')).toBeNull()
    for (const [, opciones] of llamadas()) {
      expect(opciones.params.orden).toBeUndefined()
      expect(opciones.params.con_existencia).toBeUndefined()
      expect(opciones.params.tipo).toBeUndefined()
    }
    expect(llamadas()[0][1].params).toMatchObject({ categoria_id: '3' })
  })

  it('elegir una categoría vuelve a consultar con ella', async () => {
    montar()
    await screen.findByText('ARR-12V')
    await elegirCategoria(userEvent.setup(), 'Alternador')
    await waitFor(() => expect(llamadas().at(-1)![1].params).toMatchObject({ categoria_id: '3' }))
  })

  it('logística ve «Inactivos», «Nuevo universal» y «Nueva referencia»; el mostrador, la misma barra sin esos controles', async () => {
    montar()
    await screen.findByText('ARR-12V')
    expect(screen.getByRole('button', { name: 'Nueva referencia' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Nuevo universal' })).toBeTruthy()
    expect(screen.getByLabelText(/Ver referencias inactivas/)).toBeTruthy()
    expect(screen.getByText('Inactivos')).toBeTruthy()
    expect(screen.queryByText('Ver inactivas')).toBeNull()
  })

  it('el mostrador no tiene los botones de gestión', async () => {
    rol.actual = 'mostrador'
    montar()
    await screen.findByText('ARR-12V')
    expect(screen.queryByRole('button', { name: 'Nueva referencia' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Nuevo universal' })).toBeNull()
    expect(screen.queryByLabelText(/Ver referencias inactivas/)).toBeNull()
    expect(screen.getByLabelText('Categoría')).toBeTruthy()
  })

  it('limpiar la búsqueda quita también la categoría', async () => {
    montar('/?categoria=3')
    await screen.findByText('ARR-12V')
    await waitFor(() => expect((screen.getByLabelText('Categoría') as HTMLInputElement).value).toBe('Alternador'))
    const u = userEvent.setup()
    await u.type(screen.getByLabelText('Escanear o buscar productos'), 'ab')
    await u.click(await screen.findByRole('button', { name: 'Limpiar la búsqueda' }))
    await waitFor(() => expect((screen.getByLabelText('Categoría') as HTMLInputElement).value).toBe(''))
  })

  it('una categoría no numérica de la URL no se envía', async () => {
    montar('/?categoria=abc')
    await screen.findByText('ARR-12V')
    expect(llamadas()[0][1].params.categoria_id).toBeUndefined()
  })

  it('al localizar un código con éxito se limpia la categoría que lo ocultaría', async () => {
    get.mockImplementation(async (url: string) => {
      if (url === '/inventario') return pagina([referencia])
      if (url === '/inventario/resumen') return { data: { referencias: 1, unidades: 3, agotados: 0 } }
      if (url === '/buscar') return { data: { unidad: null, referencias: [referencia] } }
      if (url === '/categorias') return { data: [{ id: 3, nombre: 'Alternador', admite_codigo_universal: false }] }
      return { data: [] }
    })
    montar('/?categoria=3')
    await screen.findByText('ARR-12V')
    const u = userEvent.setup()
    await u.type(screen.getByLabelText('Escanear o buscar productos'), 'ARR-12V{Enter}')
    await waitFor(() => expect((screen.getByLabelText('Categoría') as HTMLInputElement).value).toBe(''))
  })

  it('al localizar un código se limpia también el universal de la URL (S-91: ya no hay orden)', async () => {
    get.mockImplementation(async (url: string) => {
      if (url === '/inventario') return pagina([referencia])
      if (url === '/buscar') return { data: { unidad: null, referencias: [referencia] } }
      return { data: [] }
    })
    montar('/?universal=7')
    await screen.findByText('ARR-12V')
    expect(llamadas().at(-1)?.[1].params).toMatchObject({ universal_id: '7' })
    const u = userEvent.setup()
    await u.type(screen.getByLabelText('Escanear o buscar productos'), 'ARR-12V{Enter}')
    await waitFor(() => {
      const p = llamadas().at(-1)?.[1].params
      expect(p.universal_id).toBeUndefined()
    })
  })

  it('al localizar un código se limpia también el universal de la URL (S-91: ya no hay orden)', async () => {
    get.mockImplementation(async (url: string) => {
      if (url === '/inventario') return pagina([referencia])
      if (url === '/buscar') return { data: { unidad: null, referencias: [referencia] } }
      return { data: [] }
    })
    montar('/?universal=7')
    await screen.findByText('ARR-12V')
    expect(llamadas().at(-1)?.[1].params).toMatchObject({ universal_id: '7' })
    const u = userEvent.setup()
    await u.type(screen.getByLabelText('Escanear o buscar productos'), 'ARR-12V{Enter}')
    await waitFor(() => {
      const p = llamadas().at(-1)?.[1].params
      expect(p.universal_id).toBeUndefined()
    })
  })

  it('si el listado falla muestra el aviso con Reintentar', async () => {
    get.mockImplementation(async (url: string) => {
      if (url === '/inventario') throw new Error('Sin conexión')
      return { data: [] }
    })
    montar()
    const aviso = await screen.findByRole('alert')
    expect(within(aviso).getByRole('button', { name: 'Reintentar' })).toBeTruthy()
  })
})

describe('Inventario: resumen con unidades (S-121)', () => {
  it('la barra muestra «registros · unidades», «Pág.» y «agotados» (singular cuando es 1)', async () => {
    montar()
    await screen.findByText('ARR-12V')
    await waitFor(() => expect(barra()).toContain('1 registro · 3 unidades'))
    expect(barra()).toContain('0 agotados')
    expect(barra()).toContain('Pág. 1/1')
  })

  it('plural y separador de miles es-CO; «agotados» en rojo cuando hay', async () => {
    get.mockImplementation(async (url: string) => {
      if (url === '/inventario') return pagina([referencia, { ...referencia, id: 2, codigo_referencia: 'ARR-24V' }])
      if (url === '/inventario/resumen') return { data: { referencias: 2, unidades: 1234, agotados: 1 } }
      return { data: [] }
    })
    montar()
    await screen.findByText('ARR-24V')
    await waitFor(() => expect(barra()).toContain('2 registros · 1.234 unidades'))
    expect(barra()).toContain('1 agotado')
    expect(barra()).not.toContain('1 agotados')
    expect(document.querySelector('.resumen-agotados')).not.toBeNull()

    get.mockImplementation(async (url: string) => (url === '/inventario/resumen' ? { data: { referencias: 1, unidades: 1, agotados: 0 } } : url === '/inventario' ? pagina([referencia]) : { data: [] }))
  })

  it('una unidad en singular', async () => {
    get.mockImplementation(async (url: string) => {
      if (url === '/inventario') return pagina([referencia])
      if (url === '/inventario/resumen') return { data: { referencias: 1, unidades: 1, agotados: 0 } }
      return { data: [] }
    })
    montar()
    await screen.findByText('ARR-12V')
    await waitFor(() => expect(barra()).toContain('1 registro · 1 unidad'))
  })

  it('mientras llega el resumen muestra «—» (sin números inventados)', async () => {
    get.mockImplementation((url: string) => (url === '/inventario/resumen' ? new Promise(() => {}) : Promise.resolve(url === '/inventario' ? pagina([referencia]) : { data: [] })))
    montar()
    await screen.findByText('ARR-12V')
    expect(barra()).toContain('1 registro · — unidades')
    expect(barra()).toContain('— agotados')
  })

  it('el resumen se pide con los mismos filtros que la lista y cambia al filtrar por categoría', async () => {
    get.mockImplementation(async (url: string, opciones?: { params?: { categoria_id?: string } }) => {
      if (url === '/inventario') return pagina([referencia])
      if (url === '/inventario/resumen') return { data: opciones?.params?.categoria_id === '3' ? { referencias: 4, unidades: 12, agotados: 2 } : { referencias: 1, unidades: 3, agotados: 0 } }
      if (url === '/categorias') return { data: [{ id: 3, nombre: 'Alternador', admite_codigo_universal: false }] }
      return { data: [] }
    })
    montar()
    await screen.findByText('ARR-12V')
    await waitFor(() => expect(barra()).toContain('1 registro · 3 unidades'))
    expect(llamadasResumen()[0][1].params.categoria_id).toBeUndefined()

    await elegirCategoria(userEvent.setup(), 'Alternador')
    await waitFor(() => expect(barra()).toContain('12 unidades'))
    expect(barra()).toContain('2 agotados')
    expect(llamadasResumen().at(-1)![1].params).toMatchObject({ categoria_id: '3' })
  })

  it('«Inactivos» y el texto de búsqueda viajan también al resumen', async () => {
    montar()
    await screen.findByText('ARR-12V')
    const u = userEvent.setup()
    await u.click(screen.getByLabelText(/Ver referencias inactivas/))
    await waitFor(() => expect(llamadasResumen().at(-1)![1].params).toMatchObject({ inactivas: 1 }))
    await u.type(screen.getByLabelText('Escanear o buscar productos'), 'ARR')
    await waitFor(() => expect(llamadasResumen().at(-1)![1].params).toMatchObject({ inactivas: 1, q: 'ARR' }))
  })

  it('abierto, ninguna tarjeta lleva pie (ni «en N registros», ni «de N referencias», ni «Esperando un código»), «Unidades» dice solo eso y el valor se anuncia completo', async () => {
    localStorage.setItem('productos-resumen', '1')
    get.mockImplementation(async (url: string) => {
      if (url === '/inventario') return pagina([referencia])
      if (url === '/inventario/resumen') return { data: { referencias: 5, unidades: 45, agotados: 2 } }
      return { data: [] }
    })
    montar()
    await screen.findByText('ARR-12V')
    const unidades = (await screen.findByText('Unidades', { selector: '[aria-hidden="true"]' })).closest('article') as HTMLElement
    // El lector de pantalla oye «Unidades en existencia» y «45 unidades en 1 registro»; la tarjeta no tiene pie.
    expect(within(unidades).getByText('Unidades en existencia').className).toContain('solo-lector')
    await waitFor(() => expect(within(unidades).getByText('45 unidades en 1 registro').className).toContain('solo-lector'))
    expect(unidades.querySelector('.medida-pie')).toBeNull()
    expect(unidades.querySelector('.medida-etiqueta')?.getAttribute('title')).toBe('Unidades en existencia')
    const agotados = screen.getByText('Agotados').closest('article') as HTMLElement
    expect(agotados.querySelector('.medida-pie')).toBeNull()
    expect(screen.queryByText(/de 5 referencias/)).toBeNull()
    expect(screen.queryByText('Esperando un código')).toBeNull()
    expect(screen.queryByText(/Agotados en esta página/)).toBeNull()
    // Orden: Registros, Unidades, Agotados, Página, Última lectura (solo se cuenta lo visible).
    const etiquetas = [...document.querySelectorAll('.medidas .medida-etiqueta')].map((e) => e.querySelector('[aria-hidden="true"]')?.textContent ?? e.textContent)
    expect(etiquetas).toEqual(['Registros', 'Unidades', 'Agotados', 'Página', 'Última lectura'])
    // Ninguna tarjeta lleva pie.
    expect(document.querySelectorAll('.medidas .medida-pie')).toHaveLength(0)
  })

  it('el mostrador también ve las unidades', async () => {
    rol.actual = 'mostrador'
    montar()
    await screen.findByText('ARR-12V')
    await waitFor(() => expect(barra()).toContain('1 registro · 3 unidades'))
  })
})

// Doble clic en una fila: historial de movimientos de esa referencia (Movimientos → Por producto, S-87).
function Destino() { const l = useLocation(); return <p data-testid="destino">{l.pathname}{l.search}</p> }
function montarConRutas(url = '/') {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <MemoryRouter initialEntries={[url]}>
      <QueryClientProvider client={qc}>
        <Routes>
          <Route path="/logistica/ajustes" element={<Destino />} />
          <Route path="*" element={<Productos />} />
        </Routes>
      </QueryClientProvider>
    </MemoryRouter>,
  )
}

describe('Inventario: doble clic abre los movimientos de la referencia', () => {
  it('abre Movimientos → Por producto con la referencia de la fila, también con filtros activos', async () => {
    montarConRutas('/?categoria=2')
    const u = userEvent.setup()
    const codigo = await screen.findByText('ARR-12V')
    await u.dblClick(codigo)
    const destino = (await screen.findByTestId('destino')).textContent ?? ''
    expect(destino).toContain('/logistica/ajustes')
    expect(destino).toContain('p=producto')
    expect(destino).toContain('referencia=1')
  })

  it('no se dispara sobre los botones de acciones', async () => {
    montarConRutas()
    const u = userEvent.setup()
    await screen.findByText('ARR-12V')
    await u.dblClick(screen.getByRole('button', { name: 'Editar ARR-12V' }))
    expect(screen.queryByTestId('destino')).toBeNull()
  })

  it('el botón «Ver movimientos» hace lo mismo con un clic (táctil y teclado)', async () => {
    montarConRutas()
    const u = userEvent.setup()
    await screen.findByText('ARR-12V')
    await u.click(screen.getByRole('button', { name: 'Ver movimientos de ARR-12V' }))
    expect((await screen.findByTestId('destino')).textContent).toContain('referencia=1')
  })

  it('el segundo clic de la serie no selecciona el texto (mousedown cancelado)', async () => {
    montarConRutas()
    await screen.findByText('ARR-12V')
    const fila = screen.getByText('ARR-12V').closest('[role="row"]') as HTMLElement
    const segundo = new MouseEvent('mousedown', { bubbles: true, cancelable: true, detail: 2 })
    fila.dispatchEvent(segundo)
    expect(segundo.defaultPrevented).toBe(true)
    const primero = new MouseEvent('mousedown', { bubbles: true, cancelable: true, detail: 1 })
    fila.dispatchEvent(primero)
    expect(primero.defaultPrevented).toBe(false)
  })

  it('el mostrador no tiene el atajo ni el botón', async () => {
    rol.actual = 'mostrador'
    montarConRutas()
    const u = userEvent.setup()
    await u.dblClick(await screen.findByText('ARR-12V'))
    expect(screen.queryByTestId('destino')).toBeNull()
    expect(screen.queryByRole('button', { name: /Ver movimientos/ })).toBeNull()
  })
})

// S-124: búsqueda, proveedor, inactivos y página en la URL: al abrir un detalle y volver (o con «atrás») la lista reaparece igual.
function UbicacionActual() { const l = useLocation(); return <p data-testid="ubicacion">{l.pathname}{l.search}</p> }
function montarConUbicacion(url: string) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(<MemoryRouter initialEntries={[url]}><QueryClientProvider client={qc}><Productos /><UbicacionActual /></QueryClientProvider></MemoryRouter>)
}

describe('S-124: Inventario conserva búsqueda, proveedor, inactivos y página en la URL', () => {
  it('al volver con ?q=&proveedor=&inactivos=1&pagina=2 la lista se pide con esos filtros y el campo muestra la búsqueda', async () => {
    montarConUbicacion('/?q=ARR&proveedor=3&inactivos=1&pagina=2')
    await waitFor(() => expect(llamadas().length).toBeGreaterThan(0))
    expect((screen.getByLabelText('Escanear o buscar productos') as HTMLInputElement).value).toBe('ARR')
    expect(llamadas()[0][1].params).toMatchObject({ q: 'ARR', proveedor_id: '3', inactivas: 1, page: 2 })
    expect((screen.getByRole('checkbox', { name: 'Ver referencias inactivas' }) as HTMLInputElement).checked).toBe(true)
    // La página de la URL no se pierde al montar (la búsqueda inicial no cuenta como un cambio de filtros).
    await new Promise((r) => setTimeout(r, 400))
    expect(screen.getByTestId('ubicacion').textContent).toContain('pagina=2')
  })

  it('escribir guarda la búsqueda en la URL (con retardo) y un filtro nuevo vuelve a la primera página', async () => {
    montarConUbicacion('/?pagina=3')
    const campo = await screen.findByLabelText('Escanear o buscar productos')
    await userEvent.setup().type(campo, 'bateria')
    await waitFor(() => expect(screen.getByTestId('ubicacion').textContent).toContain('q=bateria'))
    await waitFor(() => expect(screen.getByTestId('ubicacion').textContent).not.toContain('pagina='))
  })

  it('«Inactivos» se escribe en la URL', async () => {
    montarConUbicacion('/')
    await userEvent.setup().click(await screen.findByRole('checkbox', { name: 'Ver referencias inactivas' }))
    await waitFor(() => expect(screen.getByTestId('ubicacion').textContent).toContain('inactivos=1'))
  })

  it('el mostrador nunca ve inactivas aunque la URL lo pida', async () => {
    rol.actual = 'mostrador'
    montarConUbicacion('/?inactivos=1')
    await waitFor(() => expect(llamadas().length).toBeGreaterThan(0))
    expect(llamadas()[0][1].params.inactivas).toBeUndefined()
  })
})

// S-124 (provisional): «Regresar» en Inventario para Logística y admin.
describe('Inventario: botón «Regresar» (S-124)', () => {
  function UbicacionRegreso() { return <span data-testid="ubicacion">{useLocation().pathname + useLocation().search}</span> }
  function montarRegreso(entradas: string[], indice: number) {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    render(
      <MemoryRouter initialEntries={entradas} initialIndex={indice}>
        <QueryClientProvider client={qc}>
          <Routes>
            <Route path="/productos" element={<><Productos /><UbicacionRegreso /></>} />
            <Route path="*" element={<UbicacionRegreso />} />
          </Routes>
        </QueryClientProvider>
      </MemoryRouter>,
    )
  }
  const boton = () => screen.queryByRole('button', { name: /Regresar/ })

  it('logística y admin lo ven (llegando desde otra pantalla); el mostrador no', async () => {
    for (const r of ['logistica', 'admin', 'mostrador'] as const) {
      rol.actual = r
      montarRegreso(['/logistica/ingresos', '/productos'], 1)
      await screen.findByText('Inventario')
      expect(!!boton()).toBe(r !== 'mostrador')
      cleanup()
    }
  })

  it('sin historial interno (menú, recarga o enlace directo con filtros) no se muestra y no altera la URL', async () => {
    montarRegreso(['/productos?q=IM204'], 0)
    await screen.findByText('Inventario')
    expect(boton()).toBeNull()
    expect(screen.getByTestId('ubicacion').textContent).toBe('/productos?q=IM204')
  })

  it('no ocupa fila propia: comparte contenedor con la franja «Resumen»', async () => {
    montarRegreso(['/logistica/ingresos', '/productos'], 1)
    const b = await screen.findByRole('button', { name: /Regresar/ })
    const fila = b.parentElement as HTMLElement
    expect(fila.className).toContain('resumen-fila')
    expect(fila.querySelector('.resumen')).toBeTruthy()
  })

  it('con historial interno vuelve atrás (a la pantalla de la que venía, con su búsqueda)', async () => {
    montarRegreso(['/logistica/ingresos?q=abc', '/productos?q=IM204'], 1)
    await userEvent.click(await screen.findByRole('button', { name: /Regresar/ }))
    expect(screen.getByTestId('ubicacion').textContent).toBe('/logistica/ingresos?q=abc')
  })
})

/* ───────────── S-158: el resultado de una lectura va al centro de alertas (S-128: solo el «ok» se va solo) ───────────── */

function montarConCentro() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(<MemoryRouter><QueryClientProvider client={qc}><AvisosProvider><Productos /></AvisosProvider></QueryClientProvider></MemoryRouter>)
}
const centro = () => document.querySelector('[data-centro-alertas]') as HTMLElement
const campoLector = () => screen.getByLabelText('Escanear o buscar productos') as HTMLInputElement
/** `/buscar`: «X1» es una unidad vendida de ARR-12V; «ARR-12V» la encuentra; cualquier otro código no está en el catálogo. */
function servirBusqueda() {
  get.mockImplementation(async (url: string, opciones?: { params?: { q?: string } }) => {
    if (url === '/inventario') return pagina([referencia])
    if (url === '/buscar') {
      const q = opciones?.params?.q
      if (q === 'X1') return { data: { unidad: { codigo_barras: 'X1', estado: 'vendida', referencia }, referencias: [] } }
      return { data: { unidad: null, referencias: q === 'ARR-12V' ? [referencia] : [] } }
    }
    return { data: [] }
  })
}

describe('S-158: Inventario manda el resultado de la lectura al centro de alertas (S-128: solo el «ok» se va solo)', () => {
  beforeEach(() => {
    sessionStorage.clear()
    // Panel a la vista: una alerta temporal solo cuenta mientras se ve.
    sessionStorage.setItem('centro-alertas-abierto', '1')
    vi.useFakeTimers({ shouldAdvanceTime: true })
    servirBusqueda()
  })
  afterEach(() => { vi.useRealTimers() })
  const usuario = () => userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
  /** Una lectura nueva en el campo único (lo vacía primero, como el próximo escaneo que reemplaza lo seleccionado). */
  async function leer(codigo: string) {
    const u = usuario()
    await u.clear(campoLector())
    await u.type(campoLector(), `${codigo}{Enter}`)
  }
  const pasar = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms) })

  it('S-158: una lectura encontrada deja un «ok» temporal en el centro que se va solo a los 5 s', async () => {
    montarConCentro()
    await screen.findByText('ARR-12V')
    await leer('ARR-12V')
    await waitFor(() => expect(centro().textContent).toMatch(/(Escaneado|Digitado) · ARR-12V · ARRANQUE 12V · Aurora · existencia 3/))
    const alerta = centro().querySelector('.alerta.ok') as HTMLElement
    expect(alerta.classList.contains('temporal')).toBe(true)
    expect(document.querySelector('.tarjeta-tabla .aviso')).toBeNull()

    await pasar(5100)
    expect(centro().querySelector('.alerta.ok')).toBeNull()
  })

  it('S-158: «Sin resultados» es un error persistente que sigue en el centro a los 60 s, hasta la siguiente lectura, que lo reemplaza', async () => {
    montarConCentro()
    await screen.findByText('ARR-12V')
    await leer('ZZ-999')
    const texto = await screen.findByText('Sin resultados para ZZ-999.')
    expect(texto.closest('[data-centro-alertas]')).toBe(centro())
    expect(document.querySelector('.tarjeta-tabla .aviso')).toBeNull()
    const alerta = centro().querySelector('.alerta.error') as HTMLElement
    expect(alerta.classList.contains('temporal')).toBe(false)

    await pasar(60_000)
    expect(centro().querySelector('.alerta.error')?.textContent).toContain('Sin resultados para ZZ-999.')

    await leer('ARR-12V')
    await waitFor(() => expect(centro().querySelector('.alerta.ok')?.textContent).toMatch(/(Escaneado|Digitado) · ARR-12V/))
    expect(centro().querySelector('.alerta.error')).toBeNull()
  })

  it('S-158: «Unidad vendida» es una atención persistente que sigue en el centro a los 60 s, hasta la siguiente lectura, que la reemplaza', async () => {
    montarConCentro()
    await screen.findByText('ARR-12V')
    await leer('X1')
    await waitFor(() => expect(centro().querySelector('.alerta.atencion')?.textContent).toMatch(/Unidad vendida · (Escaneado|Digitado) · X1 → ARR-12V/))
    expect(centro().querySelector('.alerta.atencion')?.classList.contains('temporal')).toBe(false)

    await pasar(60_000)
    expect(centro().querySelector('.alerta.atencion')?.textContent).toMatch(/Unidad vendida/)

    await leer('ARR-12V')
    await waitFor(() => expect(centro().querySelector('.alerta.ok')?.textContent).toMatch(/(Escaneado|Digitado) · ARR-12V/))
    expect(centro().querySelector('.alerta.atencion')).toBeNull()
  })
})
