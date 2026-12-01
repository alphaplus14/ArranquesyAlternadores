import { describe, expect, it } from 'vitest'
import { fechaCompacta, fechaHoraCompacta } from './fechas'

// S-125: «2026-12-01 15:46» en hora de Colombia (America/Bogota, UTC−5, 24 h) para la columna «Creado» de Compras.
describe('fechaHoraCompacta', () => {
  it('convierte un instante UTC (ISO con Z) a la hora de Bogotá', () => {
    expect(fechaHoraCompacta('2026-12-01T20:46:05.000000Z')).toBe('2026-12-01 15:46')
  })

  it('sin zona se toma como UTC (como lo guarda la base)', () => {
    expect(fechaHoraCompacta('2026-12-01 20:46:05')).toBe('2026-12-01 15:46')
  })

  it('cruza el día hacia atrás y usa 00:00 (no 24:00) a medianoche', () => {
    expect(fechaHoraCompacta('2026-12-01T03:30:00Z')).toBe('2026-11-30 22:30')
    expect(fechaHoraCompacta('2026-12-02T05:00:00Z')).toBe('2026-12-02 00:00')
  })

  it('vacío o inválido es «—»', () => {
    expect(fechaHoraCompacta(null)).toBe('—')
    expect(fechaHoraCompacta('')).toBe('—')
    expect(fechaHoraCompacta('no es una fecha')).toBe('—')
  })
})

describe('fechaCompacta (S-129)', () => {
  it('muestra solo el día en hora de Colombia, sin recortar el texto en UTC', () => {
    expect(fechaCompacta('2026-12-01T20:46:05.000000Z')).toBe('2026-12-01')
    expect(fechaCompacta('2026-12-01T03:30:00Z')).toBe('2026-11-30') // aún es el día anterior en Bogotá
    expect(fechaCompacta('2026-12-02T05:00:00Z')).toBe('2026-12-02')
  })

  it('vacío o inválido = «—»', () => {
    expect(fechaCompacta(null)).toBe('—')
    expect(fechaCompacta('no es una fecha')).toBe('—')
  })
})
