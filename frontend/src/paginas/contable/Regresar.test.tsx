import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// RF-29 / RF-30 (S-124): el estado de las listas del contable vive en la URL, «Regresar» vuelve a la lista con sus filtros,
// el aviso de salir con un pago sin registrar y la posición de la tabla al volver.
const get = vi.hoisted(() => vi.fn())
const post = vi.hoisted(() => vi.fn())
vi.mock('../../api/cliente', async (original) => {
  const real = await original<typeof import('../../api/cliente')>()
  return { ...real, api: { ...real.api, get, post } }
})
vi.mock('../../auth/AuthProvider', () => ({ useAuth: () => ({ tieneRol: () => true, usuario: { rol: 'contable' } }) }))

import { AvisosProvider } from '../../componentes/Avisos'
import Saldos from './Saldos'
import ProveedorCuenta from './ProveedorCuenta'
import Vencimientos from './Vencimientos'
import { useScrollLista } from '../../hooks/useScrollLista'

const rangos = { al_dia: '0', d1_30: '100000', d31_60: '0', d61_90: '0', mas_90: '0' }
const saldos = {
  data: [{ proveedor: { id: 3, nombre: 'Proveedor Uno', nit: '900', plazo_dias: 30 }, cargos: '100000', abonos: '0', saldo: '100000', a_favor: '0', vencido: '100000', rangos }],
  meta: { current_page: 1, last_page: 1, per_page: 50, total: 1 },
  totales: { cargos: '100000', abonos: '0', saldo: '100000', a_favor: '0', vencido: '100000', rangos, con_saldo: 1 },
}
const cuenta = {
  proveedor: { id: 3, nombre: 'Proveedor Uno', nit: '900' }, saldo: '100000', vencido: '100000', rangos, cargos: '100000', abonos: '0', a_favor: '0',
  documentos: [{ id: 5, fecha: '2026-11-01', vence_el: '2026-11-20', valor: '100000', pendiente: '100000', abonado: '0', dias_vencido: 8, dias_para_vencer: 0, rango: 'd1_30', tipo: 'factura', numero_documento: 'F-100' }],
}
const vencimientos = {
  data: [{ tipo: 'por_pagar', documento_id: 5, documento: 'Factura 100', titular: { id: 3, nombre: 'Proveedor Uno' }, vence_el: '2026-11-20', valor: '100000', abonado: '0', pendiente: '100000', estado: 'vencida', dias_vencido: 8, dias_para_vencer: null }],
  meta: { current_page: 1, last_page: 1, per_page: 50, total: 1 }, aviso_dias: 7,
  totales: { vencidas: { cantidad: 1, pendiente: '100000' }, por_vencer: { cantidad: 0, pendiente: '0' }, todas: { cantidad: 1, pendiente: '100000' } },
}

beforeEach(() => {
  sessionStorage.clear()
  get.mockReset()
  post.mockReset()
  get.mockImplementation(async (url: string) => {
    if (url === '/reportes/cuentas-por-pagar') return { data: saldos }
    if (url === '/proveedores/3/saldo') return { data: cuenta }
    if (url.includes('vencimientos')) return { data: vencimientos }
    if (url === '/cuentas-pago') return { data: { data: [{ id: 1, nombre: 'Efectivo', tipo: 'efectivo' }] } }
    if (url === '/configuracion/cuadre-por-registro') return { data: { activo_hoy: false } }
    return { data: { data: [], meta: { current_page: 1, last_page: 1, per_page: 50, total: 0 }, totales: {} } }
  })
})

function Ubicacion() {
  const l = useLocation()
  return <output data-testid="ubicacion">{l.pathname}{l.search}</output>
}

function abrir(entradas: string[], indice = entradas.length - 1) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={qc}><AvisosProvider>
      <MemoryRouter initialEntries={entradas} initialIndex={indice}>
        <Ubicacion />
        <Routes>
          <Route path="/contable/cuentas-por-pagar" element={<Saldos de="proveedores" />} />
          <Route path="/contable/proveedores/:id" element={<ProveedorCuenta />} />
          <Route path="/contable/vencimientos" element={<Vencimientos />} />
        </Routes>
      </MemoryRouter>
    </AvisosProvider></QueryClientProvider>,
  )
  return qc
}
const ubicacion = () => screen.getByTestId('ubicacion').textContent

