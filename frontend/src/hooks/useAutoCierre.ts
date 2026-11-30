import { useCallback, useEffect, useRef, useState } from 'react'

export type TonoAlerta = 'ok' | 'error' | 'atencion' | 'info'

/** Tiempo base por tono (ms). Ningún aviso queda fijo: el error es el que más dura. */
const BASE: Record<TonoAlerta, number> = { ok: 5000, info: 6000, atencion: 8000, error: 20000 }
const TOPE = 20000
const TOPE_ERROR = 30000
/** Tiempo extra de lectura por carácter, para que un mensaje largo no se vaya sin poder leerlo. */
const POR_CARACTER = 55

/** ms que debe verse un aviso: el del tono, o más si el texto es largo. Nunca más de 20 s (30 s un error). */
export function duracionAviso(tono: TonoAlerta, texto: string): number {
  return Math.min(tono === 'error' ? TOPE_ERROR : TOPE, Math.max(BASE[tono], 2500 + texto.length * POR_CARACTER))
}

/** Mayor retraso que admite setTimeout (2^31 - 1 ms): con más, el navegador dispara de inmediato. */
export const MAX_ESPERA = 2 ** 31 - 1
const ESPERA_DEFECTO = 5000

/** Acota una espera en ms: NaN toma `defecto`; nunca negativa ni mayor que lo que admite un temporizador. */
export function acotarEspera(ms: number, defecto: number = ESPERA_DEFECTO): number {
  if (Number.isNaN(ms)) return defecto
  return Math.min(Math.max(ms, 0), MAX_ESPERA)
}

/**
 * Cierre automático con pausa. Llama `alCerrar` pasados `espera` ms.
 * `pausar` / `reanudar` (mouse o foco encima) congelan la cuenta y la retoman donde iba.
 * Cambiar `clave` reinicia la cuenta (un aviso nuevo, aunque sea el mismo componente).
 */
export function useAutoCierre(espera: number | null, alCerrar: () => void, clave: unknown) {
  const [pausado, setPausado] = useState(false)
  const restante = useRef(0)
  const inicio = useRef(0)
  const cerrar = useRef(alCerrar)

  useEffect(() => { cerrar.current = alCerrar })

  useEffect(() => {
    restante.current = espera === null ? 0 : acotarEspera(espera)
    setPausado(false)
  }, [espera, clave])

  useEffect(() => {
    if (espera === null || pausado) return
    inicio.current = Date.now()
    const t = window.setTimeout(() => cerrar.current(), Math.max(restante.current, 0))
    return () => {
      window.clearTimeout(t)
      restante.current -= Date.now() - inicio.current
    }
  }, [espera, clave, pausado])

  const pausar = useCallback(() => setPausado(true), [])
  const reanudar = useCallback(() => setPausado(false), [])

  return { pausado, pausar, reanudar }
}
