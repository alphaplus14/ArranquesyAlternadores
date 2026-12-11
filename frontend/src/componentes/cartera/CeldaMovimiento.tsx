import { NOMBRE_MEDIO, type DocumentoMovimiento, type MovimientoCuenta } from '../../api/tipos'
import InsigniaEstado from '../InsigniaEstado'
import { fechaCorta } from '../fechas'
import { pesos } from '../numeros'
import { formatearFechaHora } from '../../utilidades/fechas'

const NOMBRE_TIPO = { factura: 'Factura', remision: 'Remisión' } as const

/** «Factura 1512»; sin número, el id es lo único que lo identifica (S-73). */
const nombrar = (d: DocumentoMovimiento) => d.numero
  ? `${d.tipo ? NOMBRE_TIPO[d.tipo] : 'Venta'} ${d.numero}`
  : d.tipo ? `${NOMBRE_TIPO[d.tipo]} · venta #${d.venta_id}` : `Venta #${d.venta_id}`

/**
 * S-124: celda «Movimiento» del estado de cuenta (mostrador y contable): número del documento y etiqueta del tipo; debajo,
 * en gris, el detalle. Solo muestra lo que manda el servidor.
 */
export default function CeldaMovimiento({ m }: { m: MovimientoCuenta }) {
  // Lo que no trae los datos estructurados se muestra con su texto, como antes.
  if (m.documento === undefined && m.tipo !== 'abono') return <span className="mov-celda"><span className="mov-titulo"><strong>{m.descripcion}</strong></span></span>

  const medio = m.cuenta ?? (m.medio ? NOMBRE_MEDIO[m.medio] : null)
  const aplicaciones = m.tipo === 'abono' ? (m.aplicaciones ?? []) : []
  const facturas = aplicaciones.filter((a) => !a.saldo_a_favor)
  // Un recibo repartido (o con saldo a favor) se identifica por su número; sus documentos van en el desplegable.
  const repartido = aplicaciones.length > 1 || (aplicaciones.length === 1 && !!m.con_saldo_a_favor)
  const doc = repartido ? null : (m.documento ?? facturas[0]?.venta ?? null)
  const recibo = m.recibo_id ? `Recibo #${m.recibo_id}` : null

  const titulo = doc
    ? (doc.numero ? <strong>{doc.numero}</strong> : <span className="mov-atenuado">Sin número</span>)
    : recibo ? <strong>{recibo}</strong> : <span className="mov-atenuado">Sin documento</span>

  const etiqueta = m.tipo === 'venta' ? <InsigniaEstado variante="lejana">Venta a crédito</InsigniaEstado>
    : m.tipo === 'abono' ? <InsigniaEstado variante="al-dia">Abono</InsigniaEstado>
      : <InsigniaEstado variante="por-vencer">{m.tipo === 'anulacion_abono' ? 'Anulación de abono' : m.descripcion.startsWith('Devolución') ? 'Devolución' : 'Anulación'}</InsigniaEstado>

  let detalle: string[] = []
  if (m.tipo === 'venta' || m.tipo === 'reverso') {
    detalle = doc ? [doc.numero ? (doc.tipo ? NOMBRE_TIPO[doc.tipo] : 'Venta') : nombrar(doc)] : []
  } else if (m.tipo === 'abono') {
    detalle = [doc ? `Aplicado a ${nombrar(doc)}` : repartido ? '' : 'Abono general', medio ?? '', doc && recibo ? recibo : '', m.referencia ?? '']
  } else {
    detalle = [doc ? nombrar(doc) : '', m.fecha_abono ? `Abono del ${fechaCorta(m.fecha_abono)}` : '']
  }
  if (m.motivo) detalle.push(`Motivo: ${m.motivo}`)
  if (m.usuario) detalle.push(m.tipo === 'abono' ? `Registró ${m.usuario}` : m.usuario)
  const texto = detalle.filter(Boolean).join(' · ')

  return (
    <span className="mov-celda">
      <span className="mov-titulo">{titulo}{etiqueta}{m.anulado && <span className="chip anulado">Anulado</span>}</span>
      {repartido ? (
        <details className="mov-detalle aplicaciones-recibo">
          <summary>Aplicado a {facturas.length} documento(s){m.con_saldo_a_favor ? ' y saldo a favor' : ''}{texto && ` · ${texto}`}</summary>
          <ul>{aplicaciones.map((a, i) => <li key={`${a.venta_id ?? 'favor'}-${i}`}>{a.venta ? nombrar(a.venta) : a.documento}: {pesos(a.valor)}</li>)}</ul>
        </details>
      ) : texto && <small className="mov-detalle">{texto}</small>}
      {m.anulacion && <small className="mov-detalle">Anulado por {m.anulacion.usuario ?? '—'} el {formatearFechaHora(m.anulacion.fecha)}: {m.anulacion.motivo}</small>}
    </span>
  )
}

/** Cargo, abono (en verde y con signo menos) o saldo del estado de cuenta; sin valor, una raya. */
export function CifraMovimiento({ valor, abono = false, tachado = false }: { valor: string; abono?: boolean; tachado?: boolean }) {
  if (!Number(valor)) return <span className="mov-atenuado">—</span>
  const texto = abono ? `− ${pesos(valor)}` : pesos(valor)
  return <span className={[abono && 'mov-abono', tachado && 'valor-tachado'].filter(Boolean).join(' ') || undefined}>{texto}</span>
}
