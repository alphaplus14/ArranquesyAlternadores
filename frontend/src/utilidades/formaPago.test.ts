import { describe, expect, it } from 'vitest'
import { aPagos, evaluarPago, nuevaFila } from './formaPago'

describe('evaluarPago (RF-24, S-48)', () => {
  it('listo cuando la suma de las filas es exactamente el total', () => {
    const r = evaluarPago([nuevaFila(1, '60.000'), nuevaFila(2, '40.000')], '100000')
    expect(r).toMatchObject({ diferencia: 0, invalida: false, repetida: false, listo: true })
  })
  it('falta (diferencia > 0) o sobra (< 0), en centavos', () => {
    expect(evaluarPago([nuevaFila(1, '99.999,99')], '100000').diferencia).toBe(1)
    expect(evaluarPago([nuevaFila(1, '100.000,50')], '100000').diferencia).toBe(-50)
    expect(evaluarPago([nuevaFila(1, '90.000')], '100000').listo).toBe(false)
  })
  it('una fila sin cuenta, sin valor o con valor 0 es inválida', () => {
    expect(evaluarPago([nuevaFila('', '100.000')], '100000').invalida).toBe(true)
    expect(evaluarPago([nuevaFila(1, '')], '100000').invalida).toBe(true)
    expect(evaluarPago([nuevaFila(1, '0')], '0').listo).toBe(false)
  })
  it('no admite la misma cuenta dos veces', () => {
    const r = evaluarPago([nuevaFila(1, '50.000'), nuevaFila(1, '50.000')], '100000')
    expect(r.repetida).toBe(true)
    expect(r.listo).toBe(false)
  })
  it('sin filas no está listo', () => {
    expect(evaluarPago([], '0').listo).toBe(false)
  })
})

describe('aPagos', () => {
  it('convierte las filas al contrato del backend', () => {
    const fila = { ...nuevaFila(3, '72.500,50'), referencia: '  A1 ' }
    expect(aPagos([fila, nuevaFila(4, '10')])).toEqual([
      { cuenta_pago_id: 3, valor: 72500.5, referencia: 'A1' },
      { cuenta_pago_id: 4, valor: 10, referencia: null },
    ])
  })
})
