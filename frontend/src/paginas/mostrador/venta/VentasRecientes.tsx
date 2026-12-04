import BotonFila from '../../../componentes/BotonFila'
import { memo } from 'react'
import { NOMBRE_TIPO_DOCUMENTO, type TipoDocumentoVenta, type Venta as TVenta } from '../../../api/tipos'
import { formatearFechaHora } from '../../../utilidades/fechas'
import { pesos } from '../../../componentes/numeros'

/** Fila de "Ventas cerradas recientes" (GET /ventas?estado=cerrada). */
export interface VentaReciente {
  id: number
  created_at: string
  items_count: number
  total: string | number
  forma_pago: TVenta['forma_pago']
  cliente: { id: number; nombre: string } | null
  /** S-73: venta a crédito de solo valor. */
  tipo_documento?: TipoDocumentoVenta | null
  valor_total?: string | null
  anulada?: boolean
}

/**
 * Ventas cerradas recientes, al lado. Memoizada: un escaneo vuelve a pintar la venta 2 o 3 veces y
 * esta lista no cambia (sus props son los datos en caché y setVentaId, ambos estables).
 */
/** Texto plano del detalle (para el title cuando se trunca). */
const textoDetalle = (r: VentaReciente) =>
  `${r.tipo_documento && r.valor_total ? pesos(r.valor_total) : `${r.items_count} ${r.items_count === 1 ? 'ítem' : 'ítems'} · ${pesos(r.total)}`} · ${formatearFechaHora(r.created_at)}`

export const VentasRecientes = memo(function VentasRecientes({ ventas, total, onElegir }: {
  ventas: VentaReciente[] | undefined
  /** Total de ventas cerradas del usuario según el servidor; si supera las que llegan, el panel avisa «Últimas N». */
  total?: number
  onElegir: (id: number) => void
}) {
  return (
    <aside className="panel lateral" id="ventas-recientes">
      <h3>Ventas cerradas recientes</h3>
      {ventas && total !== undefined && total > ventas.length && <p className="recientes-limite">Últimas {ventas.length}</p>}
      {ventas && ventas.length === 0 && <p className="vacio recientes-vacio">Aún no hay ventas cerradas.</p>}
      <ul className="lista lista-recientes">
        {ventas?.map((r) => (
          <li key={r.id}>
            <span className="reciente-linea">
              <BotonFila variante="ver" compacto etiqueta={`#${r.id}`} descripcion={`Abrir la venta #${r.id}`} onClick={() => onElegir(r.id)} />
              {r.forma_pago === 'credito' ? <span className="chip credito">Crédito</span> : <span className="chip">Contado</span>}
              {r.tipo_documento && <span className="credito-documento">{NOMBRE_TIPO_DOCUMENTO[r.tipo_documento]}</span>}
              {r.forma_pago === 'credito' && <span className="reciente-cliente" title={r.cliente?.nombre}>{r.cliente?.nombre}</span>}
            </span>
            <small className={r.anulada ? 'reciente-detalle credito-anulada' : 'reciente-detalle'} title={textoDetalle(r)}>
              {r.tipo_documento && r.valor_total
                ? <span title="Valor total con IVA incluido">{pesos(r.valor_total)}</span>
                : <>{r.items_count} {r.items_count === 1 ? 'ítem' : 'ítems'} · <span title="Total con IVA incluido">{pesos(r.total)}</span></>}
              {' '}· {formatearFechaHora(r.created_at)}
            </small>
          </li>
        ))}
      </ul>
    </aside>
  )
})

export default VentasRecientes
