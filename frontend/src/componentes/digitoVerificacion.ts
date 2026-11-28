/**
 * RF-04 / RF-20 (S-24): espejo de `App\Support\DigitoVerificacion` solo para MOSTRAR el dígito de
 * verificación (DV) del NIT mientras se digita. El backend es quien lo calcula, lo valida y lo guarda.
 * Módulo 11 DIAN: pesos de derecha a izquierda; r = suma mod 11; DV = r si r <= 1, si no 11 - r.
 */
const PESOS = [3, 7, 13, 17, 19, 23, 29, 37, 41, 43, 47, 53, 59, 67, 71]

export const MIN_DIGITOS_NIT = 5
export const MAX_DIGITOS_NIT = 15

/** DV de una base de solo dígitos (1 a 15). */
export function calcularDv(base: string): number {
  const r = [...base].reverse().reduce((suma, d, i) => suma + Number(d) * PESOS[i], 0) % 11
  return r <= 1 ? r : 11 - r
}

/** Base (solo dígitos) y DV pegado: solo hay DV si el texto termina en guion y un único dígito. */
export function separarNit(texto: string): { base: string; dv: number | null } {
  const m = /^(.*\d)\s*-\s*(\d)$/.exec(texto.trim())
  return m ? { base: m[1].replace(/\D/g, ''), dv: Number(m[2]) } : { base: texto.replace(/\D/g, ''), dv: null }
}

/** DV calculado de lo digitado, o null si la base no tiene de 5 a 15 dígitos. */
export function dvDeNit(texto: string): number | null {
  const { base } = separarNit(texto)
  return base.length >= MIN_DIGITOS_NIT && base.length <= MAX_DIGITOS_NIT ? calcularDv(base) : null
}

/** NIT con su DV para mostrar: "900123456" + 8 → "900123456-8". Si ya trae su guion final o no hay DV, tal cual. */
export function nitConDv(nit: string, dv: number | null | undefined): string {
  return dv == null || /-\s*\d$/.test(nit.trim()) ? nit : `${nit.trim()}-${dv}`
}
