import type { VentaItem } from '../../../api/tipos'

/**
 * S-153 (RF-06): una fila de la venta abierta por referencia + precio, dentro de la misma venta y sin importar
 * cuánto tiempo pase entre un escaneo y otro. Solo es presentación: cada unidad sigue siendo su venta_item.
 */
export interface GrupoItems {
  clave: string
  /** Unidades vigentes del grupo, de la más antigua a la más reciente. */
  items: VentaItem[]
  precio: string | null
  /** La última unidad escaneada (la que quita «−»). */
  ultimo: VentaItem
}

export const referenciaDe = (i: VentaItem) => i.unidad.referencia?.id ?? i.unidad.referencia_id

/** Agrupa los ítems vigentes (sin reverso) por referencia + precio; los grupos salen en el orden del primer escaneo. */
export function agruparVigentes(items: VentaItem[]): GrupoItems[] {
  const grupos = new Map<string, GrupoItems>()
  for (const i of [...items].sort((a, b) => a.id - b.id)) {
    if (i.reverso_id) continue
    const clave = `${referenciaDe(i)}|${i.precio_unitario === null ? 'sin' : Number(i.precio_unitario)}`
    const g = grupos.get(clave)
    if (g) { g.items.push(i); g.ultimo = i } else grupos.set(clave, { clave, items: [i], precio: i.precio_unitario, ultimo: i })
  }
  return [...grupos.values()]
}

export const subtotalDe = (g: GrupoItems) => (g.precio === null ? null : Math.round(Number(g.precio) * g.items.length * 100) / 100)
