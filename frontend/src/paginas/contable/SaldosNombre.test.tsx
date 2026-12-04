import { render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { readFileSync } from 'node:fs'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// RF-29: el nombre de proveedor y de cliente va en semibold (600) y color de texto principal en Cuentas por pagar y Cartera de clientes.
const get = vi.hoisted(() => vi.fn())
vi.mock('../../api/cliente', async (original) => {
  const real = await original<typeof import('../../api/cliente')>()
  return { ...real, api: { ...real.api, get } }
})
vi.mock('../../auth/AuthProvider', () => ({ useAuth: () => ({ tieneRol: () => true, usuario: { rol: 'contable' } }) }))

import { AvisosProvider } from '../../componentes/Avisos'
import Saldos from './Saldos'

const rangos = { al_dia: '0', d1_30: '100000', d31_60: '0', d61_90: '0', mas_90: '0' }
const fila = (extra: object) => ({ cargos: '100000', abonos: '0', saldo: '100000', a_favor: '0', vencido: '100000', rangos, ...extra })
const respuesta = (filas: object[]) => ({
  data: filas, meta: { current_page: 1, last_page: 1, per_page: 50, total: filas.length },
  totales: { cargos: '100000', abonos: '0', saldo: '100000', a_favor: '0', vencido: '100000', rangos, con_saldo: filas.length },
})
const LARGO = 'Distribuidora Nacional de Repuestos Automotrices y Eléctricos del Centro y Oriente del País S.A.S.'

beforeEach(() => {
  get.mockReset()
  get.mockImplementation(async (url: string) => {
    if (url === '/reportes/cuentas-por-pagar') return { data: respuesta([fila({ proveedor: { id: 3, nombre: LARGO, nit: '900', plazo_dias: 30 } })]) }
    if (url === '/reportes/cartera-clientes') return { data: respuesta([fila({ cliente: { id: 4, nombre: 'Cliente Uno', documento: '1020', plazo_dias: 30 } })]) }
    return { data: { data: [] } }
  })
})

function abrir(de: 'proveedores' | 'clientes') {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><AvisosProvider>
      <MemoryRouter><Saldos de={de} /></MemoryRouter>
    </AvisosProvider></QueryClientProvider>,
  )
}

describe('RF-29: nombre en las tablas de saldos', () => {
  it('Cuentas por pagar: el nombre del proveedor lleva la clase semibold, con el nombre completo en title', async () => {
    abrir('proveedores')
    const nombre = await screen.findByText(LARGO)
    expect(nombre.className).toBe('nombre-titular')
    expect(nombre.getAttribute('title')).toBe(LARGO)
    expect(nombre.closest('td')?.className).toBe('col-titular')
  })

  it('Cartera de clientes: el nombre del cliente lleva la clase semibold', async () => {
    abrir('clientes')
    const nombre = await screen.findByText('Cliente Uno')
    expect(nombre.className).toBe('nombre-titular')
    expect(nombre.getAttribute('title')).toBe('Cliente Uno')
  })

  it('el rótulo «Totales» conserva su estilo: sin la clase del nombre', async () => {
    abrir('proveedores')
    await screen.findByText(LARGO)
    const totales = screen.getByText('Totales')
    expect(totales.className).toBe('')
    expect(totales.querySelector('.nombre-titular')).toBeNull()
    expect(totales.closest('tr')?.className).toBe('fila-total')
  })

  it('CSS: peso 600 (no 700), color de texto principal, elipsis y sin colores fijos', () => {
    const css = readFileSync('src/componentes/cartera.css', 'utf8')
    const m = /[.]col-titular [.]nombre-titular [{]([^}]*)[}]/.exec(css)?.[1] ?? ''
    expect(m).toContain('font-weight: 600')
    expect(m).not.toMatch(/font-weight: 700|bold/)
    expect(m).toContain('color: var(--texto)')
    expect(m).toContain('text-overflow: ellipsis')
    expect(m).not.toMatch(/#[0-9A-Fa-f]{3,8}/)
  })
})
