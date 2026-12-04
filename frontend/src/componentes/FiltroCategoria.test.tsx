import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { useState } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// Filtro «Categoría» de Inventario (S-72, S-90): combobox con búsqueda y lista de 8 filas visibles con scroll.
const get = vi.hoisted(() => vi.fn())
vi.mock('../api/cliente', async (original) => {
  const real = await original<typeof import('../api/cliente')>()
  return { ...real, api: { ...real.api, get } }
})

import FiltroCategoria from './FiltroCategoria'

const NOMBRES = [
  'Alternadores', 'Arranques', 'Automáticos / solenoides', 'Poleas', 'Portadiodos', 'Reguladores', 'Sensores', 'Válvulas de inyección',
  ...Array.from({ length: 12 }, (_, i) => `Categoría de prueba ${i + 1}`),
]
const CATEGORIAS = NOMBRES.map((nombre, i) => ({ id: i + 1, nombre, admite_codigo_universal: false }))

beforeEach(() => {
  get.mockReset()
  get.mockImplementation(async (url: string) => (url === '/categorias' ? { data: CATEGORIAS } : { data: [] }))
})

const alCambiar = vi.fn()

function Envoltorio({ inicial = '' }: { inicial?: string }) {
  const [valor, setValor] = useState(inicial)
  return <FiltroCategoria value={valor} onChange={(id) => { alCambiar(id); setValor(id) }} />
}

async function montar(inicial = '') {
  alCambiar.mockReset()
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(<QueryClientProvider client={qc}><Envoltorio inicial={inicial} /></QueryClientProvider>)
  const usuario = userEvent.setup()
  const campo = screen.getByRole('combobox', { name: 'Categoría' }) as HTMLInputElement
  // Espera a que lleguen las categorías (el valor elegido se resuelve con ellas).
  await screen.findByRole('combobox')
  return { usuario, campo }
}
const nombresVisibles = () => within(screen.getByRole('listbox')).getAllByRole('option').map((o) => o.textContent)

