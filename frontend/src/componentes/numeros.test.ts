import { describe, expect, it } from 'vitest'
import { formatearDinero, leerNumero } from './numeros'

describe('leerNumero (S-67, formato es-CO)', () => {
  it('lee miles con punto y decimales con coma', () => {
    expect(leerNumero('72.500,50')).toBe(72500.5)
    expect(leerNumero('1.250.000')).toBe(1250000)
  })
  it('un punto seguido de 1 o 2 dígitos sin coma son decimales; de 3, miles', () => {
    expect(leerNumero('85000.5')).toBe(85000.5)
    expect(leerNumero('85.000')).toBe(85000)
  })
  it('ignora $ y espacios y una coma final a medio escribir', () => {
    expect(leerNumero('$ 1.250,')).toBe(1250)
  })
  it('vacío es null; inválido, negativo o con más de 2 decimales es NaN', () => {
    expect(leerNumero('  ')).toBeNull()
    expect(leerNumero('abc')).toBeNaN()
    expect(leerNumero('-5')).toBeNaN()
    expect(leerNumero('1,234')).toBeNaN()
  })
})

describe('formatearDinero (S-67)', () => {
  it('agrupa miles mientras se digita', () => {
    expect(formatearDinero('1250000')).toBe('1.250.000')
  })
  it('conserva la primera coma y máximo 2 decimales', () => {
    expect(formatearDinero('1250,567')).toBe('1.250,56')
    expect(formatearDinero('12,3,4')).toBe('12,34')
  })
  it('un punto al final (teclado numérico) se toma como coma', () => {
    expect(formatearDinero('1250.')).toBe('1.250,')
  })
  it('quita ceros a la izquierda y caracteres que no son dígitos', () => {
    expect(formatearDinero('007')).toBe('7')
    expect(formatearDinero('$ 1a2')).toBe('12')
    expect(formatearDinero(',5')).toBe('0,5')
  })
  it('es compatible con leerNumero', () => {
    expect(leerNumero(formatearDinero('1250000,5'))).toBe(1250000.5)
  })
})
