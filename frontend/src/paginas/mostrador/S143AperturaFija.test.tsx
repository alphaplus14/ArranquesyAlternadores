import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// S-143 (RF-25): la apertura de la caja es siempre la base; ya no hay «Cambiar apertura» ni «Abrir caja».
const get = vi.hoisted(() => vi.fn())
vi.mock('../../api/cliente', async (original) => {
  const real = await original<typeof import('../../api/cliente')>()
  return { ...real, api: { ...real.api, get } }
})
vi.mock('../../auth/AuthProvider', () => ({ useAuth: () => ({ usuario: { id: 1, rol: 'mostrador' }, tieneRol: () => true }) }))
vi.mock('../../componentes/Avisos', () => ({ useAviso: () => ({ mostrar: vi.fn() }) }))

import { VistaDia } from './CierreDia'

const hoy = new Date(Date.now() - 5 * 3600 * 1000).toISOString().slice(0, 10)

const resumen = {
  cuentas: [],
  ventas_contado: '0', ventas_credito: '0', devoluciones: '0', recaudo_cartera: '0', pagos_proveedores: '0', otros_ingresos: '0', ingresos_externos: '0',
  egresos: { vario: '0', fijo: '0', financiero: '0', total: '0' },
  efectivo: { ventas: '0', recaudo: '0', otros_ingresos: '0', ingresos_externos: '0', devoluciones: '0', pagos_proveedores: '0', egresos: '0', neto: '50000' },
  total_ingreso_dia: '0', efectivo_neto_dia: '50000',
  apertura: { valor: '135000.00', origen: 'base' },
  efectivo_esperado: '185000.00', efectivo_en_cajon_esperado: '185000.00',
  meta_venta_diaria: '10900000', faltante_meta: '10900000',
}

function pintar() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={qc}><MemoryRouter><VistaDia soloConsulta={false} titulo="Caja del día" pantalla /></MemoryRouter></QueryClientProvider>,
  )
}

describe('S-143: Caja del día con apertura fija', () => {
  beforeEach(() => {
    get.mockReset()
    get.mockImplementation((url: string) => Promise.resolve({
      data: url.startsWith('/caja/dias/')
        ? { fecha: hoy, hoy, resumen, movimientos: [], recaudos: [], movimientos_empleado: [], abonos: [], cierre: null, cierres_reabiertos: [], ventas_abiertas: [] }
        : [],
    }))
  })

  it('el resumen dice «Apertura $ 135.000 base fija» y no ofrece cambiarla ni abrir la caja', async () => {
    pintar()

    expect(await screen.findByText('base fija')).toBeTruthy()
    const apertura = screen.getByText('Apertura', { selector: '.indicador-etiqueta' }).closest('li')?.textContent?.replace(/\s/g, ' ') ?? ''
    expect(apertura).toContain('$ 135.000')
    expect(apertura).toContain('base fija')
    expect(screen.queryByRole('button', { name: /Cambiar apertura/ })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Abrir caja' })).toBeNull()
    expect(screen.queryByText(/del cierre del/)).toBeNull()
  })

  it('si la caja no carga, muestra el error con «Reintentar» y vuelve a pedirla', async () => {
    get.mockReset()
    get.mockRejectedValueOnce(new Error('falla')).mockImplementation((url: string) => Promise.resolve({
      data: url.startsWith('/caja/dias/')
        ? { fecha: hoy, hoy, resumen, movimientos: [], recaudos: [], movimientos_empleado: [], abonos: [], cierre: null, cierres_reabiertos: [], ventas_abiertas: [] }
        : [],
    }))
    pintar()
    const reintentar = await screen.findByRole('button', { name: 'Reintentar' })
    expect(reintentar.closest('[role="alert"]')).toBeTruthy()
    await userEvent.setup().click(reintentar)
    expect(await screen.findByText('base fija')).toBeTruthy()
  })

  it('la tarjeta «Efectivo esperado» y el cierre usan base + neto, y el contado es todo el cajón', async () => {
    pintar()

    await waitFor(() => expect(screen.getByText('Apertura $ 135.000 + neto $ 50.000')).toBeTruthy())
    await userEvent.click(screen.getByRole('button', { name: /Efectivo esperado y cierre/ }))
    expect(screen.getByLabelText(/Efectivo contado \(todo el cajón\)/)).toBeTruthy()
    expect(screen.queryByText(/base incluida/)).toBeNull()
    expect(screen.queryByText(/Base de caja \(no cuenta/)).toBeNull()
    expect(screen.getByRole('button', { name: 'Cerrar día' })).toBeTruthy()
  })
})
