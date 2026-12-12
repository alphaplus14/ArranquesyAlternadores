import type { MouseEvent } from 'react'
import { Link } from 'react-router-dom'
import Icono, { type IconoNombre } from './Icono'
import './botonCuadrado.css'

export type VarianteBotonFila = 'ver' | 'abrir' | 'pagar' | 'anular' | 'editar' | 'activar' | 'desactivar' | 'quitar' | 'guardar' | 'cancelar' | 'tabla' | 'lista'

const ICONO: Record<VarianteBotonFila, IconoNombre | null> = { ver: 'ojo', abrir: 'abrir', pagar: 'billetera', anular: 'prohibido', editar: 'editar', activar: 'activar', desactivar: 'desactivar', quitar: 'quitar', guardar: null, cancelar: null, tabla: 'tabla', lista: 'menu' }
const TEXTO: Record<VarianteBotonFila, string> = { ver: 'Ver', abrir: 'Abrir', pagar: 'Pagar', anular: 'Anular', editar: 'Editar', activar: 'Activar', desactivar: 'Desactivar', quitar: 'Quitar', guardar: 'Guardar', cancelar: 'Cancelar', tabla: 'Ver datos en tabla', lista: 'Ver todas' }
/** Acciones destructivas o que sacan algo de uso: borde y texto en el color de peligro (S-79). */
const PELIGRO: VarianteBotonFila[] = ['anular', 'desactivar', 'quitar']

/**
 * S-78: botón de acción de una fila de tabla (columna "Acciones"). Con `to` es un <Link> con
 * apariencia de botón (clic medio o Ctrl+clic abren en otra pestaña); sin `to`, un <button>.
 * `descripcion` va en aria-label: qué abre y de quién (p. ej. "Ver cuenta de Molpartes SAS").
 * Alto: 36 px (32 px con densidad compacta), 44 px en táctil o pantalla angosta; `compacto`, 28 px.
 * S-79: `anular`, `desactivar` y `quitar` son secundarios con texto y borde en el color de peligro y fondo suave;
 * `guardar` es primario; el resto, secundarios. La confirmación y el motivo los pone quien lo usa (reglas 8 y 9).
 */
export default function BotonFila({ variante, to, state, onClick, etiqueta, descripcion, disabled = false, title, compacto = false, soloIcono = false, cuadrado = false, onMouseEnter, onFocus, expandido, controla }: {
  variante: VarianteBotonFila
  to?: string
  /** Estado de navegación del <Link> (p. ej. los filtros de la lista de origen, para la miga de vuelta). */
  state?: unknown
  onClick?: (e: MouseEvent<HTMLButtonElement>) => void
  etiqueta?: string
  descripcion: string
  disabled?: boolean
  title?: string
  compacto?: boolean
  /** Solo el icono. El nombre queda en aria-label y en el título. */
  soloIcono?: boolean
  /** S-124: solo el icono, con el borde y el alto de los demás botones de la fila. El texto va en `title`. */
  cuadrado?: boolean
  /** Al pasar el puntero o enfocar: para precargar el destino. */
  onMouseEnter?: () => void
  onFocus?: () => void
  /** Botón que despliega algo: aria-expanded (y aria-controls con `controla`). */
  expandido?: boolean
  controla?: string
}) {
  const icono = ICONO[variante]
  const tonoIcono = PELIGRO.includes(variante) ? ' peligro' : variante === 'activar' ? ' ok' : variante === 'editar' || variante === 'ver' ? ' editar' : ''
  const clase = soloIcono
    ? `icono-accion${tonoIcono}`
    : `boton ${variante === 'pagar' || variante === 'guardar' ? 'primario' : 'secundario'} boton-fila${PELIGRO.includes(variante) ? ' boton-fila-anular' : ''}${compacto ? ' boton-fila-compacto' : ''}${cuadrado ? ' boton-cuadrado' : ''}`
  const contenido = soloIcono || cuadrado
    ? <Icono nombre={icono ?? 'editar'} />
    : (
      <>
        {icono && <Icono nombre={icono} />}
        <span>{etiqueta ?? TEXTO[variante]}</span>
        {/* Botón que despliega algo: el chevron gira según `expandido` (Comparativo, S-147). */}
        {variante === 'tabla' && <span className="boton-fila-chevron" aria-hidden><Icono nombre="chevron" /></span>}
      </>
    )
  const titulo = title ?? (soloIcono || cuadrado ? (etiqueta ?? TEXTO[variante]) : undefined)

  if (to && !disabled) {
    return <Link className={clase} to={to} state={state} aria-label={descripcion} title={titulo} onMouseEnter={onMouseEnter} onFocus={onFocus}>{contenido}</Link>
  }

  return (
    <button type="button" className={clase} aria-label={descripcion} title={titulo} disabled={disabled} aria-expanded={expandido} aria-controls={controla} onClick={onClick} onMouseEnter={onMouseEnter} onFocus={onFocus}>
      {contenido}
    </button>
  )
}
