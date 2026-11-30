import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it } from 'vitest'
import type { CorreccionIngreso, FotoCorreccion, Ingreso } from '../../api/tipos'
import { DialogoCorrecciones } from './PanelCorreccion'

// RF-28: el historial de correcciones de un ingreso va en una modal (solo cambia la presentación).
const foto = (total: string, condicion: 'documento' | 'producto'): FotoCorreccion => ({
  encabezado: { numero_documento: '22512', fecha: '2026-11-01', forma_pago: 'contado', vence_el: null, descuento_documento: '0', total, condicion_descuento: condicion },
  lineas: [],
})
const correccion = (id: number, creada: string, motivo: string, antes: string, despues: string): CorreccionIngreso => ({
  id, created_at: creada, usuario: { id: 1, name: 'Ana' }, motivo,
  unidades_creadas: 2, unidades_retiradas: 1, total_anterior: antes, total_nuevo: despues,
  antes: foto(antes, 'documento'), despues: foto(despues, 'producto'),
})
const ingreso = {
  id: 9, tipo: 'factura', numero_documento: '22512', estado: 'confirmado',
  correcciones: [
    correccion(1, '2026-11-10T10:00:00-05:00', 'Primera', '100000', '110000'),
    correccion(2, '2026-11-20T10:00:00-05:00', 'Segunda', '110000', '120000'),
  ],
} as unknown as Ingreso

function Prueba() {
  const [abierto, setAbierto] = useState(false)
  return (
    <>
      <button type="button" onClick={() => setAbierto(true)}>Correcciones (2)</button>
      {abierto && <DialogoCorrecciones ingreso={ingreso} onCerrar={() => setAbierto(false)} />}
    </>
  )
}

describe('RF-28: modal de correcciones', () => {
  it('titula con el documento, muestra la más reciente primero y el detalle de cada una', async () => {
    render(<Prueba />)
    await userEvent.setup().click(screen.getByRole('button', { name: 'Correcciones (2)' }))
    const modal = screen.getByRole('dialog', { name: 'Correcciones de Factura 22512' })
    const items = modal.querySelectorAll('.historial-correcciones > li')
    expect(items).toHaveLength(2)
    expect(items[0].textContent).toContain('Segunda')
    expect(items[1].textContent).toContain('Primera')
    expect(items[0].textContent).toContain('Unidades +2 / −1')
    expect(items[0].textContent).toContain('Condición del descuento')
  })

  it('cierra con Esc, con la X y con el clic fuera, y el foco vuelve al botón', async () => {
    const u = userEvent.setup()
    render(<Prueba />)
    const boton = screen.getByRole('button', { name: 'Correcciones (2)' })

    await u.click(boton)
    await u.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(document.activeElement).toBe(boton)

    await u.click(boton)
    await u.click(screen.getByRole('button', { name: 'Cerrar' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(document.activeElement).toBe(boton)

    await u.click(boton)
    const fondo = screen.getByRole('dialog').parentElement as HTMLElement
    await u.pointer([{ keys: '[MouseLeft>]', target: fondo }, { keys: '[/MouseLeft]', target: fondo }])
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('mientras está abierta, Tab no saca el foco de la modal', async () => {
    const u = userEvent.setup()
    render(<Prueba />)
    await u.click(screen.getByRole('button', { name: 'Correcciones (2)' }))
    const modal = screen.getByRole('dialog')
    for (let k = 0; k < 4; k++) {
      await u.tab()
      expect(modal.contains(document.activeElement)).toBe(true)
    }
  })
})
