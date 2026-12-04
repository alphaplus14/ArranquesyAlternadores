import { render, screen } from '@testing-library/react'
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import NombreTitular from './NombreTitular'

// RF-29: nombre de proveedor/cliente en las tablas del módulo contable.
describe('NombreTitular', () => {
  it('muestra el nombre con la clase semibold y el nombre completo en title', () => {
    render(<NombreTitular nombre="Proveedor Uno" />)
    const n = screen.getByText('Proveedor Uno')
    expect(n.className).toBe('nombre-titular')
    expect(n.getAttribute('title')).toBe('Proveedor Uno')
  })

  it('todas las tablas contables lo usan (sin nombres sueltos en celdas)', () => {
    for (const f of ['Saldos', 'Vencimientos', 'RecaudoCartera', 'Informes']) {
      expect(readFileSync(`src/paginas/contable/${f}.tsx`, 'utf8'), f).toContain('<NombreTitular')
    }
  })
})
