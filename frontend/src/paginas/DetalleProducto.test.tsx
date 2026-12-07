import { readFileSync } from 'node:fs'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// S-118 / RF-02: detalle de solo lectura de un producto de Agotados y mínimos. Se pide al abrir y trae el costo
// solo si el backend lo manda (S-71); si es de un universal muestra el desglose por referencia.
const get = vi.hoisted(() => vi.fn())
vi.mock('../api/cliente', async (original) => {
  const real = await original<typeof import('../api/cliente')>()
  return { ...real, api: { ...real.api, get } }
})
vi.mock('../auth/AuthProvider', () => ({ useAuth: () => ({ tieneRol: () => true, usuario: { rol: 'logistica' } }) }))

import Agotados from './Agotados'

const pagina = (data: unknown[]) => ({ data, meta: { current_page: 1, last_page: 1, per_page: 50, total: data.length } })
const agotada = {
  id: 7, codigo_referencia: 'ARR-7', descripcion: 'ARRANQUE 12V', proveedor: { id: 1, nombre: 'Prov Uno' }, categoria: { id: 1, nombre: 'Arranques' },
  calidad: 'fino', existencia: 0, codigo_universal: null, universal_existencia: null,
}
const detalleRef = {
  id: 7, codigo_referencia: 'ARR-7', descripcion: 'ARRANQUE 12V', calidad: 'fino', precio_venta: '250000.00', iva_venta_porcentaje: '19.00', existencia: 0,
  stock_minimo: 3, minimo_efectivo: 3, minimo_origen: 'personalizado', codigo_universal_id: null,
  proveedor: { id: 1, nombre: 'Prov Uno' }, categoria: { id: 1, nombre: 'Arranques' },
  ultimo_costo: { valor: '120000.00', ingreso_id: 5, tipo: 'factura', numero_documento: 'F-1' },
}

function abrir() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(<QueryClientProvider client={qc}><MemoryRouter initialEntries={['/agotados']}><Agotados /></MemoryRouter></QueryClientProvider>)
}
const pedidos = (url: string) => get.mock.calls.filter((c) => c[0] === url)

beforeEach(() => {
  get.mockReset()
  get.mockImplementation(async (url: string) => {
    if (url === '/reportes/agotados') return { data: pagina([agotada]) }
    if (url === '/reportes/bajo-minimo') return { data: pagina([]) }
    if (url === '/referencias/7') return { data: detalleRef }
    return { data: [] }
  })
})

describe('Detalle de un producto (S-118)', () => {
  it('el detalle no se pide con la lista: solo al abrir la fila', async () => {
    abrir()
    await screen.findByText('ARR-7')
    expect(pedidos('/referencias/7')).toHaveLength(0)
    await userEvent.setup().click(screen.getByRole('button', { name: 'Ver el detalle de ARR-7' }))
    await screen.findByRole('dialog')
    await waitFor(() => expect(pedidos('/referencias/7')).toHaveLength(1))
    expect(pedidos('/referencias/7')[0][1].params).toEqual({ con_costo: 1 })
  })

  it('muestra código y descripción en el título, y proveedor, categoría, calidad, existencia, mínimo, precio con IVA y costo', async () => {
    abrir()
    await screen.findByText('ARR-7')
    await userEvent.setup().click(screen.getByRole('button', { name: 'Ver el detalle de ARR-7' }))
    const d = await screen.findByRole('dialog')
    expect(await within(d).findByText('Prov Uno')).toBeTruthy()
    expect(within(d).getByRole('heading', { name: 'ARR-7' })).toBeTruthy()
    expect(within(d).getByText('ARRANQUE 12V')).toBeTruthy()
    for (const t of ['Proveedor', 'Categoría', 'Calidad', 'Existencia', 'Stock mínimo', 'Precio de venta (IVA incluido)', 'Costo (último de compra, sin IVA)']) {
      expect(within(d).getByText(t)).toBeTruthy()
    }
    expect(within(d).getByText('Arranques')).toBeTruthy()
    expect(within(d).getByText(/250\.000/)).toBeTruthy()
    expect(within(d).getByText(/120\.000/)).toBeTruthy()
  })

  it('sin costo en la respuesta (sin permiso) no aparece la fila de costo', async () => {
    get.mockImplementation(async (url: string) => {
      if (url === '/reportes/agotados') return { data: pagina([agotada]) }
      if (url === '/referencias/7') {
        const sinCosto: Record<string, unknown> = { ...detalleRef }
        delete sinCosto.ultimo_costo
        return { data: sinCosto }
      }
      return { data: [] }
    })
    abrir()
    await screen.findByText('ARR-7')
    await userEvent.setup().click(screen.getByRole('button', { name: 'Ver el detalle de ARR-7' }))
    const d = await screen.findByRole('dialog')
    await within(d).findByText('Prov Uno')
    expect(within(d).queryByText(/Costo/)).toBeNull()
  })

  it('una referencia de un universal muestra el desglose por referencia con su existencia', async () => {
    get.mockImplementation(async (url: string) => {
      if (url === '/reportes/agotados') return { data: pagina([{ ...agotada, codigo_universal: { id: 4, codigo: 'IM204' }, universal_existencia: 5 }]) }
      if (url === '/referencias/7') return { data: { ...detalleRef, codigo_universal_id: 4, minimo_efectivo: null } }
      if (url === '/codigos-universales/4') {
        return { data: {
          id: 4, codigo: 'IM204', descripcion: 'REGULADOR', stock_minimo: 2, categoria: { id: 1, nombre: 'Reguladores' }, existencia_total: 5,
          referencias: [
            { id: 7, codigo_referencia: 'ARR-7', descripcion: 'x', proveedor: { id: 1, nombre: 'Prov Uno' }, calidad: 'fino', existencia: 0, ultimo_costo: { valor: '120000.00' } },
            { id: 8, codigo_referencia: 'ARR-8', descripcion: 'y', proveedor: { id: 2, nombre: 'Prov Dos' }, calidad: null, existencia: 5, ultimo_costo: null },
          ],
        } }
      }
      return { data: [] }
    })
    abrir()
    await screen.findByText('ARR-7')
    await userEvent.setup().click(screen.getByRole('button', { name: 'Ver el detalle de ARR-7' }))
    const d = await screen.findByRole('dialog')
    expect(await within(d).findByText('Desglose por referencia')).toBeTruthy()
    const tabla = within(d).getByRole('table')
    expect(within(tabla).getByText('ARR-8')).toBeTruthy()
    expect(within(tabla).getByText('Prov Dos')).toBeTruthy()
    expect(within(tabla).getByText('Sin compras confirmadas')).toBeTruthy()
  })

  it('el detalle es de solo lectura: sin guardar ni editar, y se cierra con Cerrar', async () => {
    abrir()
    await screen.findByText('ARR-7')
    const u = userEvent.setup()
    await u.click(screen.getByRole('button', { name: 'Ver el detalle de ARR-7' }))
    const d = await screen.findByRole('dialog')
    expect(within(d).queryByRole('button', { name: /guardar|editar/i })).toBeNull()
    await u.click(within(d).getAllByRole('button', { name: 'Cerrar' }).at(-1) as HTMLElement)
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })
})

