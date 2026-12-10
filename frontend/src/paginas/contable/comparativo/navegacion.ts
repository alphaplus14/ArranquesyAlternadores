import type { MouseEvent } from 'react'
import type { Area } from './Bloque'

/** S-175: id del bloque de un área; destino de las tarjetas del resumen. */
export const idBloque = (area: Area) => `comp-bloque-${area}`

/** Desplaza la pantalla al bloque y le pasa el foco (para el teclado y los lectores de pantalla). Sin animación si se pidió reducirla. */
export function irABloque(e: MouseEvent<HTMLAnchorElement>, id: string) {
  const destino = document.getElementById(id)
  if (!destino) return
  e.preventDefault()
  const reducir = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  destino.scrollIntoView?.({ behavior: reducir ? 'auto' : 'smooth', block: 'start' })
  destino.focus({ preventScroll: true })
}