describe('estado de las listas en la URL', () => {
  it('filtros, búsqueda, orden y página se leen de la URL y llegan a la consulta', async () => {
    abrir(['/contable/cuentas-por-pagar?estado=con_vencido&q=uno&orden=saldo_desc&pagina=2'])
    await screen.findByText('Proveedor Uno')
    const p = get.mock.calls.find(([u]) => u === '/reportes/cuentas-por-pagar')![1].params
    expect(p).toMatchObject({ estado: 'con_vencido', q: 'uno', orden: 'saldo_desc', page: 2 })
    expect((screen.getByLabelText('Estado') as HTMLSelectElement).value).toBe('con_vencido')
  })

  it('al cambiar un filtro se escribe en la URL y los valores por defecto no aparecen', async () => {
    abrir(['/contable/cuentas-por-pagar'])
    await screen.findByText('Proveedor Uno')
    expect(ubicacion()).toBe('/contable/cuentas-por-pagar')
    await userEvent.setup().selectOptions(screen.getByLabelText('Estado'), 'con_vencido')
    await waitFor(() => expect(ubicacion()).toBe('/contable/cuentas-por-pagar?estado=con_vencido'))
    await userEvent.setup().selectOptions(screen.getByLabelText('Estado'), 'todos')
    await waitFor(() => expect(ubicacion()).toBe('/contable/cuentas-por-pagar'))
  })

  it('la pestaña activa de la cuenta vive en la URL (?pestana=) y la de por defecto se omite', async () => {
    abrir(['/contable/proveedores/3'])
    await screen.findByText('Factura F-100')
    await userEvent.setup().click(screen.getByRole('radio', { name: 'Historial de pagos' }))
    await waitFor(() => expect(ubicacion()).toBe('/contable/proveedores/3?pestana=historial'))
    await userEvent.setup().click(screen.getByRole('radio', { name: /Facturas con saldo/ }))
    await waitFor(() => expect(ubicacion()).toBe('/contable/proveedores/3'))
  })
})

describe('barras de búsqueda y filtros (RF-29)', () => {
  it('las barras de la cuenta y de las listas llevan la clase que da al buscador el espacio libre; escribir actualiza la URL', async () => {
    const { container } = render(<div />)
    container.remove()
    abrir(['/contable/proveedores/3'])
    await screen.findByText('Factura F-100')
    const barra = () => document.querySelector('.barra-filtros') as HTMLElement
    expect(barra().className).toContain('barra-contable')
    const usuario = userEvent.setup()
    await usuario.type(screen.getByRole('searchbox'), 'F-1')
    await waitFor(() => expect(ubicacion()).toBe('/contable/proveedores/3?f_q=F-1'))
    await usuario.click(screen.getByRole('radio', { name: 'Historial de pagos' }))
    await waitFor(() => expect(screen.getByPlaceholderText('Referencia, nota o n.º de documento')).toBeTruthy())
    expect(barra().className).toContain('barra-contable')
  })

  it('al recargar con la búsqueda en la URL el campo la muestra', async () => {
    abrir(['/contable/cuentas-por-pagar?q=uno'])
    await screen.findByText('Proveedor Uno')
    expect((screen.getByRole('searchbox') as HTMLInputElement).value).toBe('uno')
    expect(document.querySelector('.barra-filtros')?.className).toContain('barra-contable')
  })
})

describe('«Regresar»', () => {
  it('desde la cuenta vuelve a la lista con sus filtros y su página', async () => {
    abrir(['/contable/cuentas-por-pagar?estado=con_vencido&pagina=2'])
    const usuario = userEvent.setup()
    await usuario.click(await screen.findByRole('link', { name: /Ver cuenta de Proveedor Uno/ }))
    await screen.findByRole('heading', { name: 'Proveedor Uno' })
    await usuario.click(screen.getByRole('button', { name: /Regresar a Cuentas por pagar/ }))
    await screen.findByText(/^Totales/)
    expect(ubicacion()).toBe('/contable/cuentas-por-pagar?estado=con_vencido&pagina=2')
    expect((screen.getByLabelText('Estado') as HTMLSelectElement).value).toBe('con_vencido')
  })

  it('desde vencimientos con filtros, «Regresar» de la cuenta vuelve a vencimientos con ellos (no a otra lista)', async () => {
    abrir(['/contable/vencimientos?tipo=por_pagar&estado=vencidas'])
    const usuario = userEvent.setup()
    await usuario.click(await screen.findByRole('link', { name: /Proveedor Uno/ }))
    await screen.findByRole('heading', { name: 'Proveedor Uno' })
    await usuario.click(screen.getByRole('button', { name: /Regresar/ }))
    await screen.findByText('Factura 100')
    expect(ubicacion()).toBe('/contable/vencimientos?tipo=por_pagar&estado=vencidas')
  })

  it('con el detalle abierto directo (sin historial) va a la lista por defecto', async () => {
    abrir(['/contable/proveedores/3'])
    await screen.findByRole('heading', { name: 'Proveedor Uno' })
    await userEvent.setup().click(screen.getByRole('button', { name: /Regresar a Cuentas por pagar/ }))
    await screen.findByText('Totales')
    expect(ubicacion()).toBe('/contable/cuentas-por-pagar')
  })
})

