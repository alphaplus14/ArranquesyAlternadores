import type { MovimientoCaja } from '../../api/tipos'

/** S-76: el recaudo no mueve saldos de cartera; solo deja de sumar en la caja del día. */
export const AYUDA_ANULAR_RECAUDO = 'El recaudo seguirá visible como anulado y deja de sumar en la caja del día.'

/**
 * S-52 / S-157: solo `otro_ingreso` e `ingreso_mostrador` pueden entrar por banco, datáfono o billetera; el resto es efectivo.
 * El texto sigue el tipo de la cuenta del movimiento, no el grupo.
 */
export function ayudaAnularMovimiento(m: Pick<MovimientoCaja, 'grupo' | 'cuenta'>): string {
  const entra = m.grupo === 'otro_ingreso' || m.grupo === 'ingreso_externo' || m.grupo === 'ingreso_mostrador'
  const sitio = m.cuenta.tipo === 'efectivo' ? 'el efectivo del día' : `lo registrado en ${m.cuenta.nombre} (${m.cuenta.tipo})`
  return entra
    ? `El movimiento seguirá visible como anulado y ${m.cuenta.tipo === 'efectivo' ? `${sitio} baja` : `${sitio} deja de contar`}.`
    : `El movimiento seguirá visible como anulado y ${m.cuenta.tipo === 'efectivo' ? `${sitio} vuelve a subir` : `${sitio} vuelve a contar`}.`
}
