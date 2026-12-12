import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import BotonFila from './BotonFila'

describe('BotonFila: variantes de acción', () => {
  it('desactivar, quitar y anular usan el estilo de peligro; activar y editar, secundario', () => {
    render(<MemoryRouter><>
      <BotonFila variante="desactivar" descripcion="Desactivar · a" />
      <BotonFila variante="quitar" descripcion="Quitar · b" />
      <BotonFila variante="anular" descripcion="Anular · c" />
      <BotonFila variante="activar" descripcion="Activar · d" />
      <BotonFila variante="editar" descripcion="Editar · e" />
    </></MemoryRouter>)
    for (const n of ['Desactivar · a', 'Quitar · b', 'Anular · c']) expect(screen.getByRole('button', { name: n }).className).toContain('boton-fila-anular')
    for (const n of ['Activar · d', 'Editar · e']) {
      const c = screen.getByRole('button', { name: n }).className
      expect(c).toContain('secundario'); expect(c).not.toContain('boton-fila-anular')
    }
  })

  it('solo el icono conserva el nombre en el botón y el tono de la acción', () => {
    render(<MemoryRouter><>
      <BotonFila variante="editar" soloIcono descripcion="Renombrar · Efectivo" />
      <BotonFila variante="desactivar" soloIcono descripcion="Desactivar · Efectivo" />
      <BotonFila variante="activar" soloIcono descripcion="Activar · Efectivo" />
    </></MemoryRouter>)
    expect(screen.getByRole('button', { name: 'Renombrar · Efectivo' }).className).toContain('editar')
    expect(screen.getByRole('button', { name: 'Desactivar · Efectivo' }).className).toContain('peligro')
    expect(screen.getByRole('button', { name: 'Activar · Efectivo' }).className).toContain('ok')
    expect(screen.queryByText('Renombrar')).toBeNull()
  })

  it('guardar es primario, disabled no dispara y expandido pone aria-expanded', async () => {
    const alClic = vi.fn()
    render(<><BotonFila variante="guardar" descripcion="Guardar" onClick={alClic} /><BotonFila variante="ver" descripcion="Ver" disabled onClick={alClic} expandido={false} /></>)
    const g = screen.getByRole('button', { name: 'Guardar' })
    expect(g.className).toContain('primario')
    await userEvent.click(g)
    await userEvent.click(screen.getByRole('button', { name: 'Ver' }))
    expect(alClic).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('button', { name: 'Ver' }).getAttribute('aria-expanded')).toBe('false')
  })
})

describe('S-124: «Ver» solo con icono', () => {
  it('conserva el nombre accesible, el tooltip y el estilo secundario, sin texto', () => {
    render(<MemoryRouter><>
      <BotonFila variante="ver" cuadrado title="Ver venta" descripcion="Ver la venta F-1" />
      <BotonFila variante="ver" cuadrado title="Ver cliente" to="/cartera/7" descripcion="Ver la cartera de Taller" />
    </></MemoryRouter>)

    for (const el of [screen.getByRole('button', { name: 'Ver la venta F-1' }), screen.getByRole('link', { name: 'Ver la cartera de Taller' })]) {
      expect(el.textContent).toBe('')
      expect(el.querySelector('svg')).not.toBeNull()
      expect(el.className).toContain('secundario boton-fila boton-cuadrado')
    }
    expect(screen.getByRole('button').getAttribute('title')).toBe('Ver venta')
    expect(screen.getByRole('link').getAttribute('href')).toBe('/cartera/7')
  })
})
