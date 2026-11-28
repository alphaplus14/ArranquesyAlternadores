import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import ErrorCarga from './ErrorCarga'

describe('ErrorCarga (S-65)', () => {
  it('muestra un aviso fijo y reintenta al pulsar el botón', async () => {
    const reintentar = vi.fn()
    render(<ErrorCarga onReintentar={reintentar} />)
    expect(screen.getByRole('alert').textContent).toContain('No se pudo cargar la información.')
    await userEvent.click(screen.getByRole('button', { name: 'Reintentar' }))
    expect(reintentar).toHaveBeenCalledTimes(1)
  })
})
