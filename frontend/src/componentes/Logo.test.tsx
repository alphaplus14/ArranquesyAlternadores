import { act, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { elegirTema, iniciarTema } from '../tema/tema'
import Logo from './Logo'

// S-151: el componente Logo muestra la variante del tema; la alternativa accesible solo va en la visible.
const NOMBRE = 'Arranques y Alternadores la 8va'
let oscuroDelSistema = false

beforeEach(() => {
  localStorage.clear()
  oscuroDelSistema = false
  window.matchMedia = ((q: string) => ({
    matches: oscuroDelSistema, media: q, onchange: null, addEventListener: () => {}, removeEventListener: () => {},
    addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia
  iniciarTema(null)
})
afterEach(() => document.documentElement.removeAttribute('data-tema'))

const imagenes = (c: HTMLElement) => [...c.querySelectorAll('img')]

describe('S-151: componente Logo', () => {
  it('en claro: la clara lleva la alternativa y la oscura va oculta (alt vacío y aria-hidden)', () => {
    const { container } = render(<Logo className="logo-empresa" />)
    const [claro, oscuro] = imagenes(container)
    expect(claro.getAttribute('alt')).toBe(NOMBRE)
    expect(claro.hasAttribute('aria-hidden')).toBe(false)
    expect(oscuro.getAttribute('alt')).toBe('')
    expect(oscuro.getAttribute('aria-hidden')).toBe('true')
    expect(claro.className).toContain('logo-empresa')
  })

  it('en oscuro (rol con tema): se invierte cuál lleva la alternativa', () => {
    iniciarTema('logistica')
    elegirTema('oscuro')
    const { container } = render(<Logo />)
    const [claro, oscuro] = imagenes(container)
    expect(document.documentElement.getAttribute('data-tema')).toBe('oscuro')
    expect(oscuro.getAttribute('alt')).toBe(NOMBRE)
    expect(oscuro.hasAttribute('aria-hidden')).toBe(false)
    expect(claro.getAttribute('alt')).toBe('')
    expect(claro.getAttribute('aria-hidden')).toBe('true')
  })

  it('cambia al instante al elegir el tema y declara width/height en ambas imágenes', () => {
    iniciarTema('contable')
    const { container } = render(<Logo />)
    expect(imagenes(container)[0].getAttribute('alt')).toBe(NOMBRE)
    act(() => elegirTema('oscuro'))
    expect(imagenes(container)[1].getAttribute('alt')).toBe(NOMBRE)
    const [claro, oscuro] = imagenes(container)
    expect([claro.getAttribute('width'), claro.getAttribute('height')]).toEqual(['776', '506'])
    expect([oscuro.getAttribute('width'), oscuro.getAttribute('height')]).toEqual(['1280', '280']) // horizontal 64:14
  })

  it('el src de cada tema es su archivo: claro = logo-claro, oscuro = logo-oscuro', () => {
    const { container } = render(<Logo />)
    const [claro, oscuro] = imagenes(container)
    expect(claro.getAttribute('src')).toMatch(/logo-claro/)
    expect(oscuro.getAttribute('src')).toMatch(/logo-oscuro/)
    expect(claro.getAttribute('alt')).toBe(NOMBRE) // con el tema claro, la clara es la visible y lleva alt
  })

  it('la variante visible carga con prioridad y la otra de forma diferida', () => {
    const { container } = render(<Logo />)
    expect(imagenes(container).map((i) => i.getAttribute('loading'))).toEqual(['eager', 'lazy'])
    act(() => { iniciarTema('logistica'); elegirTema('oscuro') })
    expect(imagenes(container).map((i) => i.getAttribute('loading'))).toEqual(['lazy', 'eager'])
  })

  it('sin sesión (login) sigue la preferencia: «sistema» con SO oscuro muestra el logo oscuro; el admin, siempre el claro', () => {
    oscuroDelSistema = true
    act(() => iniciarTema(null))
    const { container } = render(<Logo />)
    expect(document.documentElement.getAttribute('data-tema')).toBe('oscuro')
    expect(imagenes(container)[1].getAttribute('alt')).toBe(NOMBRE)
    act(() => iniciarTema('admin'))
    expect(document.documentElement.getAttribute('data-tema')).toBeNull()
    expect(imagenes(container)[0].getAttribute('alt')).toBe(NOMBRE)
  })
})

describe('S-151: botón de tema', () => {
  it('alterna claro/oscuro con un clic, también sin sesión (login), y no hace nada para el admin', async () => {
    const { default: BotonTema } = await import('./BotonTema')
    const { fireEvent, screen } = await import('@testing-library/react')
    act(() => iniciarTema(null))
    render(<BotonTema />)
    fireEvent.click(screen.getByRole('button', { name: 'Cambiar a tema oscuro' }))
    expect(document.documentElement.getAttribute('data-tema')).toBe('oscuro')
    fireEvent.click(screen.getByRole('button', { name: 'Cambiar a tema claro' }))
    expect(document.documentElement.getAttribute('data-tema')).toBeNull()
    act(() => iniciarTema('admin'))
    fireEvent.click(screen.getByRole('button', { name: 'Cambiar a tema oscuro' }))
    expect(document.documentElement.getAttribute('data-tema')).toBeNull()
  })
})