describe('registrar un pago', () => {
  async function abrirPago() {
    const qc = abrir(['/contable/proveedores/3?f_estado=vencidas&pestana='])
    const usuario = userEvent.setup()
    await usuario.click(await screen.findByRole('button', { name: /Pagar Factura F-100/ }))
    return { qc, usuario }
  }

  it('con el formulario modificado, salir pide confirmar («Tienes un pago sin registrar. ¿Salir?») y no guarda nada en la URL', async () => {
    const { usuario } = await abrirPago()
    const antes = ubicacion()
    const valor = await screen.findByLabelText(/^Valor/)
    await usuario.clear(valor)
    await usuario.type(valor, '40000')
    await usuario.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(await screen.findByText('Tienes un pago sin registrar. ¿Salir?')).toBeTruthy()
    expect(ubicacion()).toBe(antes) // ni el monto ni el formulario viajan en la URL
    expect(Object.keys(sessionStorage).some((k) => sessionStorage.getItem(k)?.includes('40000'))).toBe(false)
    await usuario.click(screen.getByRole('button', { name: 'Seguir editando' }))
    expect((screen.getByLabelText(/^Valor/) as HTMLInputElement).value).toContain('40')
    await usuario.click(screen.getByRole('button', { name: 'Cancelar' }))
    await usuario.click(await screen.findByRole('button', { name: 'Salir sin guardar' }))
    await waitFor(() => expect(screen.queryByText('Tienes un pago sin registrar. ¿Salir?')).toBeNull())
  })

  it('sin tocar nada se cierra directo, sin preguntar', async () => {
    const { usuario } = await abrirPago()
    await screen.findByLabelText(/^Valor/)
    await usuario.click(screen.getByRole('button', { name: 'Cancelar' }))
    await waitFor(() => expect(screen.queryByLabelText(/^Valor/)).toBeNull())
    expect(screen.queryByText('Tienes un pago sin registrar. ¿Salir?')).toBeNull()
  })

  it('tras registrarlo la pantalla sigue con los mismos filtros y vuelve a pedir los saldos', async () => {
    post.mockResolvedValue({ data: { id: 9 } })
    const { usuario } = await abrirPago()
    const antes = get.mock.calls.filter(([u]) => u === '/proveedores/3/saldo').length
    const url = ubicacion()
    await screen.findByLabelText(/^Valor/)
    await usuario.click(screen.getByRole('button', { name: 'Registrar' }))
    await waitFor(() => expect(post).toHaveBeenCalledWith('/proveedores/3/pagos', expect.objectContaining({ ingreso_id: 5, valor: 100000 })))
    await waitFor(() => expect(screen.queryByLabelText(/^Valor/)).toBeNull())
    await waitFor(() => expect(get.mock.calls.filter(([u]) => u === '/proveedores/3/saldo').length).toBeGreaterThan(antes))
    expect(ubicacion()).toBe(url)
  })
})

describe('posición de la tabla al volver', () => {
  function Tabla({ listo }: { listo: boolean }) {
    const ref = useScrollLista(listo)
    return <div ref={ref} data-testid="tabla" style={{ height: 50, overflow: 'auto' }}><div style={{ height: 500 }} /></div>
  }

  it('guarda cuánto se desplazó la tabla de esta URL y lo restaura al volver a montarla', async () => {
    const montar = () => render(<MemoryRouter initialEntries={['/contable/vencimientos?estado=vencidas']}><Tabla listo /></MemoryRouter>)
    const primera = montar()
    const t = screen.getByTestId('tabla')
    act(() => { t.scrollTop = 120; t.dispatchEvent(new Event('scroll')) })
    expect(sessionStorage.getItem('scroll:/contable/vencimientos?estado=vencidas')).toBe('120')
    primera.unmount()
    montar()
    expect(screen.getByTestId('tabla').scrollTop).toBe(120)
  })

  it('no restaura la posición de otra URL (otros filtros empiezan arriba)', () => {
    sessionStorage.setItem('scroll:/contable/vencimientos?estado=al_dia', '300')
    render(<MemoryRouter initialEntries={['/contable/vencimientos?estado=vencidas']}><Tabla listo /></MemoryRouter>)
    expect(screen.getByTestId('tabla').scrollTop).toBe(0)
  })
})
