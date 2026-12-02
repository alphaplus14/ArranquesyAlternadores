import { useEffect, useState } from 'react'

/**
 * S-128: una alerta de éxito (`tipo: 'ok'`) se retira sola a los `ms` (por defecto 5 s) con una salida suave de `salidaMs`;
 * las de error, de atención y «sin coincidencia» se quedan. Cada alerta nueva es otro objeto: reinicia el temporizador, y
 * el efecto lo limpia al cambiar la alerta o al desmontar. No toca nada más (texto buscado, tabla). Devuelve la alerta que
 * está saliendo, para pintar la clase de la transición.
 */
export function useAvisoTemporal<T extends { tipo: string }>(aviso: T | null, quitar: (actual: (a: T | null) => T | null) => void, ms: number, salidaMs: number): T | null {
  const [saliendo, setSaliendo] = useState<T | null>(null)
  useEffect(() => {
    if (aviso?.tipo !== 'ok') return
    const salir = setTimeout(() => setSaliendo(aviso), ms)
    const borrar = setTimeout(() => quitar((actual) => (actual === aviso ? null : actual)), ms + salidaMs)
    return () => { clearTimeout(salir); clearTimeout(borrar) }
  }, [aviso, quitar, ms, salidaMs])
  return saliendo
}
