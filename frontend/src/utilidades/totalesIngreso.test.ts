import { describe, expect, it } from 'vitest'
import { calcularTotalesIngreso } from './totalesIngreso'
import casos from './totalesIngreso.referencia.json'

// RF-09 / RF-28: el cálculo en vivo del frontend da lo mismo que `App\Support\TotalesIngreso` (backend).
// La referencia se generó ejecutando la clase PHP real sobre estos casos (6 fijos de borde + 60 al azar).
describe('totalesIngreso: coincide con TotalesIngreso del backend', () => {
  it.each(casos.map((c, i) => [i, c] as const))('caso %i', (_i, c) => {
    const r = calcularTotalesIngreso(
      c.lineas.map((l) => ({ cantidad: l.cantidad, costo: l.costo, descuento_porcentaje: l.descuento_porcentaje, iva_porcentaje: l.iva_porcentaje })),
      c.descuento_pesos,
      c.descuento_porcentaje,
    )
    expect(r).toEqual(c.esperado)
  })

  it('acepta números sueltos (lo que digita el usuario) y la suma de la columna es el subtotal neto', () => {
    const r = calcularTotalesIngreso(
      [
        { cantidad: 2, costo: 100000, descuento_porcentaje: 10, iva_porcentaje: 19 },
        { cantidad: 3, costo: 50000.5, descuento_porcentaje: 0, iva_porcentaje: 0 },
      ],
      0,
    )
    expect(r.netos).toEqual(['180000.00', '150001.50'])
    expect(r.subtotal_neto).toBe('330001.50')
    expect(r.netos.reduce((s, n) => s + Number(n), 0)).toBe(Number(r.subtotal_neto))
    expect(r.lineas_sin_iva).toBe(1)
  })

  it('sin líneas todo es cero', () => {
    const r = calcularTotalesIngreso([], 0)
    expect(r.total).toBe('0.00')
    expect(r.subtotal_bruto).toBe('0.00')
  })
})
