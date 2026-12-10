import { render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { MovimientoCuenta } from '../../api/tipos'
import CeldaMovimiento, { CifraMovimiento } from './CeldaMovimiento'

// S-124 / S-73 / S-79: celda «Movimiento» del estado de cuenta.
const base = { dia: '2026-12-01', momento: '2026-12-01T10:00:00-05:00', cargo: '0', abono: '0', saldo: '0' }
const texto = (m: Partial<MovimientoCuenta>) => {
  const { container, unmount } = render(<CeldaMovimiento m={{ ...base, descripcion: '', ...m } as MovimientoCuenta} />)
  const partes = [...container.querySelectorAll('.mov-titulo, .mov-detalle')].map((e) => [...e.childNodes].map((n) => n.textContent).join('|'))
  unmount()
  return partes
}

describe('S-124: movimiento del estado de cuenta', () => {
  it('venta: número, etiqueta y tipo, sin «venta a crédito #id»', () => {
    expect(texto({ tipo: 'venta', descripcion: 'Venta a crédito #9 · factura 1512', venta_id: 9, documento: { venta_id: 9, tipo: 'factura', numero: '1512' } }))
      .toEqual(['1512|Venta a crédito', 'Factura'])
  })

  it('sin número (S-73): «Sin número» y «<Tipo> · venta #id»', () => {
    expect(texto({ tipo: 'venta', venta_id: 9, documento: { venta_id: 9, tipo: 'remision', numero: null } }))
      .toEqual(['Sin número|Venta a crédito', 'Remisión · venta #9'])
  })

  it('abono: documento al que se aplicó y la cuenta; sin documento es «Abono general»', () => {
    expect(texto({ tipo: 'abono', medio: 'transferencia', cuenta: 'Bancolombia', documento: { venta_id: 9, tipo: 'factura', numero: '1512' } })[1])
      .toBe('Aplicado a Factura 1512 · Bancolombia')
    expect(texto({ tipo: 'abono', medio: 'efectivo', documento: null })).toEqual(['Sin documento|Abono', 'Abono general · Efectivo'])
  })

  it('abono anulado: etiqueta «Anulado» y quién, cuándo y por qué', () => {
    const [titulo, , anulacion] = texto({ tipo: 'abono', medio: 'efectivo', documento: null, anulado: true, anulacion: { motivo: 'Duplicado', usuario: 'Ana', fecha: '2026-12-02T10:00:00-05:00' } })
    expect(titulo).toBe('Sin documento|Abono|Anulado')
    expect(anulacion).toContain('Duplicado')
  })

  it('cifras: abono con signo menos y raya cuando no hay valor', () => {
    const { container } = render(<><CifraMovimiento valor="200000" abono /><CifraMovimiento valor="0" /></>)
    expect(container.textContent?.replace(/\s/g, ' ')).toBe('− $ 200.000—')
  })
})