describe('RF-02: tabla del desglose en el modal ancho', () => {
  const abrirDesglose = async () => {
    const fila = { descripcion: 'x', ultimo_costo: { valor: '120000.00' } }
    get.mockImplementation(async (url: string) => {
      if (url === '/reportes/agotados') return { data: pagina([agotada]) }
      if (url === '/referencias/7') return { data: { ...detalleRef, codigo_universal_id: 4 } }
      if (url === '/codigos-universales/4') {
        return { data: {
          id: 4, codigo: 'IM204', descripcion: 'REGULADOR', stock_minimo: 2, categoria: null, existencia_total: 5,
          referencias: [
            { ...fila, id: 8, codigo_referencia: 'ARR-8-LARGO', proveedor: { id: 2, nombre: 'Proveedor de nombre muy largo S.A.S.' }, calidad: 'generico', existencia: 5, ultimo_costo: null },
            { ...fila, id: 7, codigo_referencia: 'ARR-7', proveedor: { id: 1, nombre: 'Prov Uno' }, calidad: 'fino', existencia: 0 },
          ],
        } }
      }
      return { data: [] }
    })
    abrir()
    await screen.findByText('ARR-7')
    await userEvent.setup().click(screen.getByRole('button', { name: 'Ver el detalle de ARR-7' }))
    const d = await screen.findByRole('dialog')
    const tabla = await within(d).findByRole('table')
    const filaDe = (codigo: string) => within(tabla).getByText(codigo).closest('tr') as HTMLTableRowElement
    return { d, tabla, filaDe }
  }

  it('usa la variante ancha; el código no se parte y el proveedor conserva el nombre completo en el título', async () => {
    const { d, filaDe } = await abrirDesglose()
    expect(d.classList.contains('detalle-producto-modal')).toBe(true)
    const fila = filaDe('ARR-8-LARGO')
    // `td.col-codigo` es la clase global de «sin partir» (white-space: nowrap).
    expect(fila.cells[0].classList.contains('col-codigo')).toBe(true)
    expect(fila.cells[1].title).toBe('Proveedor de nombre muy largo S.A.S.')
  })

  it('Existencia y Costo van a la derecha, encabezados incluidos; el 0 va en rojo', async () => {
    const { tabla, filaDe } = await abrirDesglose()
    for (const nombre of ['Existencia', 'Costo']) {
      expect(within(tabla).getByRole('columnheader', { name: nombre }).classList.contains('col-numero')).toBe(true)
    }
    const cero = filaDe('ARR-7')
    expect(cero.cells[3].classList.contains('col-numero')).toBe(true)
    expect(cero.cells[4].classList.contains('col-numero')).toBe(true)
    expect(cero.cells[3].classList.contains('agotado')).toBe(true)
    expect(filaDe('ARR-8-LARGO').cells[3].classList.contains('agotado')).toBe(false)
  })

  it('resalta solo la referencia que abrió el modal', async () => {
    const { filaDe } = await abrirDesglose()
    expect(filaDe('ARR-7').classList.contains('resaltada')).toBe(true)
    expect(filaDe('ARR-8-LARGO').classList.contains('resaltada')).toBe(false)
  })

  it('solo «Fino» lleva insignia; «Genérico» es texto tenue', async () => {
    const { filaDe } = await abrirDesglose()
    expect(filaDe('ARR-7').cells[2].querySelector('.chip')?.textContent).toBe('Fino')
    expect(filaDe('ARR-8-LARGO').cells[2].querySelector('.chip')).toBeNull()
    expect(filaDe('ARR-8-LARGO').cells[2].querySelector('.calidad-tenue')?.textContent).toBe('Genérico')
  })
})

