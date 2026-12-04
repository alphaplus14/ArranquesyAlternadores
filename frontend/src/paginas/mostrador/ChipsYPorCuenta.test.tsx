import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { readFileSync } from 'node:fs'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// RF-26 / RF-25 (S-157): chips de cuenta del ingreso rápido en UNA línea con «Otras ▾», y «Por cuenta» con 4 columnas y desglose desplegable.
const get = vi.hoisted(() => vi.fn())
const post = vi.hoisted(() => vi.fn())
vi.mock('../../api/cliente', async (original) => {
  const real = await original<typeof import('../../api/cliente')>()
  return { ...real, api: { ...real.api, get, post } }
})
vi.mock('../../componentes/Avisos', () => ({ useAviso: () => ({ mostrar: vi.fn(), limpiar: vi.fn() }), useAvisoTexto: () => vi.fn() }))
vi.mock('../../auth/AuthProvider', () => ({ useAuth: () => ({ usuario: { id: 1, rol: 'mostrador' } }) }))

import { IngresoRapido } from './cierre/IngresoRapido'
import { ResumenPorCuenta } from './cierre/ResumenCaja'
import type { ResumenCaja } from '../../api/tipos'

const css = readFileSync('src/index.css', 'utf8')
/** Todas las declaraciones de un selector (puede estar en varias reglas). */
const regla = (sel: string) => css.split(/\r?\n/).filter((l) => l.startsWith(sel + ' {')).join(' ')

const nombres = ['Efectivo', 'Bancolombia', 'Caja Social', 'Datáfono', 'Llave Evelin', 'Nequi', 'Daviplata', 'Llave Dahianna']
const cuentas = nombres.map((n, i) => ({ id: i + 1, nombre: n, tipo: i === 0 ? 'efectivo' : i === 1 || i === 2 ? 'banco' : i === 3 ? 'datafono' : 'billetera', activa: true }))

beforeEach(() => {
  get.mockReset(); post.mockReset()
  get.mockImplementation(async (url: string) => (url === '/cuentas-pago' ? { data: { data: cuentas } } : url === '/caja/cuentas-mas-usadas' ? { data: { data: [2, 3, 4, 5, 6, 7, 8] } } : { data: { data: [] } }))
  post.mockResolvedValue({ data: {} })
})

describe('S-157: chips de cuenta del ingreso rápido', () => {
  it('sin Efectivo: las 4 cuentas más usadas como chips (la primera seleccionada) y el resto dentro de «Otras ▾»', async () => {
    render(<QueryClientProvider client={new QueryClient()}><IngresoRapido movimientos={[]} onCambio={() => {}} /></QueryClientProvider>)
    const grupo = await screen.findByRole('radiogroup', { name: 'Cuenta' }, { timeout: 5000 })
    await screen.findByRole('radio', { name: 'Bancolombia' })
    const chips = within(grupo).getAllByRole('radio').map((c) => c.textContent)
    expect(chips).toEqual(['Bancolombia', 'Caja Social', 'Datáfono', 'Llave Evelin'])
    expect(within(grupo).queryByRole('radio', { name: 'Efectivo' })).toBeNull()
    expect(within(grupo).getByRole('radio', { name: 'Bancolombia' }).getAttribute('aria-checked')).toBe('true')
    const otras = within(grupo).getByRole('button', { name: /Otras/ })
    expect(screen.queryByRole('listbox', { name: 'Otras cuentas' })).toBeNull()
    const u = userEvent.setup()
    await u.click(otras)
    const lista = screen.getByRole('listbox', { name: 'Otras cuentas' })
    expect(within(lista).getAllByRole('option').map((o) => o.textContent)).toEqual(['Nequi', 'Daviplata', 'Llave Dahianna'])
    expect(within(lista).queryByRole('option', { name: 'Efectivo' })).toBeNull()
    await u.click(within(lista).getByRole('option', { name: 'Nequi' }))
    expect(screen.queryByRole('listbox')).toBeNull()
    expect(within(grupo).getByRole('button', { name: /Nequi/ }).className).toMatch(/activa/) // la elegida se ve en el botón
    await waitFor(() => expect(within(grupo).getByRole('radio', { name: 'Bancolombia' }).getAttribute('aria-checked')).toBe('false'))
  })

  it('el CSS mantiene los chips en una sola línea (nowrap, sin partir el texto) y las filas del panel', () => {
    expect(regla('.ingreso-rapido-cuentas')).toMatch(/flex-wrap:\s*nowrap/)
    expect(regla('.chip-cuenta')).toMatch(/white-space:\s*nowrap/)
    expect(regla('.ingreso-rapido-nota')).toMatch(/grid-row:\s*2/)
    expect(regla('.ingreso-rapido-cuentas')).toMatch(/grid-row:\s*1/)
  })
})

