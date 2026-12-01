import { type Calidad, type Referencia } from '../../api/tipos'
import { formatoNumero } from '../../componentes/numeros'
import '../consulta/costos.css'

export type Formulario = {
  codigo_referencia: string
  /** S-25: código de barras o QR del producto; '' = no trae. */
  codigo_fabricante: string
  /** S-23: '' = sin calidad. */
  calidad: '' | Calidad
  proveedor_id: string
  categoria_id: string
  codigo_universal_id: string
  descripcion: string
  precio_venta: string
  /** S-124: costo neto (sin IVA, > 0) que se pide solo al CREAR; al editar no se envía. */
  costo_inicial: string
  /** RF-22: '' = usa el general; '0' = no maneja stock mínimo. */
  stock_minimo: string
}

export const vacio: Formulario = {
  codigo_referencia: '', codigo_fabricante: '', calidad: '', proveedor_id: '', categoria_id: '',
  codigo_universal_id: '', descripcion: '', precio_venta: '', costo_inicial: '', stock_minimo: '',
}

/** El formulario de edición de una referencia (el de Inventario) con los datos que ya tiene. */
export function formularioDe(r: Referencia): Formulario {
  return {
    codigo_referencia: r.codigo_referencia,
    codigo_fabricante: r.codigo_fabricante ?? '',
    calidad: r.calidad ?? '',
    proveedor_id: String(r.proveedor_id),
    categoria_id: String(r.categoria_id),
    codigo_universal_id: r.codigo_universal_id ? String(r.codigo_universal_id) : '',
    descripcion: r.descripcion,
    precio_venta: formatoNumero(r.precio_venta), // S-67: se edita con separador de miles
    costo_inicial: '', // S-124: no se edita (el costo de una referencia existente sale de sus compras)
    stock_minimo: r.stock_minimo == null ? '' : String(r.stock_minimo),
  }
}
