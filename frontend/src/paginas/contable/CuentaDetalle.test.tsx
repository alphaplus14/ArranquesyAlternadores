import { render, screen, waitFor } from '@testing-library/react'
import { readFileSync } from 'node:fs'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// RF-29 / S-89 / S-124: detalle contable con el patrón de cartera (resumen en línea, antigüedad compacta, un solo scroll).
const get = vi.hoisted(() => vi.fn())
vi.mock('../../api/cliente', async (original) => {
  const real = await original<typeof import('../../api/cliente')>()
  return { ...real, api: { ...real.api, get } }
})
vi.mock('../../auth/AuthProvider', () => ({ useAuth: () => ({ tieneRol: () => true, usuario: { rol: 'contable' } }) }))

import { AvisosProvider } from '../../componentes/Avisos'
import ProveedorCuenta from './ProveedorCuenta'

const doc = (id: number, extra: object) => ({ id, fecha: '2026-11-01', vence_el: '2026-12-20', valor: '1000', pendiente: '1000', abonado: '0', dias_vencido: 0, dias_para_vencer: 30, rango: 'al_dia', tipo: 'factura', numero_documento: `D${id}`, ...extra })
const saldo = {
  saldo: '3000', vencido: '1000', cargos: '3000', abonos: '0', a_favor: '0', rangos: { al_dia: '2000', d1_30: '1000', d31_60: '0', d61_90: '0', mas_90: '0' },
  documentos: [doc(1, { dias_vencido: 3, vence_el: '2026-11-20' }), doc(2, { vence_el: '2026-12-30' }), doc(3, { vence_el: '2026-12-15' })],
  proveedor: { id: 3, nombre: 'Proveedor Uno', nit: '900', plazo_dias: 45 },
}
const estado = {
  desde: '2026-09-01', saldo_anterior: '0', filtrado: false, movimientos_periodo: 1, totales: { cargo: '1', abono: '0', saldo_final: '1' },
  data: [{ tipo: 'ingreso', ingreso_id: 1, fecha: '2026-11-01', detalle: 'Compra del período', vence_el: null, cargo: '1', abono: '0', saldo: '1' }],
  current_page: 1, last_page: 1, per_page: 50, total: 1,
}

beforeEach(() => {
  get.mockReset()
  get.mockImplementation(async (url: string, cfg?: { params?: { q?: string; por_pagina?: number } }) => {
    // El servidor filtra y pagina cuando la tabla pide `por_pagina`.
    if (url === '/proveedores/3/saldo' && cfg?.params?.por_pagina) {
      const documentos = saldo.documentos.filter((d) => !cfg.params?.q || d.numero_documento === cfg.params.q)
      return { data: { ...saldo, documentos, paginacion: { current_page: 1, last_page: 1, per_page: 25, total: documentos.length }, pendiente_filtrado: String(documentos.length * 1000) } }
    }
    if (url === '/proveedores/3/saldo') return { data: saldo }
    if (url === '/proveedores/3/estado-cuenta') return { data: estado }
    return { data: { data: [], current_page: 1, last_page: 1, per_page: 50, total: 0, totales: {}, aviso_dias: 7 } }
  })
})

async function abrir() {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><AvisosProvider>
      <MemoryRouter initialEntries={['/contable/proveedores/3']}>
        <Routes><Route path="/contable/proveedores/:id" element={<ProveedorCuenta />} /></Routes>
      </MemoryRouter>
    </AvisosProvider></QueryClientProvider>,
  )
  await screen.findByText('D1')
  return userEvent.setup()
}
const limpio = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ')

