import { type Calidad } from '../../api/tipos'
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
  /** RF-22: '' = usa el general; '0' = no maneja stock mínimo. */
  stock_minimo: string
}

export const vacio: Formulario = {
  codigo_referencia: '', codigo_fabricante: '', calidad: '', proveedor_id: '', categoria_id: '',
  codigo_universal_id: '', descripcion: '', precio_venta: '', stock_minimo: '',
}
