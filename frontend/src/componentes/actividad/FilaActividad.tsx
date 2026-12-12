import type { MouseEvent } from 'react'
import { Link } from 'react-router-dom'
import type { EventoActividad } from '../../api/tipos'
import { formatearFechaHora } from '../../utilidades/fechas'
import { ROTULO_TIPO, horaRelativa, iniciales, nombreDe, rutaDe } from './actividad'

/**
 * S-180: un evento como notificación: iniciales del usuario, «Nombre resumen», hora relativa (fecha completa al
 * pasar el cursor), punto y fondo si está sin ver, marca si es importante y el rótulo de su parte del negocio. Con
 * pantalla conocida es un enlace; sin ella, texto.
 */
export default function FilaActividad({ evento, sinVer, alAbrir, ahora, rol }: {
  evento: EventoActividad
  sinVer: boolean
  /** Al seguir el enlace (la campana se cierra). */
  alAbrir?: () => void
  ahora?: Date
  /** S-185: el rol de quien mira decide a qué pantalla lleva el evento (el contable no entra a la Caja del admin). */
  rol?: string
}) {
  const nombre = nombreDe(evento)
  const ruta = rutaDe(evento, rol)
  const clase = ['actividad-fila', sinVer ? 'sin-ver' : '', evento.importante ? 'importante' : '', ruta ? 'con-enlace' : ''].filter(Boolean).join(' ')
  const contenido = (
    <>
      <span className={`actividad-avatar${evento.usuario ? '' : ' sistema'}`} aria-hidden>{iniciales(nombre)}</span>
      <span className="actividad-cuerpo">
        <span className="actividad-texto"><strong>{nombre}</strong> {evento.resumen}</span>
        {evento.detalle && <span className="actividad-detalle">{evento.detalle}</span>}
        <span className="actividad-meta">
          <span className={`actividad-tipo tipo-${evento.tipo}`}>{ROTULO_TIPO[evento.tipo]}</span>
          {evento.importante && <span className="actividad-importante">Importante</span>}
          <time dateTime={evento.creado_en} title={formatearFechaHora(evento.creado_en)}>{horaRelativa(evento.creado_en, ahora)}</time>
        </span>
      </span>
      {sinVer && <span className="actividad-punto"><span className="solo-lector">Sin ver</span></span>}
    </>
  )

  return (
    <li className={clase}>
      {ruta
        ? <Link to={ruta} className="actividad-enlace" onClick={(e: MouseEvent) => { if (!e.defaultPrevented) alAbrir?.() }}>{contenido}</Link>
        : <div className="actividad-enlace">{contenido}</div>}
    </li>
  )
}
