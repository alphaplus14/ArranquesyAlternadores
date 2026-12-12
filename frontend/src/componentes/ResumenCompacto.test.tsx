import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { readFileSync } from 'node:fs'
import { beforeEach, describe, expect, it } from 'vitest'
import ResumenCompacto from './ResumenCompacto'

// RF-29 (S-97): componente compartido de resumen compacto de los informes.
const hoja = readFileSync('src/componentes/resumenCompacto.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
const css = (sel: string) => [...hoja.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter((m) => m[1].split(',').some((x) => x.trim() === sel)).map((m) => m[2]).join(' ')

const INDICADORES = [
  { etiqueta: 'Recuperado', valor: '$ 1.200.000', tono: 'verde' as const, icono: 'billetera' as const, principal: true },
  { etiqueta: 'Abonos', valor: '12', subtitulo: 'en el período con un texto muy largo', titulo: 'Texto completo del subtítulo', tono: 'azul' as const, icono: 'caja' as const },
  { etiqueta: 'Clientes', valor: '5', tono: 'azul' as const },
]

beforeEach(() => localStorage.clear())

describe('ResumenCompacto', () => {
  it('muestra el principal y los de apoyo en una sola lista, con etiqueta y cifra', () => {
    render(<ResumenCompacto clave="t-resumen" etiqueta="Resumen de prueba" indicadores={INDICADORES} />)
    const items = screen.getAllByRole('listitem')
    expect(items).toHaveLength(3)
    expect(items[0].className).toContain('principal')
    expect(items[0].textContent).toContain('Recuperado')
    expect(items[0].textContent).toContain('$ 1.200.000')
    expect(items[1].className).not.toContain('principal')
    expect(items[0].className).toContain('tono-verde')
    expect(screen.getByRole('region', { name: 'Resumen de prueba' })).toBeTruthy()
  })

  it('el subtítulo es de una línea (nowrap + elipsis) y el texto completo va en title', () => {
    render(<ResumenCompacto clave="t-resumen" etiqueta="r" indicadores={INDICADORES} />)
    expect(screen.getByText('en el período con un texto muy largo').getAttribute('title')).toBe('Texto completo del subtítulo')
    expect(css('.indicador-sub')).toMatch(/white-space:\s*nowrap/)
    expect(css('.indicador-sub')).toMatch(/text-overflow:\s*ellipsis/)
    expect(css('.indicador-resumen.principal .indicador-valor')).toMatch(/font-size:\s*1\.4rem/)
    expect(css('.indicador-valor')).toMatch(/font-size:\s*1\.05rem/)
  })

  it('ocultar quita la fila y los detalles, y mostrar los devuelve; el estado se recuerda', async () => {
    const u = userEvent.setup()
    const { unmount } = render(<ResumenCompacto clave="t-resumen" etiqueta="r" indicadores={INDICADORES}><p>detalle por cuenta</p></ResumenCompacto>)
    expect(screen.getByText('detalle por cuenta')).toBeTruthy()
    await u.click(screen.getByRole('button', { name: 'Ocultar resumen' }))
    expect(screen.queryAllByRole('listitem')).toHaveLength(0)
    expect(screen.queryByText('detalle por cuenta')).toBeNull()
    expect(screen.getByRole('button', { name: 'Mostrar resumen' }).getAttribute('aria-expanded')).toBe('false')
    unmount()
    render(<ResumenCompacto clave="t-resumen" etiqueta="r" indicadores={INDICADORES} />) // otra visita: sigue oculto
    expect(screen.queryAllByRole('listitem')).toHaveLength(0)
    await u.click(screen.getByRole('button', { name: 'Mostrar resumen' }))
    expect(screen.getAllByRole('listitem')).toHaveLength(3)
  })

  it('con el resumen oculto, el botón no apunta con aria-controls a un id que no existe', async () => {
    const u = userEvent.setup()
    render(<ResumenCompacto clave="t-resumen" etiqueta="r" indicadores={INDICADORES} />)
    const boton = () => screen.getByRole('button', { name: /resumen/i })
    expect(boton().getAttribute('aria-controls')).toBe('t-resumen')
    expect(document.getElementById('t-resumen')).toBeTruthy()
    await u.click(boton())
    expect(document.getElementById('t-resumen')).toBeNull()
    expect(boton().hasAttribute('aria-controls')).toBe(false)
  })

  it('usa las variables del tema (sin colores sueltos) y pasa a otra fila si no cabe', () => {
    expect(hoja).not.toMatch(/#[0-9a-fA-F]{3,6}\b/)
    expect(css('.resumen-compacto-indicadores')).toMatch(/flex-wrap:\s*wrap/)
    expect(css('.tono-verde .indicador-icono')).toMatch(/var\(--ok\)/)
    expect(css('.tono-rojo .indicador-icono')).toMatch(/var\(--peligro\)/)
  })
})
