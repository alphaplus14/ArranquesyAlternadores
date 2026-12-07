import { api } from '../../api/cliente'
import { type ItemInventario, type MetodoCaptura, type Pagina, type Referencia, type UniversalInventario } from '../../api/tipos'
import '../consulta/costos.css'

/** Filas por petición. El tope del API es 100; el DOM solo pinta las visibles. */
export const POR_PAGINA = 100
export const ALTO_FILA = 60
/** Alto del encabezado fijo (`.tabla-cabeza`): lo que el scroll debe compensar para no tapar filas. */
export const ALTO_CABEZA = 44
/** S-128: la alerta verde de una lectura o de un guardado se quita sola a los 5 s (las de error y «sin coincidencia», nunca). */
export const AVISO_OK_MS = 5000
/** Duración de su salida suave (debe coincidir con la transición de `.aviso-saliendo`). */
export const AVISO_SALIDA_MS = 400

/**
 * Modo del listado según el ancho de la tarjeta (no de la ventana):
 * - completa (≥ 1100 px): todas las columnas;
 * - media (760–1099 px): mismas columnas con anchos mínimos menores;
 * - la Categoría no es columna (está en el filtro y en el formulario);
 * Ningún rol ve la columna IVA en Inventario (el precio ya lo incluye, S-93); el IVA sigue en el formulario.
 * - tarjetas (< 760 px): cada producto es una tarjeta de alto fijo (la lista sigue virtualizada).
 */
export type Modo = 'completa' | 'media' | 'tarjetas'
export const modoDe = (ancho: number): Modo => (ancho === 0 || ancho >= 1100 ? 'completa' : ancho >= 760 ? 'media' : 'tarjetas')
/** Alto de cada tarjeta, con su separación: cabecera + 4 pares (5 con el costo, S-71) + acciones (admin). */
export const ALTO_TARJETA = { conAcciones: 224, otro: 164 }
/** Alto de un par de una línea ("Costo", S-71). */
export const ALTO_PAR = 28

/** Ancho de la columna Acciones según cuántos botones de 36 px muestra (0 = sin columna). */
export function anchoAcciones(botones: number) {
  return botones === 0 ? '' : ` ${botones * 36 + (botones - 1) * 6 + 4}px`
}

export function columnasDe(modo: Modo, botones: number, conCosto: boolean) {
  const acciones = anchoAcciones(botones)
  // Referencia, Descripción y Proveedor reparten el ancho en fracciones; Precio, Costo (S-71),
  // Existencia (124 px por el chip "Bajo mínimo", RF-22) y Acciones llevan ancho fijo.
  const costo = conCosto ? ' 112px' : ''
  if (modo === 'completa') return `minmax(190px, 0.9fr) minmax(0, 1.6fr) minmax(120px, 1fr) 104px${costo} 124px${acciones}`
  return `minmax(170px, 0.9fr) minmax(0, 1.6fr) minmax(110px, 1fr) 100px${costo} 124px${acciones}`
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

/** S-121: unidades y agotados de TODA la lista filtrada (todas las páginas); `referencias` = las que muestra el listado. */
export interface ResumenInventario { referencias: number; unidades: number; agotados: number }

export async function traerResumenInventario(params: Record<string, string | number | undefined>) {
  const { data } = await api.get<ResumenInventario>('/inventario/resumen', { params })
  return data
}

export async function traerInventario(params: Record<string, string | number | undefined>) {
  const { data } = await api.get<Pagina<ItemInventario>>('/inventario', { params })
  return data
}
