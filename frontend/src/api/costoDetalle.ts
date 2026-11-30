import type { TipoIngreso } from './tipos'

/** S-120: una compra del detalle de costo (neto sin IVA), sin ids de ingreso. */
export interface CompraCosto {
  valor: string
  costo_factura: string
  descuento_porcentaje: string
  proveedor: string
  fecha: string
  tipo: TipoIngreso
  numero_documento: string
}
export interface DetalleCosto {
  referencia_id: number
  ultimo: CompraCosto | null
  anterior: CompraCosto | null
  variacion: { valor: string; porcentaje: string | null } | null
}
