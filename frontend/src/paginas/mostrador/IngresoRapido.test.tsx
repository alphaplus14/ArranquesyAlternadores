import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { readFileSync } from 'node:fs'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// RF-26 / S-157 (provisional): modal «Registrar ingreso» de la Caja (vertical, solo cuentas que no son efectivo).
const get = vi.hoisted(() => vi.fn())
const post = vi.hoisted(() => vi.fn())
const mostrar = vi.hoisted(() => vi.fn())
vi.mock('../../api/cliente', async (original) => {
  const real = await original<typeof import('../../api/cliente')>()
  return { ...real, api: { ...real.api, get, post } }
})
vi.mock('../../componentes/Avisos', () => ({ useAviso: () => ({ mostrar, limpiar: vi.fn() }), useAvisoTexto: () => vi.fn() }))

import { IngresoRapido } from './cierre/IngresoRapido'

const css = readFileSync('src/index.css', 'utf8')
const regla = (sel: string) => css.split(/\r?\n/).filter((l) => l.startsWith(sel + ' {')).join(' ')

const nombres = ['Efectivo', 'Bancolombia', 'Caja Social', 'Datáfono', 'Llave Evelin', 'Nequi', 'Daviplata']
const cuentas = nombres.map((n, i) => ({ id: i + 1, nombre: n, tipo: i === 0 ? 'efectivo' : i <= 2 ? 'banco' : 'billetera', activa: true }))

beforeEach(() => {
  get.mockReset(); post.mockReset(); mostrar.mockReset()
  get.mockImplementation(async (url: string) => {
    if (url === '/cuentas-pago') return { data: { data: cuentas } }
    if (url === '/caja/cuentas-mas-usadas') return { data: { data: [4, 2, 3, 5, 6, 7] } } // Datáfono es la más usada
    return { data: [] }
  })
  post.mockResolvedValue({ data: {} })
})

function montar() {
  const onCerrar = vi.fn()
  const onCambio = vi.fn()
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(<QueryClientProvider client={qc}><IngresoRapido onCerrar={onCerrar} onCambio={onCambio} /></QueryClientProvider>)
  return { user: userEvent.setup(), onCerrar, onCambio }
}
const campoMonto = () => screen.getByRole('textbox', { name: /Monto/ }) as HTMLInputElement
const chip = (n: string) => screen.getByRole('button', { name: n })
const esperar = () => screen.findByRole('button', { name: 'Datáfono' }, { timeout: 5000 })
const presionados = () => screen.getAllByRole('button').filter((b) => b.getAttribute('aria-pressed') === 'true')

