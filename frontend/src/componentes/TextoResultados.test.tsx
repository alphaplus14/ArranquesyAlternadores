import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { TextoResultados } from './BarraFiltros'

// El total visible es el del paginador: «Mostrando N de M» no se repite a la vista, pero se sigue anunciando.
describe('TextoResultados', () => {
  it('por defecto queda oculto a la vista, sin dejar espacio, y conserva el anuncio', () => {
    render(<TextoResultados mostrando={25} total={1200} de="documentos" />)
    const texto = screen.getByText('Mostrando 25 de 1.200 documentos.')
    expect(texto.getAttribute('aria-live')).toBe('polite')
    expect(texto.className).toBe('solo-lector')
  })

  it('con `visible` (tabla sin paginador o total distinto) se ve', () => {
    render(<TextoResultados visible mostrando={10} total={35} />)
    expect(screen.getByText('Mostrando 10 de 35 resultados.').className).toBe('ayuda barra-filtros-resultados')
  })
})
