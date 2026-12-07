import { useEffect, useId, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react'
import { createPortal } from 'react-dom'
import Icono from '../../componentes/Icono'

export interface OpcionMenuFila { texto: string; peligro?: boolean; onElegir: () => void }

/**
 * Menú «⋯» de una fila de Inventario. Va en un portal con posición fija: la lista virtualizada lo recortaría. Flechas,
 * Home y End recorren las opciones; Escape lo cierra y devuelve el foco al botón; Tab, clic fuera o scroll lo cierran.
 */
export function MenuFila({ etiqueta, opciones }: { etiqueta: string; opciones: OpcionMenuFila[] }) {
  const [posicion, setPosicion] = useState<CSSProperties | null>(null)
  const boton = useRef<HTMLButtonElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const id = useId()
  const abierto = posicion !== null

  const abrir = () => {
    const r = boton.current!.getBoundingClientRect()
    const alto = opciones.length * 44 + 10
    const right = Math.max(8, window.innerWidth - r.right)
    setPosicion(r.bottom + alto + 8 > window.innerHeight ? { right, bottom: window.innerHeight - r.top + 4 } : { right, top: r.bottom + 4 })
  }
  const cerrar = (devolverFoco: boolean) => {
    setPosicion(null)
    if (devolverFoco) boton.current?.focus()
  }

  useEffect(() => {
    if (!abierto) return
    panel.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus({ preventScroll: true })
    const fuera = (e: Event) => {
      const t = e.target as Node
      if (!panel.current?.contains(t) && !boton.current?.contains(t)) setPosicion(null)
    }
    const mover = () => setPosicion(null)
    document.addEventListener('mousedown', fuera)
    window.addEventListener('scroll', mover, true)
    window.addEventListener('resize', mover)
    return () => {
      document.removeEventListener('mousedown', fuera)
      window.removeEventListener('scroll', mover, true)
      window.removeEventListener('resize', mover)
    }
  }, [abierto])

  const alTeclear = (e: KeyboardEvent<HTMLDivElement>) => {
    // Los eventos del portal suben por el árbol de React: Esc no debe plegar el universal de la fila.
    e.stopPropagation()
    if (e.key === 'Tab') { e.preventDefault(); cerrar(true); return }
    if (e.key === 'Escape') { e.preventDefault(); cerrar(true); return }
    const items = [...(panel.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])]
    const actual = items.indexOf(document.activeElement as HTMLElement)
    const destino = { ArrowDown: actual + 1, ArrowUp: actual - 1, Home: 0, End: items.length - 1 }[e.key]
    if (destino === undefined || items.length === 0) return
    e.preventDefault()
    items[(destino + items.length) % items.length].focus()
  }

  return (
    <>
      <button
        ref={boton}
        type="button"
        className="icono-accion"
        aria-label={etiqueta}
        title="Más acciones"
        aria-haspopup="menu"
        aria-expanded={abierto}
        aria-controls={abierto ? id : undefined}
        onClick={() => (abierto ? cerrar(false) : abrir())}
        onKeyDown={(e) => { if (e.key === 'ArrowDown' && !abierto) { e.preventDefault(); abrir() } }}
      >
        <Icono nombre="puntos" />
      </button>
      {posicion && createPortal(
        <div ref={panel} id={id} role="menu" aria-label={etiqueta} className="menu-fila" style={posicion} onKeyDown={alTeclear}>
          {opciones.map((o) => (
            <button key={o.texto} type="button" role="menuitem" tabIndex={-1} className={`menu-usuario-item${o.peligro ? ' salir' : ''}`} onClick={() => { cerrar(false); o.onElegir() }}>
              {o.texto}
            </button>
          ))}
        </div>,
        document.body,
      )}
    </>
  )
}
