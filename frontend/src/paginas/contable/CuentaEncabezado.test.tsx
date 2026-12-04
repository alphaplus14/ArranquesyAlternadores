import { render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { readFileSync } from 'node:fs'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// RF-29: encabezado compacto del detalle de cliente y proveedor (sin «Saldo a hoy») y pie de la tabla sin textos de ayuda.
const get = vi.hoisted(() => vi.fn())
vi.mock('../../api/cliente', async (original) => {
  const real = await original<typeof import('../../api/cliente')>()
  return { ...real, api: { ...real.api, get } }
})
vi.mock('../../auth/AuthProvider', () => ({ useAuth: () => ({ tieneRol: () => true, usuario: { rol: 'contable' } }) }))

import { AvisosProvider } from '../../componentes/Avisos'
import ProveedorCuenta from './ProveedorCuenta'
import ClienteCuenta from './ClienteCuenta'

const NOMBRE_LARGO = 'Distribuidora Nacional de Repuestos Automotrices y Eléctricos del Centro y Oriente del País S.A.S. Sucursal Bogotá'
const rangos = { al_dia: '0', d1_30: '100000', d31_60: '0', d61_90: '0', mas_90: '0' }
const base = {
  saldo: '100000', vencido: '100000', rangos, cargos: '100000', abonos: '0', a_favor: '0',
  documentos: [{ id: 5, fecha: '2026-11-01', vence_el: '2026-11-20', valor: '100000', pendiente: '100000', abonado: '0', dias_vencido: 8, dias_para_vencer: 0, rango: 'd1_30', tipo: 'factura', numero_documento: 'F-100' }],
}
const doc = (id: number, extra: object) => ({ id, fecha: '2026-11-01', vence_el: '2026-12-20', valor: '1000', pendiente: '1000', abonado: '0', dias_vencido: 0, dias_para_vencer: 30, rango: 'al_dia', tipo: 'factura', numero_documento: `D${id}`, ...extra })
let nombre = 'Proveedor Uno'
let documentos: object[] = base.documentos

beforeEach(() => {
  nombre = 'Proveedor Uno'
  documentos = base.documentos
  get.mockReset()
  get.mockImplementation(async (url: string) => {
    if (url === '/vencimientos') return { data: { data: [], meta: { current_page: 1, last_page: 1, per_page: 50, total: 0 }, totales: { todas: { cantidad: 0, pendiente: '0' } }, aviso_dias: 7 } }
    if (url === '/proveedores/3/saldo') return { data: { ...base, documentos, proveedor: { id: 3, nombre, nit: '900304906-8', plazo_dias: 45 } } }
    if (url === '/clientes/4/saldo') return { data: { ...base, documentos, cliente: { id: 4, nombre, documento: '1020', plazo_dias: 30 } } }
    return { data: { data: [], meta: { current_page: 1, last_page: 1, per_page: 50, total: 0 }, totales: {} } }
  })
})

function abrir(ruta: string) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={qc}><AvisosProvider>
      <MemoryRouter initialEntries={[ruta]}>
        <Routes>
          <Route path="/contable/proveedores/:id" element={<ProveedorCuenta />} />
          <Route path="/contable/clientes/:id" element={<ClienteCuenta />} />
        </Routes>
      </MemoryRouter>
    </AvisosProvider></QueryClientProvider>,
  )
}

describe('RF-29: encabezado del detalle', () => {
  it('proveedor: nombre y una línea «NIT … · Plazo N días», sin «Saldo a hoy»', async () => {
    abrir('/contable/proveedores/3')
    await screen.findByRole('heading', { name: 'Proveedor Uno' })
    expect(screen.getByText('NIT 900304906-8 · Plazo 45 días')).toBeTruthy()
    expect(screen.queryByText(/Saldo a hoy/)).toBeNull()
    expect(screen.getByRole('button', { name: /Regresar a Cuentas por pagar/ })).toBeTruthy()
  })

  it('cliente: «Doc. … · Plazo 30 días», sin «Saldo a hoy»', async () => {
    abrir('/contable/clientes/4')
    await screen.findByRole('heading', { name: 'Proveedor Uno' })
    expect(screen.getByText('Doc. 1020 · Plazo 30 días')).toBeTruthy()
    expect(screen.queryByText(/Saldo a hoy/)).toBeNull()
  })

  it('un nombre largo se trunca por CSS y el nombre completo queda en title', async () => {
    nombre = NOMBRE_LARGO
    abrir('/contable/proveedores/3')
    const h1 = await screen.findByRole('heading', { name: NOMBRE_LARGO })
    expect(h1.getAttribute('title')).toBe(NOMBRE_LARGO)
    const css = readFileSync('src/index.css', 'utf8')
    expect(css).toMatch(/\.cuenta-encabezado h1 \{[^}]*text-overflow: ellipsis[^}]*white-space: nowrap/)
    expect(css).toMatch(/\.cuenta-encabezado \{[^}]*align-items: center/)
  })
})

