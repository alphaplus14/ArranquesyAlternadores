import { Link } from 'react-router-dom'
import { type UniversalInventario } from '../../api/tipos'
import Icono from '../../componentes/Icono'
import { useVerCostos } from '../../hooks/useVerCostos'
import '../consulta/costos.css'

import type { Modo } from './listado'
import { idHija, textoProveedores } from './listado'
import { Chevron } from './Chevron'

export interface PropsCeldasUniversal {
  u: UniversalInventario
  /** Copia visual fija bajo la cabecera: sin botones ni ids. */
  fijo?: boolean
  desplegado: boolean
  modo: Modo
  verCostos: ReturnType<typeof useVerCostos>
  esAdmin: boolean
  esMostrador: boolean
  puedeGestionar: boolean
  onAlternar: (u: UniversalInventario) => void
  onEditarUniversal: (u: UniversalInventario) => void
  /** Logística y admin: movimientos del universal (suma de sus referencias). */
  onVerMovimientos?: (u: UniversalInventario) => void
}

/** Fila agrupadora del universal: flecha, código, chip, total y (gestión) editar e historial. */
export function CeldasUniversal({ u, fijo = false, desplegado, verCostos, esAdmin, esMostrador, puedeGestionar, onAlternar, onEditarUniversal, onVerMovimientos }: PropsCeldasUniversal) {
  const abierto = desplegado
  const refs = `${u.cantidad_referencias} ${u.cantidad_referencias === 1 ? 'ref.' : 'refs.'}`
  const resumen = `Universal ${u.codigo}, ${u.cantidad_referencias} ${u.cantidad_referencias === 1 ? 'referencia' : 'referencias'}`
  return (
    <>
      <div role="cell" className="corta celda-referencia celda-universal" title={resumen}>
        {fijo ? (
          <span className="flecha-universal abierta" aria-hidden><Chevron /></span>
        ) : (
          <button
            type="button"
            id={`flecha-${u.id}`}
            className={`flecha-universal${abierto ? ' abierta' : ''}`}
            aria-expanded={abierto}
            aria-controls={abierto && u.referencias.length > 0 ? u.referencias.map((r) => idHija(u.id, r.id)).join(' ') : undefined}
            aria-label={`${abierto ? 'Ocultar' : 'Mostrar'} referencias de ${resumen}`}
            onClick={(e) => { e.stopPropagation(); onAlternar(u) }}
          >
            <Chevron />
          </button>
        )}
        <span className="solo-lector">Universal </span>
        <strong className="nombre-fila">{u.codigo}</strong>
        <span className="chip chip-universal">{refs}</span>
      </div>
      <div role="cell" data-etiqueta="Descripción" className="una-linea" title={u.descripcion ?? undefined}>{u.descripcion ?? '—'}</div>
      <div role="cell" data-etiqueta="Proveedor" className="dos-lineas celda-proveedor" title={u.proveedores.map((p) => p.nombre).join(', ')}>{textoProveedores(u)}</div>
      {/* S-82 (ajuste): precio y costo son de cada referencia: en el universal quedan vacíos. */}
      <div role="cell" className="col-numero celda-vacia" />
      {verCostos.ultimo && <div role="cell" className="col-numero celda-vacia" />}
      <div role="cell" data-etiqueta="Existencia" className={u.existencia_total === 0 ? 'agotado col-numero celda-existencia' : 'col-numero celda-existencia'} title="Suma de sus referencias">
        {u.bajo_minimo && !esMostrador && (
          <span className="chip bajo-minimo" title={`Mínimo ${u.minimo_efectivo ?? ''} sobre la suma${u.minimo_origen === 'general' ? ' (general)' : ''}`}>Bajo mínimo</span>
        )}
        <strong>{u.existencia_total}</strong>
      </div>
      {puedeGestionar && fijo && <div role="cell" />}
      {puedeGestionar && !fijo && (
        <div role="cell" className="acciones-fila">
          {onVerMovimientos ? (
            <button type="button" className="icono-accion" aria-label={`Ver movimientos del universal ${u.codigo}`} title="Ver movimientos (doble clic en la fila)" onClick={(e) => { e.stopPropagation(); onVerMovimientos(u) }}>
              <Icono nombre="inventario" />
            </button>
          ) : <span className="hueco-accion" />}
          <button type="button" className="icono-accion" aria-label={`Editar universal ${u.codigo}`} title="Editar universal" onClick={(e) => { e.stopPropagation(); onEditarUniversal(u) }}>
            <Icono nombre="editar" />
          </button>
          {esAdmin && (
            <Link className="icono-accion" to={`/admin/auditoria?tabla=codigos_universales&registro_id=${u.id}`} aria-label={`Historial del universal ${u.codigo}`} title="Historial" onClick={(e) => e.stopPropagation()}>
              <Icono nombre="auditoria" />
            </Link>
          )}
          {/* El universal no tiene menú «⋯»: su hueco mantiene la alineación con las referencias. */}
          <span className="hueco-accion" />
        </div>
      )}
    </>
  )

}
