import type { QueryClient } from '@tanstack/react-query'

/** Tras un pago o una anulación, todo lo que muestra saldos se vuelve a pedir. */
export function invalidarCartera(qc: QueryClient) {
  for (const clave of ['vencimientos', 'cuentas-por-pagar', 'cartera-clientes', 'saldo-proveedor', 'saldo-cliente', 'historial-dinero', 'estado-cuenta']) {
    qc.invalidateQueries({ queryKey: [clave] })
  }
}

/** S-89: la lista (con sus filtros) a la que vuelve la miga de una cuenta. */
export function guardarVolver(detalle: string, url: string) {
  try { sessionStorage.setItem(`volver:${detalle}`, url) } catch { /* sin almacenamiento: la miga va a la lista sin filtros */ }
}

export function urlVolver(detalle: string, porDefecto: string): string {
  try { return sessionStorage.getItem(`volver:${detalle}`) ?? porDefecto } catch { return porDefecto }
}

export type VarianteVencimiento = 'vencida' | 'por-vencer' | 'lejana' | 'al-dia'

/**
 * RF-29 / RF-30: variante de la insignia de estado de un documento con saldo. Vencida → rojo; vence dentro de
 * `avisoDias` (cartera.aviso_dias, el mismo umbral de la bandeja; el borde exacto cuenta como por vencer) → ámbar;
 * más lejos → azul suave; sin vencimiento → verde. Sin el umbral cargado aún no se marca ámbar.
 */
export function varianteVencimiento(d: { vence_el: string | null; dias_vencido: number; dias_para_vencer: number }, avisoDias?: number): VarianteVencimiento {
  if (d.dias_vencido > 0) return 'vencida'
  if (!d.vence_el) return 'al-dia'
  return avisoDias !== undefined && d.dias_para_vencer <= avisoDias ? 'por-vencer' : 'lejana'
}
