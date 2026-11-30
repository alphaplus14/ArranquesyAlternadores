import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it } from 'vitest'
import type { CorreccionIngreso, FotoCorreccion, Ingreso, LineaCorreccionFoto } from '../../api/tipos'
import { DialogoCorrecciones } from './PanelCorreccion'

// RF-28: el historial de correcciones de un ingreso va en una modal (solo cambia la presentación).
const linea = (descuento: string): LineaCorreccionFoto => ({
  id: 5, referencia_id: 8, codigo_referencia: 'RN-4410', cantidad: 2, costo_unitario: '100000',
  descuento_porcentaje: descuento, iva_porcentaje: '19', cantidad_cubierta: 0,
})
const foto = (total: string, condicion: 'documento' | 'producto', descuentoLinea = '10'): FotoCorreccion => ({
  encabezado: { numero_documento: '22512', fecha: '2026-11-01', forma_pago: 'contado', vence_el: null, descuento_documento: '0', total, condicion_descuento: condicion },
  lineas: [linea(descuentoLinea)],
})
const correccion = (id: number, creada: string, motivo: string, antes: string, despues: string, descuentoDespues = '10'): CorreccionIngreso => ({
  id, created_at: creada, usuario: { id: 1, name: 'Ana' }, motivo,
  unidades_creadas: 2, unidades_retiradas: 1, total_anterior: antes, total_nuevo: despues,
  antes: foto(antes, 'documento'), despues: foto(despues, 'producto', descuentoDespues),
})
const ingreso = {
  id: 9, tipo: 'factura', numero_documento: '22512', estado: 'confirmado',
  correcciones: [
    correccion(1, '2026-11-10T10:00:00-05:00', 'Primera', '100000', '110000'), // el total sube
    correccion(2, '2026-11-20T10:00:00-05:00', 'Segunda', '110000', '90000', '20'), // el total baja y el descuento pasa de 10 a 20 %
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

async function abrir() {
  const u = userEvent.setup()
  render(<Prueba />)
  await u.click(screen.getByRole('button', { name: 'Correcciones (2)' }))
  return { u, modal: screen.getByRole('dialog', { name: 'Correcciones de Factura 22512' }) }
}

describe('RF-28: modal de correcciones', () => {
  it('titula con el documento y el contador, y muestra la más reciente primero, numeradas', async () => {
    const { modal } = await abrir()
    expect(modal.textContent).toContain('2 correcciones')
    const tarjetas = modal.querySelectorAll('.historial-correcciones > li')
    expect(tarjetas).toHaveLength(2)
    expect(tarjetas[0].textContent).toContain('Corrección 2 de 2')
    expect(tarjetas[0].textContent).toContain('Segunda')
    expect(tarjetas[1].textContent).toContain('Corrección 1 de 2')
    expect(tarjetas[1].textContent).toContain('Primera')
  })

  it('cada tarjeta lleva quién, las unidades como etiquetas y el cambio del total con su sentido en texto', async () => {
    const { modal } = await abrir()
    const [reciente, antigua] = Array.from(modal.querySelectorAll('.historial-correcciones > li')) as HTMLElement[]
    expect(reciente.textContent).toContain('Ana')
    expect(reciente.querySelector('.avatar')?.textContent).toBe('A')
    expect(reciente.textContent).toContain('+2 unidades')
    expect(reciente.textContent).toContain('−1 unidades')

    // 110.000 → 90.000: baja (verde) y lo dice con texto y tooltip, no solo con el color.
    const baja = reciente.querySelector('.correccion-total') as HTMLElement
    expect(baja.className).toContain('baja')
    expect(baja.textContent).toContain('Baja')
    expect(baja.getAttribute('title')).toMatch(/bajó/)
    // 100.000 → 110.000: sube (ámbar).
    const sube = antigua.querySelector('.correccion-total') as HTMLElement
    expect(sube.className).toContain('sube')
    expect(sube.textContent).toContain('Sube')
    expect(sube.getAttribute('title')).toMatch(/subió/)
  })

  it('el cuerpo es una tabla Concepto / Antes / Después y los ítems modificados resaltan solo lo que cambió', async () => {
    const { modal } = await abrir()
    const reciente = modal.querySelector('.historial-correcciones > li') as HTMLElement
    const tabla = within(reciente).getByRole('table')
    expect(within(tabla).getAllByRole('columnheader').map((c) => c.textContent)).toEqual(['Concepto', 'Antes', 'Después'])
    expect(tabla.textContent).toContain('Condición del descuento')
    expect(tabla.querySelector('.correccion-antes')).not.toBeNull()
    expect(tabla.querySelector('.correccion-despues')).not.toBeNull()

    const items = within(reciente).getByRole('region', { name: /Ítems modificados/ })
    expect(items.textContent).toContain('RN-4410')
    expect(items.textContent).toContain('−10 %')
    expect(items.textContent).toContain('−20 %')
    // Solo el descuento cambió (de −10 % a −20 %): es lo único resaltado.
    const marcas = Array.from(items.querySelectorAll('mark')).map((m) => m.textContent)
    expect(marcas).toEqual(['−20 %'])
  })

  it('cierra con Esc, con la X, con el pie «Cerrar» y con el clic fuera, y el foco vuelve al botón', async () => {
    const u = userEvent.setup()
    render(<Prueba />)
    const boton = screen.getByRole('button', { name: 'Correcciones (2)' })

    await u.click(boton)
    await u.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(document.activeElement).toBe(boton)

    await u.click(boton)
    await u.click(screen.getAllByRole('button', { name: 'Cerrar' })[0]) // la X de la cabecera
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(document.activeElement).toBe(boton)

    await u.click(boton)
    const cerrar = screen.getAllByRole('button', { name: 'Cerrar' })
    expect(cerrar).toHaveLength(2) // la X de la cabecera y el pie
    await u.click(cerrar[1])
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
    for (let k = 0; k < 6; k++) {
      await u.tab()
      expect(modal.contains(document.activeElement)).toBe(true)
    }
  })
})
