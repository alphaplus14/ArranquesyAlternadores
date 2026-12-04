import type { TipoMovimientoInventario } from '../api/tipos'

/** RF-21 (S-87): nombre legible de cada tipo de movimiento (ingreso = compra confirmada). */
export const NOMBRE_TIPO: Record<TipoMovimientoInventario, string> = {
  ingreso: 'Entrada por compra',
  venta: 'Venta',
  reverso: 'Reverso',
  baja: 'Salida',
  reintegro: 'Reintegro',
  alta: 'Entrada por ajuste', // S-39: unidades nuevas de un inventario físico (sobrante, sin factura), no una compra
}
