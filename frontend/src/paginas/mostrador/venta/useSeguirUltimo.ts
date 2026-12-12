import { useCallback, useEffect, useRef, type UIEvent } from 'react'

/**
 * RF-06: la lista de ítems baja (o sube) sola hasta la fila que acaba de recibir un escaneo, salvo que la persona
 * haya subido a propósito; vuelve a seguir cuando ella regresa al final. Solo usa refs: no vuelve a pintar la venta,
 * no toca el foco y mueve únicamente su contenedor (nunca la ventana).
 *
 * `tick` cambia con cada escaneo nuevo; `ventaId` reinicia el seguimiento.
 */
export function useSeguirUltimo(ventaId: number | null, tick: number) {
  const caja = useRef<HTMLDivElement>(null)
  const suelta = useRef(false)
  const anterior = useRef(0)
  /** Posición a la que movió el propio hook: ese evento de scroll no es de la persona. */
  const propia = useRef<number | null>(null)

  useEffect(() => {
    suelta.current = false
    anterior.current = 0
    propia.current = null
  }, [ventaId])

  const onScroll = useCallback((e: UIEvent<HTMLDivElement>) => {
    const c = e.currentTarget
    const arriba = c.scrollTop
    const esPropio = propia.current !== null && Math.abs(arriba - propia.current) < 2
    propia.current = null
    if (c.scrollHeight - arriba - c.clientHeight < 4) suelta.current = false
    else if (!esPropio && arriba < anterior.current) suelta.current = true
    anterior.current = arriba
  }, [])

  useEffect(() => {
    const c = caja.current
    if (!tick || !c || suelta.current) return
    const fila = c.querySelector<HTMLElement>('tr[data-ultima]')
    if (!fila) return
    const marco = c.getBoundingClientRect()
    const r = fila.getBoundingClientRect()
    // El encabezado fijo tapa la parte de arriba del contenedor.
    const encabezado = c.querySelector('thead')?.getBoundingClientRect().height ?? 0
    const falta = r.bottom - marco.bottom
    const sobra = marco.top + encabezado - r.top
    const mover = falta > 0 ? falta : sobra > 0 ? -sobra : 0
    if (!mover) return
    c.scrollTop += mover
    propia.current = c.scrollTop
    anterior.current = c.scrollTop
  }, [tick])

  return { caja, onScroll }
}