const fila = (id: number, nombre: string, extra: Record<string, string>) => ({
  cuenta_pago_id: id, nombre, tipo: 'banco', activa: true, ventas: '0', recaudo: '0', pagos_proveedores: '0', otros_ingresos: '0', ingresos_externos: '0', egresos: '0', devoluciones: '0', neto: '0', ...extra,
})
const resumen = {
  ventas_credito: '0', cuentas: [
    fila(1, 'Efectivo', { ventas_papelito: '2853600', egresos: '52600', neto: '2801000' }),
    fila(2, 'Bancolombia con un nombre de cuenta demasiado largo para caber', { ingresos_mostrador: '150000', otros_ingresos: '60000', pagos_proveedores: '20000', neto: '190000' }),
  ],
} as unknown as ResumenCaja

describe('S-157: «Por cuenta» sin scroll horizontal', () => {
  it('cuatro columnas (Cuenta, Entradas, Salidas, Neto) y cada cuenta se despliega con su desglose, sin los tipos vacíos', async () => {
    render(<ResumenPorCuenta resumen={resumen} />)
    const tabla = screen.getByRole('table', { name: 'Movimiento del día por cuenta' })
    expect(within(tabla).getAllByRole('columnheader').map((c) => c.textContent)).toEqual(['Cuenta', 'Entradas', 'Salidas', 'Neto'])
    const banco = within(tabla).getByText(/Bancolombia con un nombre/)
    expect(banco.getAttribute('title')).toMatch(/demasiado largo/) // ellipsis + title
    expect(within(tabla).queryByText('Ingresos de mostrador')).toBeNull() // plegado
    const u = userEvent.setup()
    await u.click(within(tabla).getByRole('button', { name: /Ver el desglose de Bancolombia/ }))
    expect(within(tabla).getByText('Ingresos de mostrador')).toBeTruthy()
    expect(within(tabla).getByText('Otros ingresos')).toBeTruthy()
    expect(within(tabla).getByText('Pagos a proveedores')).toBeTruthy()
    expect(within(tabla).queryByText('Devoluciones')).toBeNull()       // sin movimiento: no se muestra
    expect(within(tabla).queryByText('Recaudo de cartera')).toBeNull()
    await u.click(within(tabla).getByRole('button', { name: /Ocultar el desglose de Bancolombia/ }))
    expect(within(tabla).queryByText('Ingresos de mostrador')).toBeNull()
    // Entradas/Salidas/Neto de Efectivo: papelito entra, el gasto sale.
    expect(within(tabla).getAllByRole('row').find((r) => r.textContent?.startsWith('Efectivo'))?.textContent).toMatch(/2\.853\.600.*52\.600.*2\.801\.000/)
  })

  it('el CSS fija el ancho (table-layout fixed, 100 %) y esconde el desborde horizontal del panel y de los movimientos', () => {
    expect(regla('.tabla-por-cuenta')).toMatch(/table-layout:\s*fixed/)
    expect(regla('.tabla-por-cuenta')).toMatch(/width:\s*100%/)
    expect(regla('.caja-tabla-movimientos')).toMatch(/table-layout:\s*fixed/)
    expect(regla('.caja-panel-cuerpo')).toMatch(/overflow-x:\s*hidden/)
  })
})
