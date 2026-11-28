import type { VentaItem } from '../../../api/tipos'

/** S-42: "N unidades · M referencias" (cada etiqueta es una unidad). */
export function textoUnidades(items: VentaItem[], union = ' · '): string {
  const n = items.length
  const m = new Set(items.map((i) => i.unidad.referencia?.id ?? i.unidad.referencia_id)).size
  return `${n} ${n === 1 ? 'unidad' : 'unidades'}${union}${m} ${m === 1 ? 'referencia' : 'referencias'}`
}
