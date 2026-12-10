import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { readFileSync } from 'node:fs'
import { beforeEach, describe, expect, it } from 'vitest'
import Resumen from './Resumen'

// S-124: resumen en una línea, sin el título «Resumen», con el detalle opcional.
beforeEach(() => localStorage.clear())
const datos = <span>Saldo <strong>$ 10</strong></span>

describe('S-124: resumen en una línea', () => {
  it('cerrado muestra los montos; abierto, solo «Resumen» y el chevron; al cerrar vuelven', async () => {
    render(<Resumen clave="r" linea compacto={datos}><p>Detalle</p></Resumen>)
    const u = userEvent.setup()
    const boton = screen.getByRole('button', { name: /Saldo/ })
    expect(boton.getAttribute('aria-expanded')).toBe('false')
    await u.click(boton)
    expect(screen.getByText('Detalle')).toBeTruthy()
    expect(screen.queryByText('$ 10')).toBeNull()
    expect(boton.textContent).toBe('Resumen')
    expect(boton.querySelector('.resumen-chevron')).not.toBeNull()
    await u.click(boton)
    expect(screen.getByText('$ 10')).toBeTruthy()
    expect(screen.queryByText('Detalle')).toBeNull()
  })

  it('el detalle es una fila baja de bloques de igual ancho, sin cuadros de icono', () => {
    const css = readFileSync('src/index.css', 'utf8')
    expect(css).toMatch(/\.resumen\.resumen-linea\.abierto \.medidas \{[^}]*grid-auto-flow: column[^}]*grid-auto-columns: minmax\(0, 1fr\)/)
    expect(css).toMatch(/\.resumen\.resumen-linea \.medidas \.medida \{[^}]*min-height: 0/)
    expect(css).toMatch(/\.resumen\.resumen-linea \.medida-etiqueta \{[^}]*font-size: 12px/)
    expect(css).toMatch(/\.resumen\.resumen-linea \.medida-numero \{[^}]*font-size: 18px[^}]*font-weight: 600/)
    expect(css).toMatch(/\.resumen\.resumen-linea \.medida-icono \{ display: none; \}/)
  })

  it('sin detalle no hay botón que abrir', () => {
    render(<Resumen clave="r" linea compacto={datos} />)
    expect(screen.queryByRole('button')).toBeNull()
    expect(screen.getByRole('group', { name: 'Resumen' }).textContent).toContain('Saldo')
  })

  it('la línea mide unos 34 px', () => {
    expect(readFileSync('src/index.css', 'utf8')).toMatch(/\.resumen-linea \.resumen-barra \{[^}]*min-height: 34px/)
  })

  it('sin `linea`, el resumen de las demás pantallas conserva su título', () => {
    render(<Resumen clave="r" compacto={datos}><p>Detalle</p></Resumen>)
    expect(document.querySelector('.resumen-titulo')?.textContent).toBe('Resumen')
  })
})