describe('FiltroCategoria', () => {
  it('cerrado dice «Todas las categorías»; abierto, la primera opción es «Todas las categorías»', async () => {
    const { usuario, campo } = await montar()
    expect(campo.placeholder).toBe('Todas las categorías')
    expect(campo.value).toBe('')
    expect(screen.queryByRole('listbox')).toBeNull()

    await usuario.click(campo)
    expect(nombresVisibles()[0]).toBe('Todas las categorías')
    expect(campo.getAttribute('aria-expanded')).toBe('true')
    expect(campo.getAttribute('aria-controls')).toBe(screen.getByRole('listbox').id)
  })

  it('busca por texto sin tildes ni mayúsculas y en cualquier parte del nombre; anuncia los resultados', async () => {
    const { usuario, campo } = await montar()
    await usuario.type(campo, 'AUTOMATICOS')
    expect(nombresVisibles()).toEqual(['Automáticos / solenoides'])
    expect(screen.getByRole('status').textContent).toBe('1 resultado')

    await usuario.clear(campo)
    await usuario.type(campo, 'arr')
    expect(nombresVisibles()).toEqual(['Arranques'])

    await usuario.clear(campo)
    await usuario.type(campo, 'dor') // en cualquier parte: Alternadores, Portadiodos no (dor?), Reguladores…
    expect(nombresVisibles()).toEqual(expect.arrayContaining(['Alternadores', 'Reguladores']))
    expect(nombresVisibles()).not.toContain('Poleas')
    expect(screen.getByRole('status').textContent).toMatch(/resultados$/)
    // Mientras se busca no aparece «Todas las categorías».
    expect(nombresVisibles()).not.toContain('Todas las categorías')
  })

  it('sin coincidencias dice «Ninguna categoría coincide»', async () => {
    const { usuario, campo } = await montar()
    await usuario.type(campo, 'zzzz')
    expect(screen.getByText('Ninguna categoría coincide')).toBeTruthy()
    expect(screen.queryAllByRole('option')).toHaveLength(0)
  })

  it('con 20 categorías la lista tiene todas las filas pero muestra como máximo 8 (alto limitado con scroll)', async () => {
    const { usuario, campo } = await montar()
    await usuario.click(campo)
    expect(screen.getAllByRole('option')).toHaveLength(21) // «Todas» + 20
    const lista = document.querySelector('.selector-lista') as HTMLElement
    // 8 filas de 40 px (44 px en táctil) + el relleno; nunca más.
    expect(parseInt(lista.style.maxHeight, 10)).toBeLessThanOrEqual(8 * 44 + 10)
    expect(parseInt(lista.style.maxHeight, 10)).toBeGreaterThanOrEqual(8 * 40 + 10)
  })

  it('elegir con el clic llama onChange con el id y cierra la lista; «Todas las categorías» vuelve a vacío', async () => {
    const { usuario, campo } = await montar()
    await usuario.click(campo)
    await usuario.click(screen.getByRole('option', { name: 'Poleas' }))
    expect(alCambiar).toHaveBeenLastCalledWith('4')
    expect(campo.value).toBe('Poleas')
    expect(screen.queryByRole('listbox')).toBeNull()

    await usuario.click(campo)
    await usuario.click(screen.getByRole('option', { name: 'Todas las categorías' }))
    expect(alCambiar).toHaveBeenLastCalledWith('')
    expect(campo.value).toBe('')
  })

  it('teclado: flechas recorren, Enter elige, Esc cierra y, con texto escrito, lo limpia; Tab sale', async () => {
    const { usuario, campo } = await montar()
    campo.focus()
    await usuario.keyboard('{ArrowDown}')
    expect(screen.getByRole('listbox')).toBeTruthy()
    // Activa la primera («Todas»); dos flechas abajo → «Arranques».
    await usuario.keyboard('{ArrowDown}{ArrowDown}')
    expect(campo.getAttribute('aria-activedescendant')).toBe(screen.getByRole('option', { name: 'Arranques' }).id)
    await usuario.keyboard('{ArrowUp}{ArrowDown}{Enter}')
    expect(alCambiar).toHaveBeenLastCalledWith('2')
    expect(campo.value).toBe('Arranques')

    // Esc cierra la lista sin cambiar nada.
    await usuario.keyboard('{ArrowDown}')
    expect(screen.getByRole('listbox')).toBeTruthy()
    await usuario.keyboard('{Escape}')
    expect(screen.queryByRole('listbox')).toBeNull()
    expect(campo.value).toBe('Arranques')

    // Con texto escrito, Esc lo quita y vuelve al valor elegido.
    await usuario.clear(campo)
    await usuario.type(campo, 'sens')
    expect(nombresVisibles()).toEqual(['Sensores'])
    await usuario.keyboard('{Escape}')
    expect(screen.queryByRole('listbox')).toBeNull()
    expect(campo.value).toBe('Arranques')
    expect(alCambiar).toHaveBeenCalledTimes(1)

    // Buscar y pulsar Tab toma la opción marcada.
    await usuario.clear(campo)
    await usuario.type(campo, 'sens')
    await usuario.tab()
    expect(alCambiar).toHaveBeenLastCalledWith('7')
    expect(campo.value).toBe('Sensores')
  })

  it('el botón de limpiar solo está con una categoría elegida y vuelve a «Todas»', async () => {
    const { usuario, campo } = await montar()
    expect(screen.queryByRole('button', { name: 'Quitar la categoría elegida' })).toBeNull()
    await usuario.click(campo)
    await usuario.click(screen.getByRole('option', { name: 'Sensores' }))
    const quitar = screen.getByRole('button', { name: 'Quitar la categoría elegida' })
    await usuario.click(quitar)
    expect(alCambiar).toHaveBeenLastCalledWith('')
    expect(campo.value).toBe('')
    expect(screen.queryByRole('button', { name: 'Quitar la categoría elegida' })).toBeNull()
  })

  it('una categoría de la URL que ya no existe se muestra como «Categoría #id» y se puede quitar', async () => {
    const { usuario, campo } = await montar('999')
    await waitFor(() => expect(campo.value).toBe('Categoría #999'))
    await usuario.click(screen.getByRole('button', { name: 'Quitar la categoría elegida' }))
    expect(alCambiar).toHaveBeenLastCalledWith('')
    expect(campo.value).toBe('')
  })

  it('el nombre largo va en el title del campo y de la opción (se recorta con puntos suspensivos en pantalla)', async () => {
    const { usuario, campo } = await montar('3')
    await waitFor(() => expect(campo.value).toBe('Automáticos / solenoides'))
    expect(campo.title).toBe('Automáticos / solenoides')
    await usuario.click(campo)
    expect(screen.getByRole('option', { name: 'Automáticos / solenoides' }).getAttribute('title')).toBe('Automáticos / solenoides')
  })
})