describe('RF-29: pie de «Facturas con saldo»', () => {
  it.each([['/contable/proveedores/3'], ['/contable/clientes/4']])('%s no muestra textos de ayuda ni enlace al historial', async (ruta) => {
    abrir(ruta)
    await screen.findByText('Factura F-100')
    expect(screen.queryByText(/Ver el historial completo/)).toBeNull()
    expect(screen.queryByText(/Elija la factura que va a pagar/)).toBeNull()
    expect(screen.queryByText(/Los abonos los registra el mostrador/)).toBeNull()
    expect(screen.getByText('Pendiente total')).toBeTruthy()
  })

  it('el botón «Pagar» por fila del proveedor sigue', async () => {
    abrir('/contable/proveedores/3')
    expect(await screen.findByRole('button', { name: /Pagar Factura F-100/ })).toBeTruthy()
  })
})

describe('RF-29: documento en semibold y estado por color', () => {
  it('la columna Documento es semibold con el color de texto principal y las demás no', () => {
    const css = readFileSync('src/componentes/cartera.css', 'utf8')
    expect(css).toMatch(/\.documentos-pendientes td\.col-documento \{[^}]*font-weight: 600[^}]*color: var\(--texto\)/)
  })

  it('el documento se marca como celda col-documento', async () => {
    abrir('/contable/proveedores/3')
    expect((await screen.findByText('Factura F-100')).className).toBe('col-documento')
  })

  it('vencida, por vencer (incluido el borde de aviso_dias = 7), lejana, al día y sin vencimiento', async () => {
    documentos = [
      doc(1, { dias_vencido: 3, dias_para_vencer: 0 }),
      doc(2, { dias_para_vencer: 7 }),
      doc(3, { dias_para_vencer: 8 }),
      doc(4, { dias_para_vencer: 0 }),
      doc(5, { vence_el: null }),
    ]
    abrir('/contable/proveedores/3')
    await screen.findByText('Factura D1')
    const chip = (t: string) => screen.getByText(t)
    await waitFor(() => expect(chip('Faltan 7 d').className).toContain('por-vencer'))
    expect(chip('Vencida · 3 d').className).toContain('vencida')
    expect(chip('Faltan 8 d').className).toContain('lejana')
    expect(chip('Vence hoy').className).toContain('por-vencer')
    expect(chip('Sin vencimiento').className).toContain('al-dia')
  })

  it('cada variante usa variables de tema (sin colores fijos) y contraste AA en claro y oscuro', () => {
    const css = readFileSync('src/componentes/cartera.css', 'utf8')
    for (const v of ['vencida', 'por-vencer', 'lejana', 'al-dia']) {
      const m = new RegExp('[.]chip[.]' + v + ' [{]([^}]*)[}]').exec(css)?.[1] ?? ''
      expect(m, v).toMatch(/background: var\(--/)
      expect(m, v).not.toMatch(/#[0-9A-Fa-f]{3,8}/)
    }
    const raiz = readFileSync('src/index.css', 'utf8')
    const corte = raiz.indexOf("html[data-tema='oscuro'] {")
    const val = (tema: string, n: string) => new RegExp(`${n}: *(#[0-9A-Fa-f]{6})`).exec(tema === 'c' ? raiz.slice(0, corte) : raiz.slice(corte))?.[1] as string
    const lum = (h: string) => { const c = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2] }
    const ratio = (a: string, b: string) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05)
    for (const t of ['c', 'o']) {
      expect(ratio(val(t, '--chip-origen-fondo'), val(t, '--chip-origen-texto')), `lejana ${t}`).toBeGreaterThanOrEqual(4.5)
    }
  })
})

describe('RF-29: icono del encabezado', () => {
  it('proveedor: edificio; cliente: persona; decorativo (aria-hidden) y sin interacción', async () => {
    abrir('/contable/proveedores/3')
    await screen.findByRole('heading', { name: 'Proveedor Uno' })
    const caja = document.querySelector('.cuenta-encabezado .cuenta-icono') as HTMLElement
    expect(caja.getAttribute('aria-hidden')).toBe('true')
    expect(caja.querySelector('svg')?.getAttribute('data-icono')).toBe('edificio')
    expect(caja.querySelector('button, a')).toBeNull()
  })

  it('cliente: persona', async () => {
    abrir('/contable/clientes/4')
    await screen.findByRole('heading', { name: 'Proveedor Uno' })
    expect(document.querySelector('.cuenta-encabezado .cuenta-icono svg')?.getAttribute('data-icono')).toBe('persona')
  })

  it('el cuadro es de 40 px, con fondo suave y icono en el color primario, y no se encoge', () => {
    const css = readFileSync('src/index.css', 'utf8')
    const m = /[.]cuenta-encabezado [.]cuenta-icono [{]([^}]*)[}]/.exec(css)?.[1] ?? ''
    expect(m).toMatch(/width: 40px; height: 40px/)
    expect(m).toMatch(/flex: none/)
    expect(m).toMatch(/background: var\(--primario-suave\)/)
    expect(m).toMatch(/color: var\(--primario\)/)
  })
})
