import { useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import Icono, { type IconoNombre } from './Icono'

/** `texto` puede ser una muestra (p. ej. "Aa" en otro tamaño); entonces `nombre` da el nombre accesible. */
export interface OpcionSegmento<T extends string> { valor: T; texto: ReactNode; nombre?: string; icono?: IconoNombre }

/**
 * Control segmentado accesible: un radiogroup con botones role="radio" y foco itinerante.
 * Las flechas (y Inicio / Fin) cambian la opción y el foco se queda en el control. La opción
 * elegida se distingue también por la marca ✓ y el borde, no solo por el color.
 * Altura y ancho estables: cada segmento reserva SIEMPRE una ranura para el indicador (el ✓ reemplaza al icono propio
 * en la elegida, no se suma) y el peso del texto es el mismo elegido o no, así que seleccionar no cambia el tamaño.
 * Enter envía el formulario que lo contiene, si su botón de envío está habilitado.
 * S-92: `ancho="completo"` ocupa todo el ancho con opciones iguales (pestañas largas de una tarjeta).
 * S-95: `pendiente` marca la opción pulsada que espera confirmación; `describedBy` describe el grupo.
 */
export default function ControlSegmentado<T extends string>({ id, etiqueta, opciones, valor, onCambio, clase, ancho, pendiente, describedBy }: {
  id: string
  etiqueta: string
  opciones: OpcionSegmento<T>[]
  valor: T
  onCambio: (valor: T) => void
  /** Clase extra del contenedor (p. ej. para achicar unas pestañas sin tocar el resto). */
  clase?: string
  /** S-92: 'completo' = todo el ancho del contenedor, opciones del mismo ancho y textos que se parten sin cortarse. */
  ancho?: 'completo'
  /** S-95: opción elegida que espera confirmación (borde discontinuo). */
  pendiente?: T
  /** S-95: id del texto que describe el grupo (p. ej. un estado sin opción elegida). */
  describedBy?: string
}) {
  const botones = useRef<Array<HTMLButtonElement | null>>([])
  const grupo = useRef<HTMLDivElement>(null)
  const [marco, setMarco] = useState<{ x: number; y: number; w: number; h: number } | null>(null)

  useLayoutEffect(() => {
    const caja = grupo.current
    if (!caja) return
    const medir = () => {
      const i = opciones.findIndex((o) => o.valor === valor)
      const btn = botones.current[i]
      if (!btn) {
        setMarco(null)
        return
      }
      const siguiente = { x: btn.offsetLeft, y: btn.offsetTop, w: btn.offsetWidth, h: btn.offsetHeight }
      setMarco((previo) => (
        previo && previo.x === siguiente.x && previo.y === siguiente.y && previo.w === siguiente.w && previo.h === siguiente.h
          ? previo
          : siguiente
      ))
    }
    medir()
    if (typeof ResizeObserver === 'undefined') return
    const obs = new ResizeObserver(medir)
    obs.observe(caja)
    return () => obs.disconnect()
  }, [valor, opciones])

  const alPulsar = (e: KeyboardEvent<HTMLButtonElement>, i: number) => {
    const ultimo = opciones.length - 1
    const destino = {
      ArrowRight: i === ultimo ? 0 : i + 1,
      ArrowDown: i === ultimo ? 0 : i + 1,
      ArrowLeft: i === 0 ? ultimo : i - 1,
      ArrowUp: i === 0 ? ultimo : i - 1,
      Home: 0,
      End: ultimo,
    }[e.key]

    if (destino !== undefined) {
      e.preventDefault()
      onCambio(opciones[destino].valor)
      botones.current[destino]?.focus()
    } else if (e.key === 'Enter') {
      e.preventDefault()
      const form = e.currentTarget.form
      const enviar = form?.querySelector<HTMLButtonElement>('button[type="submit"]')
      if (form && enviar && !enviar.disabled) form.requestSubmit(enviar)
    }
  }

  return (
    <div className={['campo-segmentado', ancho === 'completo' && 'completo', clase].filter(Boolean).join(' ')}>
      <span id={`${id}-etiqueta`} className="etiqueta-campo">{etiqueta}</span>
      <div ref={grupo} role="radiogroup" aria-labelledby={`${id}-etiqueta`} aria-describedby={describedBy} className="segmentado">
        {marco && <span className={['segmento-fondo', pendiente === valor && 'pendiente'].filter(Boolean).join(' ')} aria-hidden="true" style={{ width: marco.w, height: marco.h, transform: `translate(${marco.x}px, ${marco.y}px)` }} />}
        {opciones.map((o, i) => {
          const elegida = o.valor === valor
          // Sin opción elegida (p. ej. una preferencia sin guardar), la primera recibe el Tab.
          const conFoco = elegida || (i === 0 && !opciones.some((x) => x.valor === valor))
          return (
            <button
              key={o.valor}
              ref={(b) => { botones.current[i] = b }}
              type="button"
              role="radio"
              aria-checked={elegida}
              tabIndex={conFoco ? 0 : -1}
              aria-label={o.nombre}
              className={['segmento', elegida && 'elegido', pendiente === o.valor && 'pendiente'].filter(Boolean).join(' ')}
              onClick={() => onCambio(o.valor)}
              onKeyDown={(e) => alPulsar(e, i)}
            >
              <span className="segmento-marca" aria-hidden="true">
                {elegida ? (
                  <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M5 12.5l4.5 4.5L19 7.5" />
                  </svg>
                ) : (o.icono ? <Icono nombre={o.icono} /> : null)}
              </span>
              <span className="segmento-texto">{o.texto}</span>
            </button>
          )
        })}
      </div>
    </div>
  )
}
