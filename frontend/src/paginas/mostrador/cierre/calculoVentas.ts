import { type ResumenCaja } from '../../../api/tipos'
import { pesos } from '../../../componentes/numeros'

/**
 * RF-25 (S-157, provisional): cálculo de las ventas del día a partir del efectivo CONTADO en el cajón.
 * Ventas en efectivo = contado − base fija − efectivo externo (Caja General) − abonos de empleados en efectivo + gastos en efectivo
 * + préstamos a empleados en efectivo. Incluye los recaudos en efectivo (S-162: entran al cajón y son parte de las ventas del día).
 * Ventas reales = ventas en efectivo + ventas por bancos y otras cuentas (con los recaudos por cuenta) + ventas a crédito.
 * Es aritmética sobre cifras que manda el servidor (base, externo, empleados, gastos, otras cuentas, crédito); nada se guarda.
 * S-164: desde `meta_sin_recaudos` se RESTAN además los recaudos en efectivo (no son ventas) y «otras cuentas» ya no los trae. Un resultado
 * negativo se devuelve tal cual (nunca se corta a 0). Sin contado devuelve null (la pantalla muestra «—»).
 */
export function calcularVentas(r: ResumenCaja, contado: number | null) {
  const c = r.cuadre_dia
  if (!c || contado === null || Number.isNaN(contado)) return null
  const abonosEmpleados = Number(c.abonos_empleados_efectivo ?? 0)
  const prestamosEmpleados = Number(c.prestamos_empleados_efectivo ?? 0)
  // S-164: desde la vigencia, los recaudos en efectivo están en el cajón pero no son ventas: se restan del contado.
  const recaudos = c.meta_sin_recaudos ? Number(c.recaudos_efectivo ?? 0) : 0
  const efectivo = contado - Number(c.base) - recaudos - Number(c.ingresos_externos) - abonosEmpleados + Number(c.gastos) + prestamosEmpleados
  const otras = Number(c.ventas_reales.otras_cuentas.total)
  const credito = Number(c.ventas_reales.credito)
  return { contado, efectivo, otras, credito, recaudos, reales: efectivo + otras + credito }
}

/**
 * RF-25 (S-163, provisional): «Total ingreso del día» y «Faltante para la meta». En los días por registro la meta se basa en el
 * DINERO RECIBIDO: ventas en efectivo (calculadas con el contado, ya con los recaudos en efectivo) + ingresos por cuenta + recaudos
 * por cuentas distintas de efectivo; las ventas descargadas no cuentan. Sin contado (día abierto) el total es solo la parte por
 * cuentas y `pendiente` es true (el faltante no se muestra). Con el contado que se escribe se recalcula en vivo, solo en pantalla.
 * S-164: desde la vigencia el total es «Ventas reales» (efectivo sin recaudos + cuentas + crédito).
 * Un día cerrado trae del servidor su total y su faltante. El modo anterior se lee tal como lo manda el servidor.
 */
export function metaDelDia(r: ResumenCaja, contadoEscrito: number | null) {
  const meta = Number(r.meta_venta_diaria)
  const recaudos = Number(r.recaudos_dia ?? 0)
  // S-164: con la meta sin recaudos el subtítulo es solo «Meta $ …» (los recaudos no suman a la meta).
  const nota = recaudos > 0 && !r.meta_sin_recaudos ? ` · incluye recaudos ${pesos(recaudos)}` : ''
  if (!r.cuadre_por_registro) {
    const faltante = Number(r.faltante_meta ?? 0)
    return { total: Number(r.total_ingreso_dia), faltante, sobre: -faltante, pendiente: false, pie: `Meta ${pesos(meta)}` }
  }
  let total = Number(r.total_ingreso_dia)
  let pendiente = r.efectivo_pendiente === true
  // Con el día cerrado el faltante es el del servidor; con el contado que se escribe se recalcula aquí.
  let faltante = Math.max(0, Number(r.faltante_meta ?? 0))
  if (pendiente && contadoEscrito !== null) {
    const v = calcularVentas(r, contadoEscrito)
    if (v) { total = r.meta_sin_recaudos ? v.reales : v.efectivo + v.otras; pendiente = false; faltante = Math.max(0, meta - total) }
  }
  return {
    total,
    faltante: pendiente ? 0 : faltante,
    sobre: Math.max(0, total - meta),
    pendiente,
    pie: pendiente ? 'Falta el efectivo contado' : `Meta ${pesos(meta)}${nota}`,
  }
}
