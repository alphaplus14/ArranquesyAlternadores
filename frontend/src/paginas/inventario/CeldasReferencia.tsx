import { Link } from 'react-router-dom'
import { type Referencia } from '../../api/tipos'
import ChipCalidad from '../../componentes/ChipCalidad'
import Icono from '../../componentes/Icono'
import { useVerCostos } from '../../hooks/useVerCostos'
import '../consulta/costos.css'

import type { Modo } from './listado'
import { sinPrecio } from './listado'
import { CeldaUltimoCosto } from './CeldaUltimoCosto'
import { MenuFila } from './MenuFila'

export interface PropsCeldasReferencia {
  r: Referencia
  /** Solo en las hijas de un universal. */
  descripcionUniversal?: string | null
  modo: Modo
  verCostos: ReturnType<typeof useVerCostos>
  esAdmin: boolean
  esMostrador: boolean
  puedeGestionar: boolean
  confirmando: number | null
  errorFila: { id: number; texto: string } | null
  cambiandoEstado: boolean
  onEditar: (r: Referencia) => void
  /** Logística y admin: abre Movimientos → «Por producto» con esta referencia (el mostrador no la recibe, S-87). */
  onVerMovimientos?: (r: Referencia) => void
  onCambiarEstado: (r: Referencia, accion: 'desactivar' | 'reactivar') => void
  onPedirDesactivar: (id: number) => void
  onCancelarDesactivar: () => void
  onCerrarError: () => void
}

/** Celdas de una referencia (suelta o hija) y sus acciones, según el rol. */
export function CeldasReferencia({ r, descripcionUniversal, verCostos, esAdmin, esMostrador, puedeGestionar, confirmando, errorFila, cambiandoEstado, onEditar, onVerMovimientos, onCambiarEstado, onPedirDesactivar, onCancelarDesactivar, onCerrarError }: PropsCeldasReferencia) {
  // La hija que repite la descripción de su universal se atenúa (no se oculta: sigue siendo buscable).
  const repiteUniversal = !!descripcionUniversal && descripcionUniversal.trim().toUpperCase() === r.descripcion.trim().toUpperCase()
  // Un hueco por acción aunque no aplique: los iconos quedan en la misma columna en todas las filas.
  const accionesReferencia = () => (
    <div role="cell" className="acciones-fila">
      {onVerMovimientos ? (
        <button type="button" className="icono-accion" aria-label={`Ver movimientos de ${r.codigo_referencia}`} title="Ver movimientos (doble clic en la fila)" onClick={() => onVerMovimientos(r)}>
          <Icono nombre="inventario" />
        </button>
      ) : <span className="hueco-accion" />}
      {r.activo === false ? (
        <button type="button" className="icono-accion ok" aria-label={`Reactivar ${r.codigo_referencia}`} title="Reactivar" disabled={cambiandoEstado} onClick={() => onCambiarEstado(r, 'reactivar')}>
          <Icono nombre="reactivar" />
        </button>
      ) : (
        <button type="button" className="icono-accion" aria-label={`Editar ${r.codigo_referencia}`} title="Editar" onClick={() => onEditar(r)}>
          <Icono nombre="editar" />
        </button>
      )}
      {esAdmin && (
        <Link className="icono-accion" to={`/admin/auditoria?tabla=referencias&registro_id=${r.id}`} aria-label={`Historial de ${r.codigo_referencia}`} title="Historial">
          <Icono nombre="auditoria" />
        </Link>
      )}
      {r.activo === false
        ? <span className="hueco-accion" />
        : <MenuFila etiqueta={`Más acciones de ${r.codigo_referencia}`} opciones={[{ texto: 'Desactivar', peligro: true, onElegir: () => onPedirDesactivar(r.id) }]} />}
    </div>
  )

  return (
    <>
      <div role="cell" className="corta celda-referencia" title={r.codigo_fabricante ? `${r.codigo_referencia} · código de barras ${r.codigo_fabricante}` : r.codigo_referencia}>
        <span className="referencia-linea">
          <strong className="nombre-fila">{r.codigo_referencia}</strong>
          <ChipCalidad calidad={r.calidad} />
          {r.activo === false && <span className="chip inactiva">Inactiva</span>}
        </span>
        {r.codigo_fabricante && r.codigo_fabricante.toUpperCase() !== r.codigo_referencia.toUpperCase() && (
          <small className="codigo-barras" aria-label={`Código de barras ${r.codigo_fabricante}`}>▮ {r.codigo_fabricante}</small>
        )}
      </div>
      <div role="cell" data-etiqueta="Descripción" className={`una-linea${repiteUniversal ? ' descripcion-repetida' : ''}`} title={r.descripcion}>{r.descripcion}</div>
      <div role="cell" data-etiqueta="Proveedor" className="dos-lineas celda-proveedor" title={r.proveedor?.nombre}>{r.proveedor?.nombre}</div>
      <div role="cell" data-etiqueta="Precio" className="col-numero celda-precio">{sinPrecio(r) ? <span className="chip sin-precio" title="No se puede vender hasta que el administrador le asigne un precio">Sin precio</span> : Number(r.precio_venta).toLocaleString('es-CO')}</div>
      {verCostos.ultimo && (
        <div role="cell" data-etiqueta="Costo" className="col-numero costos-celda">
          <CeldaUltimoCosto r={r} conEnlace={verCostos.historial} />
        </div>
      )}
      <div role="cell" data-etiqueta="Existencia" className={r.existencia === 0 ? 'agotado col-numero celda-existencia' : 'col-numero celda-existencia'}>
        {/* S-28: el backend no lo envía a mostrador; tampoco se pinta. */}
        {r.bajo_minimo && !esMostrador && (
          <span className="chip bajo-minimo" title={`Mínimo ${r.minimo_efectivo ?? ''}${r.minimo_por_universal ? ' (del universal, sobre la suma)' : r.minimo_origen === 'general' ? ' (general)' : ''}`}>Bajo mínimo</span>
        )}
        {r.existencia}
      </div>
      {puedeGestionar && accionesReferencia()}
      {confirmando === r.id && (
        <div className="fila-flotante" role="group" aria-label={`Desactivar ${r.codigo_referencia}`} onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onCancelarDesactivar() } }}>
          <span>¿Desactivar {r.codigo_referencia}?</span>
          <button type="button" className="peligro" disabled={cambiandoEstado} onClick={() => onCambiarEstado(r, 'desactivar')}>Sí</button>
          <button type="button" className="secundario" autoFocus onClick={() => { onCancelarDesactivar() }}>No</button>
        </div>
      )}
      {errorFila?.id === r.id && (
        <div className="fila-flotante error" role="alert">
          <span>{errorFila.texto}</span>
          <button type="button" className="secundario" onClick={() => { onCerrarError() }}>Entendido</button>
        </div>
      )}
    </>
  )
}
