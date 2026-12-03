import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// S-149 (RF-23): tarjeta «Devoluciones del mes» del panel del admin. Las cifras vienen del servidor.
const get = vi.hoisted(() => vi.fn())
vi.mock('../../api/cliente', async (original) => ({ ...(await original<typeof import('../../api/cliente')>()), api: { get } }))

import TarjetaDevoluciones from './TarjetaDevoluciones'

const resumen = {
  desde: '2026-12-01', hasta: '2026-12-10', unidades: 3, valor: '300000.00', devoluciones: 2, vendido: '3000000.00', tasa: 10, valor_contado: '100000.00', valor_credito: '200000.00',
  anterior: { desde: '2026-11-01', hasta: '2026-11-10', unidades: 1, valor: '150000.00', devoluciones: 1, vendido: '1500000.00', tasa: 10 },
  variacion_valor: { absoluta: '150000', porcentaje: 100, estado: 'normal' }, variacion_tasa_puntos: 0,
}

function Ruta() { const l = useLocation(); return <output data-testid="ruta">{l.pathname}{l.search}</output> }
function montar() {
  render(
    <MemoryRouter><QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><TarjetaDevoluciones /><Ruta /></QueryClientProvider></MemoryRouter>,
  )
  return userEvent.setup()
}

beforeEach(() => { get.mockReset(); get.mockResolvedValue({ data: resumen }) })

describe('S-149: tarjeta «Devoluciones del mes»', () => {
  it('pide el resumen del mes vigente y muestra valor, unidades, tasa y variación', async () => {
    montar()
    expect(await screen.findByText('$ 300.000')).toBeTruthy()
    expect(get).toHaveBeenCalledWith('/panel/devoluciones', { params: expect.objectContaining({ desde: expect.stringMatching(/^\d{4}-\d{2}-01$/), hasta: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/) }) })
    const tarjeta = screen.getByRole('heading', { name: 'Devoluciones del mes' }).closest('article')!
    expect(tarjeta.textContent).toMatch(/10,0 %/)
    expect(tarjeta.textContent).toMatch(/▲ 100,0 % en valor contra el mes anterior/)
    expect(tarjeta.textContent).toMatch(/3\.000\.000 vendido/)
  })

  it('«Ver informe» es un botón y lleva al informe de Contable con el mes aplicado', async () => {
    const u = montar()
    const boton = await screen.findByRole('button', { name: /Ver el informe de devoluciones del mes/ })
    await u.click(boton)
    await waitFor(() => expect(screen.getByTestId('ruta').textContent).toMatch(/^\/contable\/informes\?informe=devoluciones&desde=\d{4}-\d{2}-01&hasta=\d{4}-\d{2}-\d{2}$/))
  })

  it('sin ventas en el mes la tasa es «—» y lo dice', async () => {
    get.mockResolvedValue({ data: { ...resumen, valor: '0.00', unidades: 0, vendido: '0.00', tasa: null, variacion_valor: { absoluta: null, porcentaje: null, estado: 'sin_base' } } })
    montar()
    const tarjeta = (await screen.findByRole('heading', { name: 'Devoluciones del mes' })).closest('article')!
    await waitFor(() => expect(tarjeta.textContent).toMatch(/sin ventas en el mes/))
    expect(tarjeta.textContent).toMatch(/—/)
  })
})
