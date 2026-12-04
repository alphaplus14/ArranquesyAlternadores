/**
 * Períodos predefinidos para filtrar por fecha (RF-21 historial de ajustes; reutilizable en RF-18).
 * Todo es aritmética sobre fechas 'YYYY-MM-DD', sin la zona del navegador: "hoy" se calcula en la
 * hora de Bogotá y el backend interpreta desde/hasta como días de Bogotá (hasta inclusivo).
 */

export type Periodo = 'ultimos_30_dias' | 'este_mes' | 'mes_anterior' | 'ultimos_3_meses' | 'ultimo_anio' | 'todo' | 'personalizado'

export const PERIODO_POR_DEFECTO: Periodo = 'este_mes'

export const PERIODOS: { valor: Periodo; texto: string }[] = [
  { valor: 'este_mes', texto: 'Este mes' },
  { valor: 'mes_anterior', texto: 'Mes anterior' },
  { valor: 'ultimos_3_meses', texto: 'Últimos 3 meses' },
  { valor: 'ultimo_anio', texto: 'Último año' },
  { valor: 'todo', texto: 'Todo el historial' },
  { valor: 'personalizado', texto: 'Personalizado' },
]

/**
 * RF-23 / S-45: períodos del panel del admin. Por defecto los últimos 30 días; sin "Todo el
 * historial" (el panel compara contra el período anterior de igual duración).
 */
export const PERIODO_PANEL: Periodo = 'ultimos_30_dias'
export const PERIODOS_PANEL: { valor: Periodo; texto: string }[] = [
  { valor: 'ultimos_30_dias', texto: 'Últimos 30 días' },
  ...PERIODOS.filter((p) => p.valor !== 'todo'),
]

export const ZONA_LOCAL = 'America/Bogota'

export interface Rango {
  desde: string | null
  hasta: string | null
}

const FORMATO = /^\d{4}-\d{2}-\d{2}$/

export function esPeriodo(valor: unknown): valor is Periodo {
  return PERIODOS.some((p) => p.valor === valor) || valor === 'ultimos_30_dias'
}

/** Fecha válida 'YYYY-MM-DD' (formato y día existente). */
export function esFecha(valor: unknown): valor is string {
  if (typeof valor !== 'string' || !FORMATO.test(valor)) return false
  const [a, m, d] = valor.split('-').map(Number)
  return m >= 1 && m <= 12 && d >= 1 && d <= diasDelMes(a, m)
}

// en-CA da el formato aaaa-mm-dd. Se crea una sola vez: armar un Intl.DateTimeFormat es caro y "hoy"
// se pide en cada render (p. ej. el aviso de venta de un día anterior en cada ficha, S-40).
const formatoDiaBogota = new Intl.DateTimeFormat('en-CA', { timeZone: ZONA_LOCAL, year: 'numeric', month: '2-digit', day: '2-digit' })

/** "Hoy" en Bogotá como 'YYYY-MM-DD'. De noche no salta al día siguiente como pasaría con UTC. */
export function hoyEnBogota(ahora: Date = new Date()): string {
  return formatoDiaBogota.format(ahora)
}

/**
 * Rango de un período a partir de "hoy" ('YYYY-MM-DD'). Función pura.
 * - este_mes: día 1 del mes actual → hoy.
 * - mes_anterior: día 1 → último día del mes anterior.
 * - ultimos_3_meses / ultimo_anio: el mismo día de hace 3 / 12 meses → hoy. Si ese día no existe
 *   (31 de mayo → 31 de febrero), se usa el último día de ese mes.
 * - todo: sin fechas.
 * - personalizado: lo digitado, cada extremo opcional; lo que no sea una fecha válida cuenta como vacío.
 */
export function rangoDe(periodo: Periodo, hoy: string, personalizado: Partial<Rango> = {}): Rango {
  const [a, m, d] = hoy.split('-').map(Number)

  switch (periodo) {
    case 'ultimos_30_dias':
      return { desde: diasAntes(a, m, d, 29), hasta: hoy }
    case 'este_mes':
      return { desde: fecha(a, m, 1), hasta: hoy }
    case 'mes_anterior': {
      const [pa, pm] = sumarMeses(a, m, -1)
      return { desde: fecha(pa, pm, 1), hasta: fecha(pa, pm, diasDelMes(pa, pm)) }
    }
    case 'ultimos_3_meses':
      return { desde: mismoDiaHace(a, m, d, 3), hasta: hoy }
    case 'ultimo_anio':
      return { desde: mismoDiaHace(a, m, d, 12), hasta: hoy }
    case 'todo':
      return { desde: null, hasta: null }
    case 'personalizado':
      return {
        desde: esFecha(personalizado.desde) ? personalizado.desde : null,
        hasta: esFecha(personalizado.hasta) ? personalizado.hasta : null,
      }
  }
}

/** Primer y último día del mes de `hoy` ('YYYY-MM-DD', en Bogotá): el rango por defecto de Cartera. */
export function mesCompleto(hoy: string): { desde: string; hasta: string } {
  const [a, m] = hoy.split('-').map(Number)
  return { desde: fecha(a, m, 1), hasta: fecha(a, m, diasDelMes(a, m)) }
}

/** Mensaje si el rango es imposible (desde posterior a hasta); null si sirve. */
export function errorRango({ desde, hasta }: Rango): string | null {
  // Las fechas 'YYYY-MM-DD' se comparan bien como texto.
  return desde && hasta && desde > hasta ? '"Desde" no puede ser posterior a "Hasta".' : null
}

/** El día `dias` días antes de a-m-d (aritmética de calendario, sin zona horaria). */
function diasAntes(a: number, m: number, d: number, dias: number): string {
  const t = new Date(Date.UTC(a, m - 1, d - dias))
  return fecha(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate())
}

function mismoDiaHace(a: number, m: number, d: number, meses: number): string {
  const [na, nm] = sumarMeses(a, m, -meses)
  return fecha(na, nm, Math.min(d, diasDelMes(na, nm)))
}

function sumarMeses(a: number, m: number, delta: number): [number, number] {
  const indice = a * 12 + (m - 1) + delta
  return [Math.floor(indice / 12), (indice % 12) + 1]
}

function diasDelMes(a: number, m: number): number {
  const bisiesto = (a % 4 === 0 && a % 100 !== 0) || a % 400 === 0
  return [31, bisiesto ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1]
}

function fecha(a: number, m: number, d: number): string {
  return `${a}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
}
