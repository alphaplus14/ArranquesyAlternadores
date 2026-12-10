import { render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('../api/cliente', () => ({ api: { patch: vi.fn() }, mensajeError: () => 'error' }))

import DialogoPreferencias from './DialogoPreferencias'
import { iniciarPreferencias } from './preferencias'

function abrir(rol: 'admin' | 'logistica' | 'contable', preferencias: Record<string, unknown> = {}) {
  iniciarPreferencias(rol, preferencias)
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <DialogoPreferencias onCerrar={() => {}} />
    </QueryClientProvider>,
  )
}

afterEach(() => {
  iniciarPreferencias(null)
})

describe('S-176: diálogo de Preferencias por rol', () => {
  it('S-176 admin: no muestra «Color» ni «Filas por página», pero sí tamaño de letra, densidad y menú', () => {
    abrir('admin', { acento: 'verde', filas_por_pagina: 50 })

    expect(screen.queryByText('Color')).toBeNull()
    expect(screen.queryByText('Filas por página')).toBeNull()
    expect(screen.queryByRole('radiogroup', { name: 'Color' })).toBeNull()
    expect(screen.getByText('Tamaño de letra')).not.toBeNull()
    expect(screen.getByText('Densidad')).not.toBeNull()
    expect(screen.getByRole('switch')).not.toBeNull()
  })

  it('S-176 logística: muestra «Color» y «Filas por página» como siempre', () => {
    abrir('logistica')

    expect(screen.getByText('Color')).not.toBeNull()
    expect(screen.getByText('Filas por página')).not.toBeNull()
    expect(screen.getByRole('radiogroup', { name: 'Color' })).not.toBeNull()
  })

  it('S-176 contable: muestra «Color» y «Filas por página» como siempre', () => {
    abrir('contable')

    expect(screen.getByText('Color')).not.toBeNull()
    expect(screen.getByText('Filas por página')).not.toBeNull()
    expect(screen.getByRole('radiogroup', { name: 'Color' })).not.toBeNull()
  })
})
