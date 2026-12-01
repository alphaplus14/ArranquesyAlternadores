import { describe, expect, it } from 'vitest'
import { fechaCreacion, fechaHoraCompacta } from './fechas'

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

// S-125: la columna «Creado» muestra solo el día, calculado en America/Bogota (no en UTC).
describe('fechaCreacion', () => {
  it('muestra el día de Colombia de un instante UTC', () => {
    expect(fechaCreacion('2026-12-01T20:46:05.000000Z')).toBe('2026-12-01')
  })

  it('un registro creado de noche no aparece con el día siguiente (UTC ya es el 2)', () => {
    // 8:30 p. m. del 1 de diciembre en Bogotá = 01:30 del 2 de diciembre en UTC.
    expect(fechaCreacion('2026-12-02T01:30:00Z')).toBe('2026-12-01')
    expect(fechaCreacion('2026-12-02 01:30:00')).toBe('2026-12-01') // sin zona = UTC, como lo guarda la base
    // El límite: a las 00:00 de Bogotá (05:00 UTC) ya es el día nuevo.
    expect(fechaCreacion('2026-12-02T04:59:59Z')).toBe('2026-12-01')
    expect(fechaCreacion('2026-12-02T05:00:00Z')).toBe('2026-12-02')
  })

  it('vacío o inválido es «—»', () => {
    expect(fechaCreacion(null)).toBe('—')
    expect(fechaCreacion(undefined)).toBe('—')
    expect(fechaCreacion('no es una fecha')).toBe('—')
  })
})
