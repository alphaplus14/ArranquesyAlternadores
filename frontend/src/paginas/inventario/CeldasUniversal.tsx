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
  verIva: boolean
  esAdmin: boolean
  esMostrador: boolean
  puedeGestionar: boolean
  onAlternar: (u: UniversalInventario) => void
  onEditarUniversal: (u: UniversalInventario) => void
}

/** Fila agrupadora del universal: flecha, código, chip, total y (gestión) editar e historial. */
export function CeldasUniversal({ u, fijo = false, desplegado, modo, verCostos, verIva, esAdmin, esMostrador, puedeGestionar, onAlternar, onEditarUniversal }: PropsCeldasUniversal) {
  const completa = modo === 'completa'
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
        <strong>{u.codigo}</strong>
        <span className="chip chip-universal">{refs}</span>
      </div>
      <div role="cell" data-etiqueta="Descripción" className="corta" title={u.descripcion ?? undefined}>{u.descripcion ?? '—'}</div>
      <div role="cell" data-etiqueta="Proveedor" className="corta" title={u.proveedores.map((p) => p.nombre).join(', ')}>{textoProveedores(u)}</div>
      {completa && <div role="cell" className="corta" title={u.categoria?.nombre}>{u.categoria?.nombre}</div>}
      {/* S-82 (ajuste): precio, costo e IVA son de cada referencia: en el universal quedan vacíos. */}
      <div role="cell" className="col-numero celda-vacia" />
      {verCostos.ultimo && <div role="cell" className="col-numero celda-vacia" />}
      {verIva && (completa || modo === 'tarjetas') && <div role="cell" className="col-numero celda-vacia" />}
      <div role="cell" data-etiqueta="Existencia" className={u.existencia_total === 0 ? 'agotado col-numero celda-existencia' : 'col-numero celda-existencia'} title="Suma de sus referencias">
        {u.bajo_minimo && !esMostrador && (
          <span className="chip bajo-minimo" title={`Mínimo ${u.minimo_efectivo ?? ''} sobre la suma${u.minimo_origen === 'general' ? ' (general)' : ''}`}>Bajo mínimo</span>
        )}
        <strong>{u.existencia_total}</strong>
      </div>
      {puedeGestionar && fijo && <div role="cell" />}
      {puedeGestionar && !fijo && (
        <div role="cell" className="acciones-fila">
          <button type="button" className="icono-accion" aria-label={`Editar universal ${u.codigo}`} title="Editar universal" onClick={(e) => { e.stopPropagation(); onEditarUniversal(u) }}>
            <Icono nombre="editar" />
          </button>
          {esAdmin && (
            <Link className="icono-accion" to={`/admin/auditoria?tabla=codigos_universales&registro_id=${u.id}`} aria-label={`Historial del universal ${u.codigo}`} title="Historial" onClick={(e) => e.stopPropagation()}>
              <Icono nombre="auditoria" />
            </Link>
          )}
        </div>
      )}
    </>
  )

}
