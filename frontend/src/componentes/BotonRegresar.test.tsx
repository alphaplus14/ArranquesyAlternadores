import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import { usePaginaUrl } from '../hooks/usePaginaUrl'
import { useParamUrl } from '../hooks/useParamUrl'
import BotonRegresar from './BotonRegresar'

// S-124: conservar lo que se estaba buscando al volver, y «Regresar» explícito.
function Ubicacion() { const l = useLocation(); return <p data-testid="url">{l.pathname}{l.search}</p> }

function Lista() {
  const navigate = useNavigate()
  const pagina = usePaginaUrl()
  const [, setQ] = useParamUrl('q', '', ['pagina'])
  return (
    <div>
      <button onClick={() => pagina.alCambiar(3)}>página 3</button>
      <button onClick={() => setQ('arranque')}>buscar</button>
      <button onClick={() => navigate('/detalle')}>abrir</button>
      <Ubicacion />
    </div>
  )
}
const Detalle = () => <div><BotonRegresar alternativa="/lista?q=guardada" destino="la lista" /><Ubicacion /></div>

function montar(inicial: string[]) {
  render(
    <MemoryRouter initialEntries={inicial} initialIndex={inicial.length - 1}>
      <Routes>
        <Route path="/lista" element={<Lista />} />
        <Route path="/detalle" element={<Detalle />} />
      </Routes>
    </MemoryRouter>,
  )
  return userEvent.setup()
}

describe('S-124: estado de la lista en la URL y botón Regresar', () => {
  it('la página y la búsqueda quedan en la URL; buscar vuelve a la página 1', async () => {
    const u = montar(['/lista'])
    await u.click(screen.getByText('página 3'))
    expect(screen.getByTestId('url').textContent).toBe('/lista?pagina=3')
    await u.click(screen.getByText('buscar'))
    expect(screen.getByTestId('url').textContent).toBe('/lista?q=arranque')
  })

  it('abrir un detalle y pulsar «Regresar» vuelve a la lista con su búsqueda y página', async () => {
    const u = montar(['/lista'])
    await u.click(screen.getByText('página 3'))
    await u.click(screen.getByText('buscar'))
    await u.click(screen.getByText('página 3'))
    await u.click(screen.getByText('abrir'))
    await u.click(screen.getByRole('button', { name: 'Regresar a la lista' }))
    expect(screen.getByTestId('url').textContent).toBe('/lista?q=arranque&pagina=3')
  })

  it('entrando directo al detalle (sin historial) lleva a la lista guardada', async () => {
    const u = montar(['/detalle'])
    await u.click(screen.getByRole('button', { name: 'Regresar a la lista' }))
    expect(screen.getByTestId('url').textContent).toBe('/lista?q=guardada')
  })
})

describe('S-146: «Regresar» compacto en listas (soloConHistorial)', () => {
  function Pantalla() { return <div><BotonRegresar soloConHistorial alternativa="/lista" destino="la lista" /><Ubicacion /></div> }
  function montarSolo(inicial: string[]) {
    render(
      <MemoryRouter initialEntries={inicial} initialIndex={inicial.length - 1}>
        <Routes><Route path="/lista" element={<Ubicacion />} /><Route path="/pantalla" element={<Pantalla />} /></Routes>
      </MemoryRouter>,
    )
  }
  it('sin historial interno no se muestra', () => {
    montarSolo(['/pantalla'])
    expect(screen.queryByRole('button', { name: /Regresar/ })).toBeNull()
  })
  it('con historial interno se muestra y vuelve un paso atrás', async () => {
    montarSolo(['/lista?q=x', '/pantalla'])
    await userEvent.click(screen.getByRole('button', { name: 'Regresar a la lista' }))
    expect(screen.getByTestId('url').textContent).toBe('/lista?q=x')
  })
})

describe('S-173: «Regresar» es solo una flecha', () => {
  it('no muestra texto, pero conserva el nombre accesible y el título', async () => {
    render(
      <MemoryRouter initialEntries={['/lista', '/detalle']} initialIndex={1}>
        <Routes><Route path="/detalle" element={<BotonRegresar alternativa="/lista" destino="la lista" />} /></Routes>
      </MemoryRouter>,
    )
    const boton = screen.getByRole('button', { name: 'Regresar a la lista' })
    expect(boton.textContent).toBe('')
    expect(boton.getAttribute('title')).toBe('Regresar a la lista')
    expect(boton.querySelector('svg')).not.toBeNull()
    expect(boton.className).toContain('boton-volver-flecha')
  })
})
