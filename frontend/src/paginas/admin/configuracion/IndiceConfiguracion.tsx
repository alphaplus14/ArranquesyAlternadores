import type { MouseEvent } from 'react'
import Icono from '../../../componentes/Icono'
import { GRUPOS } from './secciones'

/**
 * S-119: índice de Configuración. En escritorio, columna fija a la izquierda con los grupos y sus ajustes, el que se
 * está viendo resaltado; en el celular, una fila de accesos a los tres grupos (sin desplazamiento horizontal).
 * Son enlaces normales (Tab y Enter; abrir en otra pestaña también funciona); el clic simple lo lleva sin recargar.
 */
export default function IndiceConfiguracion({ activo, onIr }: { activo: string; onIr: (id: string) => void }) {
  const ir = (e: MouseEvent<HTMLAnchorElement>, id: string) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
    e.preventDefault()
    onIr(id)
  }

  return (
    <nav className="config-indice" aria-label="Secciones de la configuración">
      <p className="config-indice-titulo" aria-hidden="true">En esta página</p>
      <ul className="config-indice-grupos">
        {GRUPOS.map((g) => {
          const grupoActivo = g.ajustes.some((a) => a.id === activo)
          return (
            <li key={g.id} className={grupoActivo ? 'config-indice-grupo activo' : 'config-indice-grupo'}>
              <a className="config-indice-grupo-enlace" href={`#${g.id}`} aria-current={grupoActivo ? 'true' : undefined} onClick={(e) => ir(e, g.id)}>
                <span className={`config-indice-icono tono-${g.tono}`} aria-hidden="true"><Icono nombre={g.icono} /></span>
                {g.titulo}
              </a>
              <ul className="config-indice-ajustes">
                {g.ajustes.map((a) => (
                  <li key={a.id}>
                    <a href={`#${a.id}`} aria-current={a.id === activo ? 'location' : undefined} onClick={(e) => ir(e, a.id)}>{a.titulo}</a>
                  </li>
                ))}
              </ul>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