const css = readFileSync('src/paginas/detalleProducto.css', 'utf8').split(/\r?\n/)
// Reglas fuera de @media (sin sangría) cuyo selector es exactamente ese.
const regla = (sel: string) => css.filter((l) => l.startsWith(sel + ' {')).join(' ')

describe('RF-02: scroll solo en la tabla del desglose', () => {
  const abrirModal = async (universal: boolean) => {
    get.mockImplementation(async (url: string) => {
      if (url === '/reportes/agotados') return { data: pagina([agotada]) }
      if (url === '/referencias/7') return { data: { ...detalleRef, codigo_universal_id: universal ? 4 : null } }
      if (url === '/codigos-universales/4') {
        return { data: {
          id: 4, codigo: 'IM204', descripcion: 'REGULADOR', stock_minimo: 2, categoria: null, existencia_total: 12,
          referencias: Array.from({ length: 13 }, (_, i) => ({
            id: i === 12 ? 7 : 100 + i, codigo_referencia: i === 12 ? 'ARR-7' : `OTRA-${i}`, descripcion: 'x',
            proveedor: { id: 1, nombre: 'Prov Uno' }, calidad: null, existencia: i === 12 ? 0 : 1,
          })),
        } }
      }
      return { data: [] }
    })
    abrir()
    await screen.findByText('ARR-7')
    await userEvent.setup().click(screen.getByRole('button', { name: 'Ver el detalle de ARR-7' }))
    const d = await screen.findByRole('dialog')
    await within(d).findByText('Proveedor', { selector: 'dt' })
    return d
  }

  it('el cuerpo del modal no tiene scroll; la tabla sí, con el encabezado fijo', () => {
    expect(regla('.detalle-producto-modal > .modal-seccion')).toMatch(/min-height:\s*0/)
    expect(regla('.detalle-producto-modal > .modal-seccion')).not.toMatch(/overflow/)
    expect(regla('.detalle-producto-modal .detalle-desglose .tabla-desplazable')).toMatch(/min-height:\s*0;\s*overflow-y:\s*auto/)
    expect(regla('.detalle-producto-modal .detalle-desglose thead th')).toMatch(/position:\s*sticky;\s*top:\s*0/)
    expect(regla('.detalle-producto-modal .detalle-desglose thead th')).toMatch(/background:\s*var\(--encabezado-tabla\)/)
  })

  it('la cuadrícula no repite Código ni Descripción, ni en una referencia ni en un universal', async () => {
    const d = await abrirModal(true)
    const etiquetas = Array.from(d.querySelectorAll('.detalle-producto dt')).map((t) => t.textContent)
    expect(etiquetas).toEqual(['Proveedor', 'Categoría', 'Calidad', 'Existencia', 'Stock mínimo', 'Precio de venta (IVA incluido)', 'Costo (último de compra, sin IVA)'])
  })

  it('al montar el desglose deja a la vista la fila de la referencia que abrió el modal', async () => {
    const original = Element.prototype.scrollIntoView
    const aVista = vi.fn()
    Element.prototype.scrollIntoView = aVista
    try {
      const d = await abrirModal(true)
      await within(d).findByRole('table')
      expect(aVista).toHaveBeenCalledTimes(1)
      expect(aVista).toHaveBeenCalledWith({ block: 'nearest' })
      expect((aVista.mock.contexts[0] as HTMLElement).classList.contains('resaltada')).toBe(true)
    } finally {
      Element.prototype.scrollIntoView = original
    }
  })

  it('un producto sin universal no tiene tabla de desglose', async () => {
    const d = await abrirModal(false)
    expect(within(d).queryByRole('table')).toBeNull()
  })
})
