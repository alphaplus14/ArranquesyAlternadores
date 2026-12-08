/** RF-13: borrador de un cliente, compartido por el alta (modal, S-171) y la edición en línea de Clientes. */
export interface BorradorCliente { nombre: string; documento: string; telefono: string; plazo_dias: string }

/** S-11: el plazo por defecto de un cliente nuevo es 30 días (visible, editable). */
export const CLIENTE_VACIO: BorradorCliente = { nombre: '', documento: '', telefono: '', plazo_dias: '30' }

/** Texto vacío = null; plazo vacío no se envía (el backend pone el suyo por defecto). */
export function datosDe(b: BorradorCliente) {
  return {
    nombre: b.nombre.trim(),
    documento: b.documento.trim() || null,
    telefono: b.telefono.trim() || null,
    ...(b.plazo_dias !== '' ? { plazo_dias: Number(b.plazo_dias) } : {}),
  }
}
