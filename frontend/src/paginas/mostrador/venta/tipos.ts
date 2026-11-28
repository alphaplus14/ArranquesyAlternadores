import { type VentaAbierta, type VentaItem } from '../../../api/tipos'

export interface ReversoPendiente { item?: VentaItem; tipo: 'devolucion' | 'anulacion' }
export interface DatosCredito { cliente_id: number; factura_contapyme: string | null; cliente: { id: number; nombre: string; documento: string | null } }
/**
 * S-46: venta que todavía no existe. Solo vive en la pantalla (forma de pago y cliente elegidos); el
 * primer escaneo exitoso la crea con su ítem (POST /ventas). Si ese escaneo falla, no queda nada.
 */
export type Borrador = { forma_pago: 'contado' } | { forma_pago: 'credito'; credito: DatosCredito }
export const BORRADOR_CONTADO: Borrador = { forma_pago: 'contado' }
/** A dónde va una lectura: una venta abierta (id) o un borrador (crea la venta). */
export type Destino = number | Borrador

/** Pregunta antes de empezar una venta igual a una que ya está abierta (S-40). */
export interface Duplicada { existente: VentaAbierta; abrirOtra: () => void }
