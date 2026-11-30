import type { QueryClient } from '@tanstack/react-query'
import type { Ingreso, Referencia } from '../../../api/tipos'

/**
 * Lleva a las líneas del ingreso (ya cargado) el código y la descripción que quedaron al editar una referencia, sin volver
 * a pedir el documento: las cantidades, costos y descuentos que se estén escribiendo no se tocan.
 */
export function aplicarReferenciaEnIngreso(qc: QueryClient, ingresoId: number | string, r: Referencia) {
  qc.setQueryData<Ingreso>(['ingreso', String(ingresoId)], (d) => d && {
    ...d,
    items: d.items.map((it) => (it.referencia_id === r.id ? { ...it, referencia: { codigo_referencia: r.codigo_referencia, descripcion: r.descripcion } } : it)),
  })
}
