import { useState } from 'react'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it } from 'vitest'
import { AvisosProvider } from './Avisos'
import { Alerta, BotonCentroAlertas } from './CentroAlertas'

// S-158: la campana vive en la barra superior (Layout) y está siempre visible.
function Barra({ conAlerta = false }: { conAlerta?: boolean }) {
  const [protegida, setProtegida] = useState(conAlerta)
  return (
    <div>
      <header className="barra-superior"><BotonCentroAlertas /><button>usuario</button></header>
      <button onClick={() => setProtegida(true)}>caja cerrada</button>
      {protegida && <Alerta tono="atencion">La caja de hoy está cerrada.</Alerta>}
    </div>
  )
}

const montar = (ui: React.ReactNode) => { render(<MemoryRouter><AvisosProvider>{ui}</AvisosProvider></MemoryRouter>); return userEvent.setup() }
const campana = () => screen.getByRole('button', { name: /^Alertas, / })
const raiz = () => document.querySelector<HTMLElement>('.centro-alertas')!

describe('campana del centro de alertas en la barra (S-158)', () => {
  beforeEach(() => { sessionStorage.clear() })

  it('está en la barra y visible con 0 alertas, y no hay botón flotante', () => {
    montar(<Barra />)
    expect(campana().closest('header.barra-superior')).not.toBeNull()
    expect(campana().getAttribute('aria-label')).toBe('Alertas, 0 activas')
    expect(raiz().classList.contains('vacio')).toBe(false)
    expect(document.querySelectorAll('.centro-boton')).toHaveLength(1)
    expect(raiz().querySelector('.centro-boton')).toBeNull()
  })

  it('al pulsarla con 0 alertas abre el panel con el mensaje de vacío', async () => {
    const u = montar(<Barra />)
    await u.click(campana())
    expect(campana().getAttribute('aria-expanded')).toBe('true')
    expect(campana().getAttribute('aria-controls')).toBe(screen.getByRole('region', { name: 'Alertas activas' }).id)
    expect(screen.getByText('No hay alertas por ahora.')).toBeTruthy()
  })

  it('una alerta que protege la operación la abre sola', async () => {
    const u = montar(<Barra />)
    await u.click(screen.getByText('caja cerrada'))
    expect(await screen.findByText('La caja de hoy está cerrada.')).toBeTruthy()
    await waitFor(() => expect(campana().getAttribute('aria-expanded')).toBe('true'))
    expect(campana().getAttribute('aria-label')).toBe('Alertas, 1 activa')
    expect(screen.queryByText('No hay alertas por ahora.')).toBeNull()
  })

  it('Escape cierra el panel y devuelve el foco a la campana', async () => {
    const u = montar(<Barra />)
    await u.click(campana())
    screen.getByRole('button', { name: 'Cerrar alertas' }).focus()
    await u.keyboard('{Escape}')
    expect(campana().getAttribute('aria-expanded')).toBe('false')
    expect(document.activeElement).toBe(campana())
  })

  it('sin la barra (Login, páginas legales) sigue el botón flotante', () => {
    montar(<p>Login</p>)
    expect(raiz().querySelector('.centro-boton')).not.toBeNull()
    expect(raiz().classList.contains('vacio')).toBe(true)
  })

  it('al quitarse la campana de la barra vuelve el botón flotante', () => {
    const { unmount } = render(<MemoryRouter><AvisosProvider><Barra /></AvisosProvider></MemoryRouter>)
    unmount()
    montar(<p>Login</p>)
    expect(document.querySelectorAll('.centro-boton')).toHaveLength(1)
  })
})