describe('S-157: modal «Registrar ingreso»', () => {
  it('estructura vertical: Cuenta, Monto con «$», Nota, resumen y pie; sin Efectivo ni «Otros ingresos»; foco en Monto', async () => {
    montar()
    await esperar()
    const modal = screen.getByRole('dialog', { name: 'Registrar ingreso' })
    expect(within(modal).queryByRole('button', { name: 'Efectivo' })).toBeNull()
    expect(modal.textContent).not.toMatch(/Otros ingresos|Efectivo\b.*chip/)
    const orden = [within(modal).getByText('Cuenta'), within(modal).getByText('Monto'), within(modal).getByText('Nota (opcional)'), within(modal).getByText(/El efectivo se cuenta al cerrar el día/), within(modal).getByRole('button', { name: 'Registrar ingreso' })]
    for (let i = 0; i < orden.length - 1; i++) expect(orden[i].compareDocumentPosition(orden[i + 1]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(modal.querySelector('.ingreso-monto-prefijo')?.textContent).toBe('$')
    expect(document.activeElement).toBe(campoMonto())
    // Ancho 520–560 px y gap de 16 px entre campos.
    expect(regla('.ingreso-rapido-modal')).toMatch(/max-width:\s*540px/)
    expect(regla('.ingreso-rapido-pila')).toMatch(/flex-direction:\s*column/)
    expect(regla('.ingreso-rapido-pila')).toMatch(/gap:\s*16px/)
  })

  it('al abrir hay exactamente un chip seleccionado (la más usada) con aria-pressed, ✓ y la clase de seleccionado', async () => {
    montar()
    const primero = await esperar()
    expect(presionados()).toHaveLength(1)
    expect(primero.getAttribute('aria-pressed')).toBe('true')
    expect(primero.className).toMatch(/\bactiva\b/)
    expect(primero.textContent).toBe('✓Datáfono')
    expect(chip('Bancolombia').getAttribute('aria-pressed')).toBe('false')
    expect(chip('Bancolombia').className).not.toMatch(/activa/)
    // Estilo inequívoco con variables semánticas (claro y oscuro): relleno, borde y texto de marca.
    const activa = regla('.chip-cuenta.activa')
    expect(activa).toMatch(/background:\s*var\(--primario-relleno\)/)
    expect(activa).toMatch(/border-color:\s*var\(--marca-borde\)/)
    expect(activa).toMatch(/color:\s*var\(--acento-texto-sobre-acento\)/)
    expect(css).toMatch(/\.chip-cuenta:focus-visible \{ outline/)
    expect(css).toMatch(/\.chip-cuenta:hover:not\(\.activa\)/)
  })

  it('chips pegados a la izquierda sin pasar de línea; elegir otra cuenta cambia la selección; flechas mueven el foco', async () => {
    const { user } = montar()
    await esperar()
    const fila = regla('.ingreso-rapido-cuentas')
    expect(fila).toMatch(/justify-content:\s*flex-start/)
    expect(fila).toMatch(/flex-wrap:\s*nowrap/)
    expect(fila).toMatch(/gap:\s*8px/)
    await user.click(chip('Bancolombia'))
    expect(presionados()).toHaveLength(1)
    expect(chip('Bancolombia').getAttribute('aria-pressed')).toBe('true')
    expect(chip('Datáfono').getAttribute('aria-pressed')).toBe('false')
    chip('Bancolombia').focus()
    await user.keyboard('{ArrowRight}')
    expect(document.activeElement).toBe(chip('Caja Social'))
    await user.keyboard(' ') // espacio elige
    expect(chip('Caja Social').getAttribute('aria-pressed')).toBe('true')
    // «Otras ▾» va justo después de los chips (mismo contenedor, a continuación).
    const grupo = screen.getByRole('group', { name: 'Cuenta' })
    expect(grupo.lastElementChild?.className).toMatch(/chip-otras/)
  })

  it('«Otras ▾» muestra la cuenta elegida («✓ Nequi ▾») y queda seleccionado', async () => {
    const { user } = montar()
    await esperar()
    const otras = screen.getByRole('button', { name: /Otras/ })
    expect(otras.getAttribute('aria-pressed')).toBe('false')
    await user.click(otras)
    await user.click(within(screen.getByRole('listbox', { name: 'Otras cuentas' })).getByRole('option', { name: 'Nequi' }))
    const boton = screen.getByRole('button', { name: 'Nequi' })
    expect(boton.textContent).toBe('✓Nequi ▾')
    expect(boton.getAttribute('aria-pressed')).toBe('true')
    expect(boton.className).toMatch(/activa/)
    expect(presionados()).toHaveLength(1)
  })

  it('el resumen en vivo refleja monto y cuenta; sin monto muestra la ayuda', async () => {
    const { user } = montar()
    await esperar()
    expect(screen.getByText('Ventas por banco, datáfono, llaves o transferencia. El efectivo se cuenta al cerrar el día.')).toBeTruthy()
    await user.type(campoMonto(), '85000')
    expect(campoMonto().value).toBe('85.000')
    expect(screen.getByText(/^Se registrará \$\s85\.000 en Datáfono$/)).toBeTruthy()
    await user.click(chip('Bancolombia'))
    expect(screen.getByText(/^Se registrará \$\s85\.000 en Bancolombia$/)).toBeTruthy()
  })

  it('pie: «Registrar otro» a la izquierda, Cancelar y Registrar ingreso con el mismo alto (40 px); el primario se deshabilita sin monto', async () => {
    montar()
    await esperar()
    const modal = screen.getByRole('dialog', { name: 'Registrar ingreso' })
    const pie = modal.querySelector('.modal-pie') as HTMLElement
    expect(pie.firstElementChild?.textContent).toBe('Registrar otro')
    const botones = within(pie).getAllByRole('button')
    expect(botones.map((b) => b.textContent)).toEqual(['Cancelar', 'Registrar ingreso'])
    expect(botones[1].className).toMatch(/primario/)
    expect(botones[0].className).toMatch(/secundario/)
    expect((botones[1] as HTMLButtonElement).disabled).toBe(true)
    expect(regla('.ingreso-rapido-modal .modal-pie button')).toMatch(/height:\s*40px/)
    expect(regla('.ingreso-rapido-modal .modal-pie')).toMatch(/gap:\s*8px/)
    expect(regla('.ingreso-rapido-modal .modal-pie')).toMatch(/align-items:\s*center/)
  })

  it('sin «Registrar otro»: Enter registra en la cuenta elegida, avisa y cierra', async () => {
    const { user, onCerrar, onCambio } = montar()
    await esperar()
    await user.click(chip('Bancolombia'))
    await user.type(campoMonto(), '120000')
    await user.type(screen.getByRole('textbox', { name: /Nota/ }), 'Regulador Mazda')
    await user.keyboard('{Enter}')
    await waitFor(() => expect(post).toHaveBeenCalledWith('/caja/ingresos-mostrador', { valor: 120000, cuenta_pago_id: 2, nota: 'Regulador Mazda' }))
    await waitFor(() => expect(onCerrar).toHaveBeenCalled())
    expect(mostrar).toHaveBeenCalledWith('ok', expect.stringContaining('Bancolombia'), undefined, 5000)
    expect(onCambio).toHaveBeenCalled()
  })

  it('con «Registrar otro»: limpia monto y nota, conserva la cuenta, enfoca Monto y avisa dentro de la modal', async () => {
    const { user, onCerrar } = montar()
    await esperar()
    await user.click(screen.getByRole('checkbox', { name: 'Registrar otro' }))
    await user.click(chip('Bancolombia'))
    await user.type(campoMonto(), '85000')
    await user.type(screen.getByRole('textbox', { name: /Nota/ }), 'x')
    await user.click(screen.getByRole('button', { name: 'Registrar ingreso' }))
    await waitFor(() => expect(post).toHaveBeenCalledTimes(1))
    expect((await screen.findByRole('status')).textContent).toMatch(/^Registrado: \$\s85\.000 en Bancolombia$/)
    expect(onCerrar).not.toHaveBeenCalled()
    expect(campoMonto().value).toBe('')
    expect((screen.getByRole('textbox', { name: /Nota/ }) as HTMLInputElement).value).toBe('')
    expect(chip('Bancolombia').getAttribute('aria-pressed')).toBe('true') // conserva la cuenta
    await waitFor(() => expect(document.activeElement).toBe(campoMonto()))
  })

  it('un error del servidor se muestra y no borra lo digitado', async () => {
    post.mockRejectedValueOnce({ isAxiosError: true, response: { status: 422, data: { message: 'La caja de hoy ya está cerrada.' } } })
    const { user, onCerrar } = montar()
    await esperar()
    await user.type(campoMonto(), '50000')
    await user.keyboard('{Enter}')
    expect(await screen.findByRole('alert')).toBeTruthy()
    expect(campoMonto().value).toBe('50.000')
    expect(onCerrar).not.toHaveBeenCalled()
  })

  it('Escape cierra la modal', async () => {
    const { user, onCerrar } = montar()
    await esperar()
    await user.keyboard('{Escape}')
    expect(onCerrar).toHaveBeenCalled()
  })
})
