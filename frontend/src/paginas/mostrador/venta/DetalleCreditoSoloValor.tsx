import { NOMBRE_TIPO_DOCUMENTO, type Venta as TVenta } from '../../../api/tipos'
import { formatearFecha } from '../../../utilidades/fechas'
import { pesos } from '../../../componentes/numeros'
const fechaCorta = formatearFecha

/** S-73: detalle de una venta a crédito de solo valor (sin ítems ni escáner). */
export function DetalleCreditoSoloValor({ venta }: { venta: TVenta }) {
  return (
    <dl className="datos-fijos credito-detalle">
      <div><dt>Cliente</dt><dd>{venta.cliente?.nombre ?? '—'}{venta.cliente?.documento ? ` · ${venta.cliente.documento}` : ''}</dd></div>
      <div><dt>Tipo</dt><dd>{venta.tipo_documento ? NOMBRE_TIPO_DOCUMENTO[venta.tipo_documento] : '—'}</dd></div>
      <div><dt>Número</dt><dd>{venta.factura_contapyme || '—'}</dd></div>
      <div><dt>Valor total (IVA incluido)</dt><dd><strong>{pesos(venta.valor_total ?? 0)}</strong></dd></div>
      <div><dt>Vencimiento</dt><dd>{venta.vence_el ? fechaCorta(venta.vence_el) : '—'}</dd></div>
      <div><dt>Usuario</dt><dd>{venta.usuario?.name ?? '—'}</dd></div>
      <div><dt>Estado</dt><dd>{venta.anulada ? 'Anulada' : 'Vigente'}</dd></div>
    </dl>
  )
}
