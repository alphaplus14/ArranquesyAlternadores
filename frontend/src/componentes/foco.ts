import type { KeyboardEvent } from 'react'
import { ATRIBUTO_DIALOGO } from './dialogoCierre'

const ENFOCABLES = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

/** Atributo del centro de alertas (S-158): su botón y su panel forman parte del recorrido de Tab de un diálogo. */
export const ATRIBUTO_CENTRO = 'data-centro-alertas'

export const hayDialogoAbierto = () => document.querySelector(`[${ATRIBUTO_DIALOGO}]`) !== null

const enfocables = (raiz: Element) =>
  [...raiz.querySelectorAll<HTMLElement>(ENFOCABLES)].filter((c) => c.tabIndex >= 0 && !c.closest('[hidden]'))

/** Controles del centro de alertas que se pueden alcanzar: solo la campana con el panel retraído, todo con el panel abierto. */
function controlesCentro(): HTMLElement[] {
  const partes = [...document.querySelectorAll(`[${ATRIBUTO_CENTRO}]:not(.vacio)`)]
  const abierto = partes.some((p) => p.classList.contains('abierto'))
  const todos = partes.flatMap((p) => enfocables(p))
  return abierto ? todos : todos.filter((c) => c.classList.contains('centro-boton'))
}

/**
 * Recorrido circular de Tab: los controles del diálogo y, a continuación, los del centro de alertas
 * (que se dibuja fuera del diálogo, en `document.body`). Del último del centro se vuelve al primero
 * del diálogo y al revés. Así el foco no cae en lo que hay detrás (por ejemplo, el campo de escaneo)
 * y las alertas siguen al alcance del teclado.
 */
function circular(e: { key: string; shiftKey: boolean; preventDefault: () => void }, caja: HTMLElement) {
  if (e.key !== 'Tab') return
  const propios = enfocables(caja)
  const centro = controlesCentro()
  const todos = [...propios, ...centro]
  if (todos.length === 0) return
  const activo = document.activeElement as HTMLElement | null
  const i = activo ? todos.indexOf(activo) : -1
  const ir = (c: HTMLElement) => { e.preventDefault(); c.focus() }

  if (i === -1) return ir(e.shiftKey ? todos[todos.length - 1] : todos[0])
  if (e.shiftKey) {
    if (i === 0) ir(todos[todos.length - 1])
    else if (propios.length > 0 && i === propios.length) ir(propios[propios.length - 1])
  } else if (i === todos.length - 1) ir(todos[0])
  else if (centro.length > 0 && i === propios.length - 1) ir(centro[0])
}

/**
 * Mantiene Tab y Shift+Tab dentro de un diálogo modal (y del centro de alertas): del último control
 * vuelve al primero y al revés.
 */
export function atraparTab(e: KeyboardEvent<HTMLElement>) {
  circular(e, e.currentTarget)
}

/** Tab dentro del centro de alertas con un diálogo abierto: sigue el mismo recorrido del diálogo de encima. */
export function atraparTabCentro(e: KeyboardEvent<HTMLElement>) {
  const cajas = document.querySelectorAll<HTMLElement>(`[${ATRIBUTO_DIALOGO}]`)
  const caja = cajas[cajas.length - 1]
  if (caja) circular(e, caja)
}
