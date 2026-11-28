import { describe, expect, it } from 'vitest'
import { calcularDv, dvDeNit, nitConDv, separarNit } from './digitoVerificacion'

// Misma tabla que backend/tests/Feature/S1xxDvNitProveedorTest.php (paridad con el backend).
const TABLA: Array<[string, number]> = [
  ['800197268', 4], ['860002400', 2], ['899999999', 1], ['899999001', 7], ['890900608', 9],
  ['860034313', 7], ['890903938', 8], ['899999068', 1], ['900123456', 8], ['12345678', 8],
  ['1', 8], ['5', 7], ['000000000000001', 8], ['123456789012345', 2],
  ['10001', 0], ['10005', 1],
]

describe('RF-04 / RF-20: dígito de verificación del NIT (paridad con el backend)', () => {
  it.each(TABLA)('calcularDv(%s) = %i', (base, dv) => {
    expect(calcularDv(base)).toBe(dv)
  })

  it('dvDeNit solo calcula con 5 a 15 dígitos de base', () => {
    expect(dvDeNit('1234')).toBeNull()
    expect(dvDeNit('12345')).toBe(calcularDv('12345'))
    expect(dvDeNit('1234567890123456')).toBeNull()
    expect(dvDeNit('900.123.456')).toBe(8)
    expect(dvDeNit('')).toBeNull()
  })

  it('separarNit toma el DV solo con guion final de un dígito', () => {
    expect(separarNit('900.123.456-8')).toEqual({ base: '900123456', dv: 8 })
    expect(separarNit('900-123-456')).toEqual({ base: '900123456', dv: null })
    expect(dvDeNit('900123456-8')).toBe(8)
  })

  it('nitConDv muestra el NIT con su DV', () => {
    expect(nitConDv('900123456', 8)).toBe('900123456-8')
    expect(nitConDv('900.123.456-8', 8)).toBe('900.123.456-8')
    expect(nitConDv('900.123.456', 8)).toBe('900.123.456-8')
    expect(nitConDv('800.1', null)).toBe('800.1')
  })
})
