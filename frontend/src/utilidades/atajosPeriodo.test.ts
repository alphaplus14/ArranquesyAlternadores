import { describe, expect, it } from 'vitest'
import { ATAJOS_VENCIMIENTO, atajoDe, rangoAtajo } from './atajosPeriodo'

// RF-30: atajos de vencimiento, con fechas de calendario sobre el «hoy» de Bogotá.
describe('atajos de vencimiento', () => {
  it('Todos no filtra', () => {
    expect(rangoAtajo('todos', '2026-11-30')).toEqual({ desde: '', hasta: '' })
    expect(atajoDe('', '', ATAJOS_VENCIMIENTO)).toBe('todos')
  })

  it('la semana va de lunes a domingo (también si hoy es domingo o cruza de mes)', () => {
    expect(rangoAtajo('esta_semana', '2026-11-30')).toEqual({ desde: '2026-11-30', hasta: '2026-12-06' }) // lunes
    expect(rangoAtajo('esta_semana', '2026-12-02')).toEqual({ desde: '2026-11-30', hasta: '2026-12-06' }) // miércoles
    expect(rangoAtajo('esta_semana', '2026-12-06')).toEqual({ desde: '2026-11-30', hasta: '2026-12-06' }) // domingo
  })

  it('próximo mes (cruza de año) y mes anterior', () => {
    expect(rangoAtajo('proximo_mes', '2026-12-15')).toEqual({ desde: '2027-01-01', hasta: '2027-01-31' })
    expect(rangoAtajo('proximo_mes', '2027-01-31')).toEqual({ desde: '2027-02-01', hasta: '2027-02-28' })
    expect(rangoAtajo('mes_anterior', '2027-01-10')).toEqual({ desde: '2026-12-01', hasta: '2026-12-31' })
  })

  it('próximos 7 y 30 días parten de hoy', () => {
    expect(rangoAtajo('proximos_7', '2026-12-28')).toEqual({ desde: '2026-12-28', hasta: '2027-01-04' })
    expect(rangoAtajo('proximos_30', '2026-11-30')).toEqual({ desde: '2026-11-30', hasta: '2026-12-30' })
  })

  it('un rango que no es un atajo es Personalizado', () => {
    expect(atajoDe('2026-11-01', '2026-11-09', ATAJOS_VENCIMIENTO)).toBe('personalizado')
  })
})
