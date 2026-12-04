import { useEffect, useRef, type ReactNode } from 'react'

/** S-152 / S-153: la confirmación se cancela sola a los 4 s. */
export const MS_CONFIRMACION_QUITAR = 4000

/**
 * Confirmación de dos pasos en la misma fila (sin modal ni motivo): primer clic en `boton`, luego
 * «¿Quitar …? Sí · No». Sí confirma; No, Escape o 4 s sin responder la cancelan. El foco pasa a «Sí» (la pantalla
 * ya cuenta la confirmación como diálogo, así que el lector no se lo quita) y, al terminar, lo recupera el lector.
 */
export default function ConfirmarEnFila({ boton, pregunta, nombre, confirmando, pendiente, onCancelar, onConfirmar }: {
  /** El botón que pide confirmar (se muestra mientras no se pregunta). */
  boton: ReactNode
  pregunta: ReactNode
  /** Nombre accesible del grupo: «¿Quitar CÓDIGO nombre?». */
  nombre: string
  confirmando: boolean
  pendiente: boolean
  onCancelar: () => void
  onConfirmar: () => void
}) {
  const si = useRef<HTMLButtonElement>(null)
  // El plazo no se reinicia por un render nuevo: onCancelar cambia en cada render y se lee desde un ref.
  const cancelar = useRef(onCancelar)
  cancelar.current = onCancelar

  useEffect(() => {
    if (!confirmando) return
    si.current?.focus()
    const t = setTimeout(() => cancelar.current(), MS_CONFIRMACION_QUITAR)
    return () => clearTimeout(t)
  }, [confirmando])

  if (!confirmando) return <>{boton}</>
  return (
    <span
      className="quitar-confirmar"
      role="group"
      aria-label={nombre}
      onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); onCancelar() } }}
    >
      <span className="quitar-pregunta" title={nombre}>{pregunta}</span>
      <button ref={si} type="button" className="peligro compacto" disabled={pendiente} onClick={onConfirmar}>Sí</button>
      <button type="button" className="compacto" disabled={pendiente} onClick={onCancelar}>No</button>
    </span>
  )
}
