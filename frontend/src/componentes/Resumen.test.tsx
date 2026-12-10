import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { readFileSync } from 'node:fs'
import { beforeEach, describe, expect, it } from 'vitest'
import Resumen from './Resumen'

// S-124: resumen en una línea, sin el título «Resumen», con el detalle opcional.
beforeEach(() => localStorage.clear())
const datos = <span>Saldo <strong>$ 10</strong></span>

describe('S-124: resumen en una línea', () => {
  it('sin título; el detalle se abre y los datos de la línea siguen a la vista', async () => {
    render(<Resumen clave="r" linea compacto={datos}><p>Detalle</p></Resumen>)
    expect(document.querySelector('.resumen-titulo')).toBeNull()
    const boton = screen.getByRole('button', { name: /Saldo/ })
    expect(boton.getAttribute('aria-expanded')).toBe('false')
    await userEvent.setup().click(boton)
    expect(screen.getByText('Detalle')).toBeTruthy()
    expect(screen.getByText('$ 10')).toBeTruthy()
  })

  it('sin detalle no hay botón que abrir', () => {
    render(<Resumen clave="r" linea compacto={datos} />)
    expect(screen.queryByRole('button')).toBeNull()
    expect(screen.getByRole('group', { name: 'Resumen' }).textContent).toContain('Saldo')
  })

  it('la línea mide unos 34 px', () => {
    expect(readFileSync('src/index.css', 'utf8')).toMatch(/\.resumen-linea \.resumen-barra \{[^}]*min-height: 34px/)
  })

  it('`bajo` solo añade su clase: los mismos elementos, a media altura', () => {
    localStorage.setItem('r', '1')
    render(<Resumen clave="r" linea bajo compacto={datos}><p>Detalle</p></Resumen>)
    expect(document.querySelector('.resumen')?.className).toBe('resumen resumen-linea resumen-bajo abierto')
    expect(screen.getByText('$ 10')).toBeTruthy()
    expect(screen.getByText('Detalle')).toBeTruthy()
  })

  it('sin `linea`, el resumen de las demás pantallas conserva su título', () => {
    render(<Resumen clave="r" compacto={datos}><p>Detalle</p></Resumen>)
    expect(document.querySelector('.resumen-titulo')?.textContent).toBe('Resumen')
  })
})
