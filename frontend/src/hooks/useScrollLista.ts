import { useCallback, useEffect, useRef } from 'react'
import { useLocation } from 'react-router-dom'

/**
 * RF-29 (S-124): recuerda hasta dónde se desplazó la tabla de una lista y lo restaura al volver de un detalle
 * (miga «Regresar» o «atrás»). Solo guarda la posición (un número) por URL en `sessionStorage`, nunca datos de formularios.
 * Se pone el `ref` que devuelve en el contenedor que se desplaza y `listo` en true cuando ya llegaron las filas
 * (la posición se restaura una sola vez por URL, cuando hay contenido).
 */
export function useScrollLista(listo: boolean) {
  const { pathname, search } = useLocation()
  const clave = `scroll:${pathname}${search}`
  const el = useRef<HTMLDivElement | null>(null)
  const restaurada = useRef<string | null>(null)

  const ref = useCallback((nodo: HTMLDivElement | null) => { el.current = nodo }, [])

  useEffect(() => {
    if (!listo || restaurada.current === clave) return
    restaurada.current = clave
    let guardada = 0
    try { guardada = Number(sessionStorage.getItem(clave) ?? 0) || 0 } catch { /* sin almacenamiento */ }
    if (el.current && guardada > 0) el.current.scrollTop = guardada
  }, [listo, clave])

  useEffect(() => {
    const nodo = el.current
    if (!nodo) return
    const guardar = () => { try { sessionStorage.setItem(clave, String(nodo.scrollTop)) } catch { /* sin almacenamiento */ } }
    nodo.addEventListener('scroll', guardar, { passive: true })
    return () => nodo.removeEventListener('scroll', guardar)
  }, [clave, listo])

  return ref
}
