import { api } from '../../api/cliente'
import { type ItemInventario, type MetodoCaptura, type Pagina, type Referencia, type UniversalInventario } from '../../api/tipos'
import '../consulta/costos.css'

/** Filas por petición. El tope del API es 100; el DOM solo pinta las visibles. */
export const POR_PAGINA = 100
export const ALTO_FILA = 56

/**
 * Modo del listado según el ancho de la tarjeta (no de la ventana):
 * - completa (≥ 1100 px): todas las columnas;
 * - media (760–1099 px): sin Categoría ni IVA (se ven al editar);
 * S-93: el mostrador nunca ve la columna IVA (el precio ya lo incluye); admin y logística sí.
 * - tarjetas (< 760 px): cada producto es una tarjeta de alto fijo (la lista sigue virtualizada).
 */
export type Modo = 'completa' | 'media' | 'tarjetas'
export const modoDe = (ancho: number): Modo => (ancho === 0 || ancho >= 1100 ? 'completa' : ancho >= 760 ? 'media' : 'tarjetas')
/** Alto de cada tarjeta, con su separación: cabecera + 5 pares (6 con el costo, S-71) + acciones (admin). */
export const ALTO_TARJETA = { conAcciones: 252, otro: 192 }
/** Alto de un par de una línea ("Costo", S-71, o "IVA", que el mostrador no ve, S-93). */
export const ALTO_PAR = 28

/** Columnas por modo. La Descripción es la única flexible; el resto, ancho fijo. */
/** Ancho de la columna Acciones según cuántos botones de 36 px muestra (0 = sin columna). */
export function anchoAcciones(botones: number) {
  return botones === 0 ? '' : ` ${botones * 36 + (botones - 1) * 6 + 4}px`
}

export function columnasDe(modo: Modo, botones: number, conCosto: boolean, conIva: boolean) {
  const acciones = anchoAcciones(botones)
  // S-71: "Costo" (último costo de compra, sin IVA) entre Precio e IVA; la descripción absorbe el ancho.
  const costo = conCosto ? ' 112px' : ''
  // S-93: sin la columna IVA (mostrador) se quita su ancho; la descripción absorbe la diferencia.
  const iva = conIva ? ' 72px' : ''
  // RF-22: Existencia a 124 px para el chip "Bajo mínimo"; la descripción absorbe la diferencia.
  if (modo === 'completa') return `164px minmax(0, 1fr) 140px 112px 104px${costo}${iva} 124px${acciones}`
  return `140px minmax(0, 1fr) 124px 100px${costo} 124px${acciones}`
}

/** S-18: ningún precio puede ser 0. Las referencias antiguas en 0 no se pueden vender hasta asignarles uno. */
export function sinPrecio(r: Referencia) {
  return Number(r.precio_venta) === 0
}

export interface Aviso { tipo: 'ok' | 'error' | 'atencion'; texto: string }
export interface Lectura { codigo: string; metodo: MetodoCaptura; titulo: string; detalle: string }
export interface Busqueda {
  unidad: { codigo_barras: string; estado: string; referencia?: Referencia } | null
  referencias: Referencia[] | { data: Referencia[] }
}

export function comoLista(valor: Busqueda['referencias'] | undefined): Referencia[] {
  if (!valor) return []
  return Array.isArray(valor) ? valor : valor.data ?? []
}

/** S-82: fila pintada en el listado: un universal, una referencia sin universal o una hija desplegada. */
export type FilaVista =
  | { clase: 'universal'; u: UniversalInventario }
  | { clase: 'referencia'; r: Referencia }
  | { clase: 'hija'; r: Referencia; u: UniversalInventario; ultima: boolean }

/**
 * S-82 (ajuste): orden de las hijas dentro del grupo, solo presentación. Primero las activas con
 * existencia (de mayor a menor), luego las activas agotadas y al final las inactivas; empate por código.
 */
export function ordenHijas(a: Referencia, b: Referencia) {
  const grupo = (r: Referencia) => (r.activo === false ? 2 : r.existencia > 0 ? 0 : 1)
  return grupo(a) - grupo(b) || b.existencia - a.existencia || a.codigo_referencia.localeCompare(b.codigo_referencia)
}

export const reducirMovimiento = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

export const claveFila = (f: FilaVista) => (f.clase === 'universal' ? `u${f.u.id}` : f.clase === 'hija' ? `h${f.u.id}-${f.r.id}` : `r${f.r.id}`)
export const idHija = (u: number, r: number) => `grupo-${u}-ref-${r}`

export function textoProveedores(u: UniversalInventario) {
  if (u.proveedores.length === 0) return '—'
  if (u.proveedores.length === 1) return u.proveedores[0].nombre
  return `${u.proveedores.length} proveedores`
}

export async function traerInventario(params: Record<string, string | number | undefined>) {
  const { data } = await api.get<Pagina<ItemInventario>>('/inventario', { params })
  return data
}