describe('S-124: detalle contable', () => {
  it('resumen con cuatro tarjetas y antigüedad en cajitas con los datos de /saldo', async () => {
    await abrir()
    const linea = limpio(document.querySelector('.resumen-linea')?.textContent)
    expect(linea).toContain('Saldo $ 3.000')
    expect(linea).toContain('Vencido $ 1.000')
    expect(linea).toContain('Próximo vencimiento 15/12/2026')
    await userEvent.click(screen.getByRole('button', { name: /Resumen/ }))
    expect([...document.querySelectorAll('.medida-etiqueta')].map((e) => e.textContent)).toEqual(['Saldo', 'Vencido', 'Próximo vencimiento', 'Facturas con saldo'])
    expect(limpio(document.querySelectorAll('.medida')[0].textContent)).toContain('Compras $ 3.000 · pagos $ 0')
    expect(limpio(document.querySelectorAll('.medida')[1].textContent)).toContain('desde 20/11/2026')
    expect(screen.getByText('Antigüedad de la cartera').className).toBe('cartera-antiguedad-titulo')
    expect([...document.querySelectorAll('.cartera-antiguedad.en-cajas .cartera-antiguedad-rangos strong')].map((e) => limpio(e.textContent))).toEqual(['$ 2.000', '$ 1.000', '$ 0', '$ 0', '$ 0'])
  })

  it('sección segmentada y filtros en la misma fila; página fija, tabla desplazable y recuento solo en el pie', async () => {
    const u = await abrir()
    const fila = document.querySelector('.fila-seccion') as HTMLElement
    expect(fila.contains(screen.getByRole('radiogroup', { name: 'Sección' }))).toBe(true)
    expect(screen.getByRole('radio', { name: 'Facturas con saldo 3' }).getAttribute('aria-checked')).toBe('true')
    expect(screen.getByRole('radio', { name: 'Historial de pagos' })).toBeTruthy()
    expect(fila.contains(screen.getByRole('searchbox'))).toBe(true)
    expect(document.querySelector('.pagina-tabla-fija.detalle-cuenta')).not.toBeNull()
    expect(screen.getByRole('region', { name: 'Cuenta contable (desplazable)' }).className).toContain('tabla-viva llena')
    expect(screen.queryByText(/de 3 documentos/)).toBeNull()
    expect(screen.getByText('3 registros').closest('.paginacion')).not.toBeNull()
    await u.type(screen.getByRole('searchbox'), 'D2')
    await waitFor(() => expect(screen.getByText('1 registro')).toBeTruthy())
  })

  it('S-73: «Documento» primero, con número y tipo, y «Vence» y «Estado» separadas', async () => {
    await abrir()
    expect([...document.querySelectorAll('.tabla-documentos th')].map((th) => th.textContent)).toEqual(['Documento', 'Fecha', 'Valor', 'Abonado', 'Pendiente', 'Vence', 'Estado', 'Acciones'])
    expect(document.querySelector('.doc-cartera strong')?.textContent).toBe('D1')
    expect(document.querySelector('.doc-cartera small')?.textContent).toBe('Factura')
    expect(screen.getByRole('button', { name: 'Página siguiente' })).toBeTruthy()
  })

  it('el buscador no baja a una fila propia: ocupa el espacio libre junto a la sección', async () => {
    await abrir()
    expect(document.querySelector('.fila-seccion')?.className).toContain('fila-cuenta')
    const css = readFileSync('src/index.css', 'utf8')
    expect(css).toMatch(/\.fila-seccion\.fila-cuenta > \.fila-seccion-filtros \{[^}]*container-type: normal/)
    expect(css).toMatch(/\.fila-cuenta \.barra-contable > \.barra-filtros-busqueda \{ order: 0; flex: 1 1 10rem; width: auto; min-width: 0; \}/)
  })

  it('«Estado de cuenta» conserva la fila de sección y su recuento va en el paginador', async () => {
    const u = await abrir()
    await u.click(screen.getByRole('radio', { name: 'Estado de cuenta' }))
    await screen.findByText('Saldo anterior')
    expect((document.querySelector('.fila-seccion') as HTMLElement).contains(screen.getByLabelText('Tipo de movimiento'))).toBe(true)
    expect(screen.getByText('1 registro').closest('.paginacion')).not.toBeNull()
    expect(screen.getByRole('region', { name: 'Estado de cuenta (desplazable)' }).className).toContain('tabla-viva llena')
  })
})

describe('S-124: ver la factura sin salir de la cuenta', () => {
  it('el ojo abre la compra en solo consulta y «Pagar» conserva su texto', async () => {
    const base = get.getMockImplementation()!
    get.mockImplementation(async (url: string, cfg?: unknown) => url === '/documentos/ingresos/1'
      ? { data: { clase: 'ingreso', id: 1, tipo: 'factura', numero: 'D1', estado: 'vigente', forma_pago: 'credito', fecha: '2026-11-01', titular: { nombre: 'Proveedor Uno', documento: '900' }, vence_el: null, usuario: 'Logística', total: '1000.00', pagado: '0.00', pendiente: '1000.00', saldo_inicial: false, corregida: false, cubierta_por: null, items: null } }
      : base(url, cfg as never))
    const u = await abrir()

    expect(screen.getAllByRole('button', { name: /^Pagar / })[0].textContent).toBe('Pagar')
    await u.click(screen.getByRole('button', { name: /^Ver .*D1 de Proveedor Uno/ }))
    expect(await screen.findByRole('dialog', { name: 'Compra #1 · D1' })).toBeTruthy()
    await u.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})
