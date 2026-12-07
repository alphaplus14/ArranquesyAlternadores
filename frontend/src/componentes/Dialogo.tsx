import { useId, useRef, type KeyboardEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useBloquearScroll } from '../hooks/useBloquearScroll'
import { ATRIBUTO_DIALOGO, ContextoCierreDialogo, useClicEnFondo, useEscape, useSalidaDialogo, useTope } from './dialogoCierre'
import DialogoSalir from './DialogoSalir'

const ENFOCABLES = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

/** Tab y Shift+Tab no salen del diálogo (el lector de la venta queda detrás). */
function atraparTab(e: KeyboardEvent<HTMLElement>) {
  if (e.key !== 'Tab') return
  const controles = [...e.currentTarget.querySelectorAll<HTMLElement>(ENFOCABLES)].filter((c) => c.tabIndex >= 0)
  if (controles.length === 0) return
  const primero = controles[0]
  const ultimo = controles[controles.length - 1]
  const activo = document.activeElement

  if (e.shiftKey && (activo === primero || !e.currentTarget.contains(activo))) {
    e.preventDefault()
    ultimo.focus()
  } else if (!e.shiftKey && (activo === ultimo || !e.currentTarget.contains(activo))) {
    e.preventDefault()
    primero.focus()
  }
}

export type VarianteDialogo = 'cuenta' | 'ancha' | 'ficha' | 'referencia' | 'ingreso' | 'ingresorapido' | 'proveedor' | 'confirmar' | 'cierre' | 'historial' | 'salir'

const FONDO: Record<VarianteDialogo, string> = {
  // S-144: sin scroll de ventana; cabecera y pie fijos y el cuerpo desplaza dentro de la caja.
  cuenta: 'modal modal-cuenta',
  ancha: 'modal modal-cuenta',
  ficha: 'modal modal-ficha',
  referencia: 'modal modal-ficha',
  ingreso: 'modal modal-ingreso',
  ingresorapido: 'modal modal-cuenta',
  proveedor: 'modal modal-proveedor',
  confirmar: 'modal confirmar',
  // S-41: centrado, cabecera y pie fijos, cuerpo con scroll.
  cierre: 'modal modal-cierre',
  historial: 'modal modal-cierre',
  // ¿Salir sin guardar?: encima de cualquier modal, también de un diálogo apilado.
  salir: 'modal confirmar dialogo-salir',
}

const CAJA: Record<VarianteDialogo, string> = {
  cuenta: 'modal-caja cuenta-modal',
  ancha: 'modal-caja cuenta-modal dialogo-ancho',
  ficha: 'modal-caja cuenta-modal ficha-modal',
  referencia: 'modal-caja cuenta-modal ficha-modal referencia-modal',
  ingreso: 'modal-caja cuenta-modal ingreso-modal',
  // RF-26: «Registrar ingreso» de la Caja, vertical y angosta (520–560 px).
  ingresorapido: 'modal-caja cuenta-modal ingreso-rapido-modal',
  proveedor: 'modal-caja cuenta-modal proveedor-modal',
  confirmar: 'modal-caja cuenta-modal',
  cierre: 'modal-caja cuenta-modal cierre-modal',
  // Como el cierre, pero más ancho: listas largas de solo lectura (correcciones de un ingreso, RF-28).
  historial: 'modal-caja cuenta-modal cierre-modal dialogo-historial',
  salir: 'modal-caja cuenta-modal',
}

/**
 * Marco de un diálogo: overlay, foco, scroll y las bandas de cabeza y pie. El cuerpo lo trae quien
 * llama, en una o varias secciones.
 * Un solo camino para cerrar: la X, Esc, el clic en el fondo y los "Cancelar" (`BotonCancelar` o
 * `useCerrarDialogo`) pasan por `solicitarCierre`, que pregunta si hay cambios sin guardar. Con un
 * envío en curso (`pendiente`) nada cierra. Al cerrar, el foco vuelve a quien abrió la modal.
 * S-94: se dibuja en un portal (`document.body`), así nunca queda dentro de un `<form>` de la
 * pantalla. Los eventos de un portal siguen subiendo por el árbol de React: el submit del diálogo se
 * detiene aquí para que no dispare también el `onSubmit` del formulario que lo abrió.
 */
