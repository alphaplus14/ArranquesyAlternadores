import { hoy } from '../../../componentes/fechas'

/**
 * S-175: nombres y aritmética de meses del Comparativo (formato AAAA-MM, el mismo del servidor).
 * El mes vigente sale de `hoy()` (hora de Bogotá), no de la hora UTC del navegador.
 */

const CORTOS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']
const LARGOS = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre']

const numeroMes = (mes: string) => Number(mes.slice(5, 7)) - 1

/** «dic 2026»: rótulo corto de cifras, gráficos y tablas. */
export const etiquetaMes = (mes: string) => `${CORTOS[numeroMes(mes)]} ${mes.slice(0, 4)}`
/** «Diciembre 2026»: nombre completo, en la lista de meses y en la leyenda. */
export const nombreMes = (mes: string) => `${LARGOS[numeroMes(mes)]} ${mes.slice(0, 4)}`
/** «1–10 dic»: rango de días de un período. */
export const rango = (p: { desde: string; hasta: string }) => `${Number(p.desde.slice(8))}–${Number(p.hasta.slice(8))} ${CORTOS[numeroMes(p.desde)]}`
/** «del 1 al 10»: los días de un período, en palabras. */
export const dias = (p: { desde: string; hasta: string }) => `del ${Number(p.desde.slice(8))} al ${Number(p.hasta.slice(8))}`

export const mesActual = () => hoy().slice(0, 7)
export const diaActual = () => Number(hoy().slice(8, 10))

/** El mes que está `n` meses después (o antes, con `n` negativo). */
export function moverMes(mes: string, n: number): string {
  const total = Number(mes.slice(0, 4)) * 12 + numeroMes(mes) + n
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, '0')}`
}

/** Meses para elegir, del más reciente hacia atrás, agrupados por año. Incluye `extra` si quedó fuera (un enlace viejo). */
export function mesesPorAnio(hasta: string, cantidad = 36, extra: string[] = []): { anio: string; meses: string[] }[] {
  const lista = Array.from({ length: cantidad }, (_, i) => moverMes(hasta, -i))
  for (const m of extra) if (/^\d{4}-(0[1-9]|1[0-2])$/.test(m) && m <= hasta && !lista.includes(m)) lista.push(m)
  lista.sort((x, y) => (x < y ? 1 : -1))
  const grupos: { anio: string; meses: string[] }[] = []
  for (const m of lista) {
    const anio = m.slice(0, 4)
    const g = grupos.at(-1)
    if (g?.anio === anio) g.meses.push(m)
    else grupos.push({ anio, meses: [m] })
  }
  return grupos
}
