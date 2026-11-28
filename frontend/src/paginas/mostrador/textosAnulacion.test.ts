import { describe, expect, it } from 'vitest'
import { AYUDA_ANULAR_RECAUDO, ayudaAnularMovimiento } from './textosAnulacion'

describe('textos de anulación en la caja', () => {
  it('el recaudo no dice que el saldo del documento sube (S-76)', () => {
    expect(AYUDA_ANULAR_RECAUDO).not.toMatch(/saldo/)
    expect(AYUDA_ANULAR_RECAUDO).toMatch(/deja de sumar en la caja del día/)
  })

  it('un otro ingreso en banco no dice que baja el efectivo (S-52)', () => {
    const t = ayudaAnularMovimiento({ grupo: 'otro_ingreso', cuenta: { id: 2, nombre: 'Bancolombia', tipo: 'banco' } })
    expect(t).not.toMatch(/efectivo/)
    expect(t).toMatch(/Bancolombia/)
  })

  it('un ingreso en efectivo baja el efectivo y un egreso lo sube', () => {
    const cuenta = { id: 1, nombre: 'Efectivo', tipo: 'efectivo' as const }
    expect(ayudaAnularMovimiento({ grupo: 'otro_ingreso', cuenta })).toMatch(/efectivo del día baja/)
    expect(ayudaAnularMovimiento({ grupo: 'vario', cuenta })).toMatch(/efectivo del día vuelve a subir/)
  })
})
