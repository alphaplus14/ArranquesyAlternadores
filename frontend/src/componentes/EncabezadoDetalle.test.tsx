import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation, Link } from 'react-router-dom'
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import EncabezadoDetalle from './EncabezadoDetalle'

// S-124: encabezado de detalle compartido: «Regresar» conserva el estado de la lista.
function Ubicacion() {
  const { pathname, search } = useLocation()
  return <p data-testid="ubicacion">{pathname}{search}</p>
}

function abrir(entrada: string) {
  render(
    <MemoryRouter initialEntries={[entrada]}>
      <Ubicacion />
      <Routes>
        <Route path="/lista" element={<Link to="/detalle">Entrar</Link>} />
        <Route path="/detalle" element={<EncabezadoDetalle alternativa="/lista?q=ana" destino="Cartera" icono="persona" titulo="Ana" detalle="Doc. 1"><button type="button">Registrar abono</button></EncabezadoDetalle>} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('S-124: encabezado de detalle', () => {
  it('desde la lista, «Regresar» vuelve con sus filtros y página', async () => {
    abrir('/lista?q=ana&pagina=2')
    const u = userEvent.setup()
    await u.click(screen.getByRole('link', { name: 'Entrar' }))
    await u.click(screen.getByRole('button', { name: 'Regresar a Cartera' }))
    expect(screen.getByTestId('ubicacion').textContent).toBe('/lista?q=ana&pagina=2')
  })

  it('entrando directo va a la lista de origen con los filtros que guardó', async () => {
    abrir('/detalle')
    await userEvent.setup().click(screen.getByRole('button', { name: 'Regresar a Cartera' }))
    expect(screen.getByTestId('ubicacion').textContent).toBe('/lista?q=ana')
  })

  it('nombre, datos y acción principal en la misma línea', () => {
    abrir('/detalle')
    const linea = document.querySelector('.cuenta-encabezado') as HTMLElement
    expect(linea.querySelector('h1')?.textContent).toBe('Ana')
    expect(linea.textContent).toContain('Doc. 1')
    expect(linea.contains(screen.getByRole('button', { name: 'Registrar abono' }))).toBe(true)
    const css = readFileSync('src/index.css', 'utf8')
    expect(css).toMatch(/\.cuenta-encabezado \.cuenta-acciones \{[^}]*margin-left: auto/)
  })
})
