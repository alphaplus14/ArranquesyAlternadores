import type { ReactNode } from 'react'
import Icono from '../../../componentes/Icono'
import type { GrupoAjustes } from './secciones'

/** S-119: un área de Configuración (Inventario, Panel de gestión, Caja): encabezado con icono y una línea, y sus ajustes. */
export default function GrupoConfiguracion({ grupo, children }: { grupo: GrupoAjustes; children: ReactNode }) {
  const tituloId = `${grupo.id}-titulo`
  return (
    <section id={grupo.id} className="config-grupo" aria-labelledby={tituloId} tabIndex={-1}>
      <header className="config-grupo-cabeza">
        <span className={`config-grupo-icono tono-${grupo.tono}`} aria-hidden="true"><Icono nombre={grupo.icono} /></span>
        <div className="config-grupo-texto">
          <h2 id={tituloId}>{grupo.titulo}</h2>
          <p>{grupo.descripcion}</p>
        </div>
      </header>
      <div className="config-grupo-ajustes">{children}</div>
    </section>
  )
}
