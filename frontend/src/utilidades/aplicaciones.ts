import { leerNumero } from '../componentes/numeros'
import { nombreVenta } from './cartera'
import type { VentaCartera } from '../api/tipos'

/** S-140: valor numérico de un texto en pesos (null si está vacío o es inválido). */
export function numeroDe(texto: string | undefined): number | null {
  if (texto === undefined || texto.trim() === '') return null
  const n = leerNumero(texto)
  return n === null || Number.isNaN(n) ? null : n
}

/** Centavos enteros: compara sumas de pesos sin errores de coma flotante. */
export const centavos = (n: number) => Math.round(n * 100)

/** S-79 / S-73: nombre de la factura o remisión en la lista. */
export function nombreDocumento(v: VentaCartera): string {
  if (!v.tipo_documento) return `Venta ${nombreVenta(v)}`
  const tipo = v.tipo_documento === 'factura' ? 'Factura' : 'Remisión'
  return v.factura_contapyme ? `${tipo} ${v.factura_contapyme}` : `${tipo} sin número · #${v.id}`
}

/**
 * Suma lo aplicado y marca si alguna fila es inválida o supera su pendiente.
 * @returns centavos aplicados y si todas las filas marcadas son válidas.
 */
export function resumirAplicaciones(ventas: VentaCartera[], aplicar: Record<number, string>): { centavos: number; valido: boolean; filas: number } {
  let total = 0
  let valido = true
  let filas = 0
  for (const v of ventas) {
    if (aplicar[v.id] === undefined) continue
    const n = numeroDe(aplicar[v.id])
    if (n === null || n <= 0 || centavos(n) > centavos(Number(v.pendiente))) {
      valido = false
      continue
    }
    total += centavos(n)
    filas += 1
  }
  return { centavos: total, valido, filas }
}

/**
 * S-141: marca las facturas `ids` (en ese orden) y rellena su «Aplicar» con min(pendiente, lo que falta
 * por aplicar del total disponible). Las que ya estaban marcadas no cambian. Sin nada por aplicar, la
 * factura queda marcada con el campo vacío (la cajera escribe el valor). Devuelve el mapa nuevo.
 */
export function marcarFacturas(ventas: VentaCartera[], aplicar: Record<number, string>, ids: number[], totalC: number, formato: (n: number) => string): Record<number, string> {
  const sig = { ...aplicar }
  let faltaC = totalC - resumirAplicaciones(ventas, aplicar).centavos
  for (const id of ids) {
    if (sig[id] !== undefined) continue
    const v = ventas.find((x) => x.id === id)
    if (!v) continue
    if (faltaC <= 0 && ids.length > 1) break // «Seleccionar todas» se detiene al agotar lo recibido
    const tomaC = Math.max(0, Math.min(centavos(Number(v.pendiente)), faltaC))
    sig[id] = tomaC > 0 ? formato(tomaC / 100) : ''
    faltaC -= tomaC
  }
  return sig
}

/**
 * S-144: reparte `totalC` centavos entre las facturas en el orden dado (ya ordenadas): cada una recibe
 * min(pendiente, lo que falta) y la que no recibe nada no se marca. Lo que sobra es saldo a favor.
 */
export function repartir(ventas: VentaCartera[], totalC: number, formato: (n: number) => string): Record<number, string> {
  const reparto: Record<number, string> = {}
  let faltaC = totalC
  for (const v of ventas) {
    if (faltaC <= 0) break
    const tomaC = Math.min(centavos(Number(v.pendiente)), faltaC)
    if (tomaC <= 0) continue
    reparto[v.id] = formato(tomaC / 100)
    faltaC -= tomaC
  }
  return reparto
}
