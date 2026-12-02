import { hoyEnBogota } from './periodos'

/** S-89: atajos de período de las pantallas contables. */
export type AtajoPeriodo = 'hoy' | 'este_mes' | 'mes_anterior' | 'ultimos_90' | 'este_anio'
  | 'todos' | 'esta_semana' | 'proximo_mes' | 'proximos_7' | 'proximos_30' | 'personalizado'

export const ATAJOS: { valor: Exclude<AtajoPeriodo, 'personalizado'>; texto: string }[] = [
  { valor: 'hoy', texto: 'Hoy' },
  { valor: 'este_mes', texto: 'Este mes' },
  { valor: 'mes_anterior', texto: 'Mes anterior' },
  { valor: 'ultimos_90', texto: 'Últimos 90 días' },
  { valor: 'este_anio', texto: 'Este año' },
]

/** S-139: «Pagado a proveedores»: este mes, mes anterior, este año y «Todo» (sin límite de fechas). */
export const ATAJOS_PAGOS: { valor: Exclude<AtajoPeriodo, 'personalizado'>; texto: string }[] = [
  { valor: 'este_mes', texto: 'Este mes' },
  { valor: 'mes_anterior', texto: 'Mes anterior' },
  { valor: 'este_anio', texto: 'Este año' },
  { valor: 'todos', texto: 'Todo' },
]

/**
 * Atajos de una fecha de VENCIMIENTO (Vencimientos, RF-30): miran hacia adelante. «Todos» no filtra
 * (desde y hasta vacíos); la semana va de lunes a domingo.
 */
export const ATAJOS_VENCIMIENTO: { valor: Exclude<AtajoPeriodo, 'personalizado'>; texto: string }[] = [
  { valor: 'todos', texto: 'Todos' },
  { valor: 'este_mes', texto: 'Este mes' },
  { valor: 'mes_anterior', texto: 'Mes anterior' },
  { valor: 'proximo_mes', texto: 'Próximo mes' },
  { valor: 'esta_semana', texto: 'Esta semana' },
  { valor: 'proximos_7', texto: 'Próximos 7 días' },
  { valor: 'proximos_30', texto: 'Próximos 30 días' },
]

const dos = (n: number) => String(n).padStart(2, '0')

/** Rango de un atajo a partir de hoy (Bogotá). Fechas 'YYYY-MM-DD'. */
export function rangoAtajo(atajo: Exclude<AtajoPeriodo, 'personalizado'>, hoy = hoyEnBogota()): { desde: string; hasta: string } {
  const [a, m, d] = hoy.split('-').map(Number)
  // Aritmética de calendario en UTC (sin la zona del navegador) sobre el «hoy» de Bogotá.
  const dia = (dias: number) => {
    const t = new Date(Date.UTC(a, m - 1, d + dias))
    return `${t.getUTCFullYear()}-${dos(t.getUTCMonth() + 1)}-${dos(t.getUTCDate())}`
  }
  switch (atajo) {
    case 'todos': return { desde: '', hasta: '' }
    case 'esta_semana': {
      const desdeLunes = (new Date(Date.UTC(a, m - 1, d)).getUTCDay() + 6) % 7 // lunes = 0
      return { desde: dia(-desdeLunes), hasta: dia(6 - desdeLunes) }
    }
    case 'proximos_7': return { desde: hoy, hasta: dia(7) }
    case 'proximos_30': return { desde: hoy, hasta: dia(30) }
    case 'proximo_mes': {
      const t = new Date(Date.UTC(a, m, 1))
      const ultimo = new Date(Date.UTC(a, m + 1, 0)).getUTCDate()
      const sa = t.getUTCFullYear(), sm = t.getUTCMonth() + 1
      return { desde: `${sa}-${dos(sm)}-01`, hasta: `${sa}-${dos(sm)}-${dos(ultimo)}` }
    }
    case 'hoy': return { desde: hoy, hasta: hoy }
    case 'este_mes': return { desde: `${a}-${dos(m)}-01`, hasta: hoy }
    case 'mes_anterior': {
      const pa = m === 1 ? a - 1 : a
      const pm = m === 1 ? 12 : m - 1
      return { desde: `${pa}-${dos(pm)}-01`, hasta: `${pa}-${dos(pm)}-${dos(new Date(pa, pm, 0).getDate())}` }
    }
    case 'ultimos_90': {
      const f = new Date(a, m - 1, d - 90)
      return { desde: `${f.getFullYear()}-${dos(f.getMonth() + 1)}-${dos(f.getDate())}`, hasta: hoy }
    }
    case 'este_anio': return { desde: `${a}-01-01`, hasta: hoy }
  }
}

/** El atajo que corresponde a un rango, o 'personalizado'. */
export function atajoDe(desde: string, hasta: string, lista: { valor: Exclude<AtajoPeriodo, 'personalizado'> }[] = ATAJOS): AtajoPeriodo {
  return lista.find((x) => { const r = rangoAtajo(x.valor); return r.desde === desde && r.hasta === hasta })?.valor ?? 'personalizado'
}
