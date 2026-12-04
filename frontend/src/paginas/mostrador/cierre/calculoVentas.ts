import { type ResumenCaja } from '../../../api/tipos'

/**
 * RF-25 (S-157, provisional): cálculo de las ventas del día a partir del efectivo CONTADO en el cajón.
 * Ventas en efectivo = contado − base fija − efectivo externo (Caja General) − abonos de empleados en efectivo + gastos en efectivo
 * + préstamos a empleados en efectivo. Incluye los recaudos en efectivo (S-162: entran al cajón y son parte de las ventas del día).
 * Ventas reales = ventas en efectivo + ventas por bancos y otras cuentas (con los recaudos por cuenta) + ventas a crédito.
 * Es aritmética sobre cifras que manda el servidor (base, externo, empleados, gastos, otras cuentas, crédito); nada se guarda.
 * Sin contado devuelve null (la pantalla muestra «—»).
 */
export function calcularVentas(r: ResumenCaja, contado: number | null) {
  const c = r.cuadre_dia
  if (!c || contado === null || Number.isNaN(contado)) return null
  const abonosEmpleados = Number(c.abonos_empleados_efectivo ?? 0)
  const prestamosEmpleados = Number(c.prestamos_empleados_efectivo ?? 0)
  const efectivo = contado - Number(c.base) - Number(c.ingresos_externos) - abonosEmpleados + Number(c.gastos) + prestamosEmpleados
  const otras = Number(c.ventas_reales.otras_cuentas.total)
  const credito = Number(c.ventas_reales.credito)
  return { contado, efectivo, otras, credito, reales: efectivo + otras + credito }
}
