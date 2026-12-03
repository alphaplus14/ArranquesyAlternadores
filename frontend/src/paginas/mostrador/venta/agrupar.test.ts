import { describe, expect, it } from 'vitest'
import type { VentaItem } from '../../../api/tipos'
import { agruparVigentes, subtotalDe } from './agrupar'

// S-153 (RF-06): una fila por referencia + precio dentro de la venta; solo presentación.
const item = (id: number, refId: number, precio: string | null, extra: Partial<VentaItem> = {}): VentaItem => ({
  id, precio_unitario: precio, iva_porcentaje: '19.00', metodo_captura: 'escaneado', created_at: '2026-12-10T14:09:00Z',
  usuario: { id: 2, name: 'Caja' }, reverso_id: null,
  unidad: { id: id * 10, codigo_barras: `A${id}`, estado: 'vendida', referencia: { id: refId, codigo_referencia: `R${refId}` } },
  ...extra,
} as unknown as VentaItem)

describe('S-153: agruparVigentes', () => {
  it('la misma referencia y precio es UNA fila con sus N unidades, aunque haya pasado mucho tiempo entre escaneos', () => {
    const g = agruparVigentes([item(1, 5, '100000', { created_at: '2026-12-10T14:09:00Z' }), item(9, 6, '50000'), item(7, 5, '100000', { created_at: '2026-12-10T20:40:00Z' })])
    expect(g.map((x) => [x.items.map((i) => i.id), x.ultimo.id])).toEqual([[[1, 7], 7], [[9], 9]])
    expect(subtotalDe(g[0])).toBe(200000)
  })

  it('precios distintos de una misma referencia no se mezclan (crédito con precio libre)', () => {
    const g = agruparVigentes([item(1, 5, '100000'), item(2, 5, '90000'), item(3, 5, '100000')])
    expect(g.map((x) => [x.precio, x.items.length])).toEqual([['100000', 2], ['90000', 1]])
  })

  it('los ítems reversados no cuentan y un grupo sin vigentes desaparece', () => {
    const g = agruparVigentes([item(1, 5, '100000', { reverso_id: 4 }), item(2, 6, '1000'), item(3, 5, '100000')])
    expect(g.map((x) => x.items.map((i) => i.id))).toEqual([[2], [3]])
    expect(agruparVigentes([item(1, 5, '1', { reverso_id: 1 })])).toEqual([])
  })

  it('no modifica los ítems de entrada (cada unidad sigue siendo su ítem)', () => {
    const entrada = [item(2, 5, '10'), item(1, 5, '10')]
    const copia = JSON.stringify(entrada)
    agruparVigentes(entrada)
    expect(JSON.stringify(entrada)).toBe(copia)
  })
})