export default function Dialogo({
  titulo,
  descripcion,
  marca,
  onCerrar,
  pendiente = false,
  variante = 'cuenta',
  clase,
  alertdialog = false,
  modificado,
  confirmarSalida = true,
  textoSalir,
  onEnviar,
  pie,
  children,
}: {
  titulo: string
  descripcion?: ReactNode
  /** Contenido del círculo de la cabeza (inicial o icono). El marco lo pone este module. */
  marca?: ReactNode
  /** Cierre directo (sin preguntar): lo usa el padre también después de guardar con éxito. */
  onCerrar: () => void
  /** Con una petición en curso, la X, Esc, el fondo y Cancelar no cierran. */
  pendiente?: boolean
  variante?: VarianteDialogo
  /** Clase extra de la caja (la tarjeta), para una pantalla que pide su propio aspecto. */
  clase?: string
  alertdialog?: boolean
  /** Fuerza si hay cambios sin guardar (modales con listas u otro estado que no son campos). */
  modificado?: boolean
  /** false: confirmaciones de sí/no y vistas de solo lectura cierran directo, sin preguntar. */
  confirmarSalida?: boolean
  /** Texto de la pregunta de salida cuando hay cambios (por defecto, «¿Salir sin guardar?»). */
  textoSalir?: { titulo: string; descripcion: string }
  /** Si viene, el diálogo es un formulario y Enter lo envía. */
  onEnviar?: () => void
  pie?: ReactNode
  children?: ReactNode
}) {
  const tituloId = useId()
  const cajaRef = useRef<HTMLElement | null>(null)
  const esTope = useTope()
  useBloquearScroll()
  const { contexto, preguntando, seguirEditando } = useSalidaDialogo({ cajaRef, onCerrar, pendiente, modificado, confirmarSalida })
  useEscape(esTope, contexto.solicitarCierre)
  const fondo = useClicEnFondo(contexto.solicitarCierre)

  const caja = (
    <>
      <header className="modal-cabeza">
        {marca && <span className="avatar" aria-hidden>{marca}</span>}
        <div className="modal-cabeza-texto">
          <h2 id={tituloId}>{titulo}</h2>
          {descripcion && (typeof descripcion === 'string' ? <p>{descripcion}</p> : descripcion)}
        </div>
        <button type="button" className="icono-boton modal-cerrar" aria-label="Cerrar" title="Cerrar" disabled={pendiente} onClick={contexto.solicitarCierre}>
          <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" aria-hidden><path d="M6 6l12 12M18 6L6 18" /></svg>
        </button>
      </header>
      {children}
      {pie && <footer className="modal-pie">{pie}</footer>}
    </>
  )

  const props = {
    className: [CAJA[variante], clase].filter(Boolean).join(' '),
    role: alertdialog ? 'alertdialog' as const : 'dialog' as const,
    'aria-modal': true as const,
    'aria-labelledby': tituloId,
    [ATRIBUTO_DIALOGO]: '',
    onKeyDown: (e: KeyboardEvent<HTMLElement>) => { if (esTope) atraparTab(e) },
  }

  return createPortal(
    <ContextoCierreDialogo.Provider value={contexto}>
      <div className={FONDO[variante]} onMouseDown={fondo.onMouseDown} onClick={fondo.onClick}>
        {onEnviar
          ? <form ref={(el) => { cajaRef.current = el }} {...props} onSubmit={(e) => { e.preventDefault(); e.stopPropagation(); onEnviar() }}>{caja}</form>
          : <div ref={(el) => { cajaRef.current = el }} {...props}>{caja}</div>}
      </div>
      {preguntando && <DialogoSalir onSeguir={seguirEditando} onSalir={contexto.cerrarSinPreguntar} {...textoSalir} />}
    </ContextoCierreDialogo.Provider>,
    document.body,
  )
}

/** Una banda del cuerpo. `cuerpo` y `selector` conservan el scroll interno de ingreso y de filtros. */
export function DialogoSeccion({
  titulo,
  modo = 'seccion',
  children,
}: {
  titulo?: string
  modo?: 'seccion' | 'cuerpo' | 'selector'
  children: ReactNode
}) {
  const clase = modo === 'cuerpo' ? 'modal-seccion ingreso-modal-cuerpo' : modo === 'selector' ? 'modal-seccion selector-cuerpo' : 'modal-seccion'
  return (
    <section className={clase}>
      {titulo && <h3>{titulo}</h3>}
      {children}
    </section>
  )
}
