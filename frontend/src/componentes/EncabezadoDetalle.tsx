import type { ReactNode } from 'react'
import BotonRegresar from './BotonRegresar'
import Icono, { type IconoNombre } from './Icono'

/**
 * S-124: encabezado de un detalle en una sola línea: «Regresar» (vuelve a la lista con su estado), icono decorativo,
 * nombre con sus datos debajo y, a la derecha, las acciones de la pantalla (`children`).
 */
export default function EncabezadoDetalle({ alternativa, destino, icono, titulo, insignia, detalle, children }: {
  /** Lista a la que se va si se entró directo (sin historial). */
  alternativa: string
  destino: string
  icono: IconoNombre
  titulo: string
  /** Marca junto al nombre (p. ej. «Inactivo»). */
  insignia?: ReactNode
  detalle?: string
  children?: ReactNode
}) {
  return (
    <div className="pagina-encabezado encabezado-volver cuenta-encabezado">
      <BotonRegresar alternativa={alternativa} destino={destino} />
      <span className="cuenta-icono" aria-hidden="true"><Icono nombre={icono} /></span>
      <div className="cuenta-titular">
        <div className="cuenta-nombre">
          <h1 title={titulo}>{titulo}</h1>
          {insignia}
        </div>
        {detalle && <p className="cuenta-datos" title={detalle}>{detalle}</p>}
      </div>
      {children && <div className="cuenta-acciones">{children}</div>}
    </div>
  )
}
