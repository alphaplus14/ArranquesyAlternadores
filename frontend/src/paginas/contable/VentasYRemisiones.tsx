import InsigniaEstado from '../../componentes/InsigniaEstado'
import NombreTitular from '../../componentes/NombreTitular'
import { VacioFiltros } from '../../componentes/BarraFiltros'
import { fechaCorta, hoy } from '../../componentes/fechas'
import { pesos } from '../../componentes/numeros'
import type { FilaRemisionPendiente, FilaVentaCredito, PaginaInforme } from '../../api/tipos'
import './tablas-informe.css'

/** RF-18 / S-89: «Ventas a crédito» y «Remisiones». Solo presentación; umbrales de alerta en S-165 y columnas en S-166. */

/** S-165: remisión en ámbar desde estos días. */
const DIAS_ALERTA_REMISION = 30
/** S-165: venta a crédito en ámbar si vence en estos días o menos (y aún debe). */
const DIAS_ALERTA_VENCE = 7

const dias = (n: number) => `${n} ${n === 1 ? 'día' : 'días'}`
const diferenciaDias = (desde: string, hasta: string) => Math.round((Date.parse(hasta) - Date.parse(desde)) / 86_400_000)

type Comunes = { filtrado: boolean; onLimpiar: () => void }

/** Texto bajo la fecha de vencimiento. Sin saldo no se habla de plazos ni se alerta; anulada, nada. */
function Plazo({ venta: f }: { venta: FilaVentaCredito }) {
  if (!f.vence_el || f.anulada) return null
  if (Number(f.saldo_pendiente) <= 0) return <small className="apoyo">Sin saldo</small>
  const n = diferenciaDias(hoy(), f.vence_el)
  const texto = n < 0 ? `vencida hace ${dias(-n)}` : n === 0 ? 'vence hoy' : `en ${dias(n)}`
  if (n > DIAS_ALERTA_VENCE) return <small className="apoyo">{texto}</small>
  return <span className="alerta"><InsigniaEstado variante={n < 0 ? 'vencida' : 'por-vencer'}>{texto}</InsigniaEstado></span>
}

export function TablaVentas({ datos, filtrado, onLimpiar }: { datos: PaginaInforme<FilaVentaCredito> } & Comunes) {
  return (
    <table className="tabla-informe tabla-ventas-credito">
      <colgroup><col className="c-titular" /><col className="c-vence" /><col className="c-valor" /></colgroup>
      <thead><tr><th>Cliente</th><th>Vence</th><th className="cifra">Total</th></tr></thead>
      <tbody>
        {datos.data.map((f) => {
          const documento = f.documento ?? (f.factura_contapyme ? `FE ${f.factura_contapyme}` : null)
          const apoyo = [`Venta #${f.id}`, documento, fechaCorta(f.fecha)].filter(Boolean).join(' · ')
          return (
            <tr key={f.id}>
              <td>
                <span className="titular"><NombreTitular nombre={f.cliente.nombre} />{f.anulada && <span className="chip">Anulada</span>}</span>
                <small className="apoyo" title={apoyo}>{apoyo}</small>
              </td>
              <td>{f.vence_el ? fechaCorta(f.vence_el) : '—'}<Plazo venta={f} /></td>
              <td className="cifra valor">{pesos(f.total)}</td>
            </tr>
          )
        })}
        {datos.data.length === 0 && <tr><td colSpan={3} className="vacio"><VacioFiltros hayFiltros={filtrado} sinFiltros="No hay ventas a crédito en el período." onLimpiar={onLimpiar} /></td></tr>}
        {datos.data.length > 0 && <tr className="fila-total"><td colSpan={2}>{filtrado ? 'Totales de lo filtrado' : 'Totales'}</td><td className="cifra valor">{pesos(datos.totales.total)}</td></tr>}
      </tbody>
    </table>
  )
}

export function TablaRemisiones({ datos, filtrado, onLimpiar }: { datos: PaginaInforme<FilaRemisionPendiente> } & Comunes) {
  return (
    <table className="tabla-informe tabla-remisiones">
      <colgroup><col className="c-titular" /><col className="c-fecha" /><col className="c-antiguedad" /><col className="c-valor" /></colgroup>
      <thead><tr><th>Proveedor</th><th>Fecha</th><th>Antigüedad</th><th className="cifra">Valor provisional</th></tr></thead>
      <tbody>
        {datos.data.map((f) => {
          const apoyo = `Remisión ${f.numero_documento}${f.factura_borrador ? ` · Factura en borrador ${f.factura_borrador.numero_documento}` : ''}`
          return (
            <tr key={f.id}>
              <td><NombreTitular nombre={f.proveedor.nombre} /><small className="apoyo" title={apoyo}>{apoyo}</small></td>
              <td>{fechaCorta(f.fecha)}</td>
              <td>{f.dias >= DIAS_ALERTA_REMISION ? <InsigniaEstado variante="por-vencer">{dias(f.dias)}</InsigniaEstado> : dias(f.dias)}</td>
              <td className="cifra valor">{f.total === null ? '—' : pesos(f.total)}</td>
            </tr>
          )
        })}
        {datos.data.length === 0 && <tr><td colSpan={4} className="vacio"><VacioFiltros hayFiltros={filtrado} sinFiltros="Todas las remisiones están facturadas." onLimpiar={onLimpiar} /></td></tr>}
        {datos.data.length > 0 && <tr className="fila-total"><td colSpan={3}>{filtrado ? 'Total de lo filtrado' : 'Total'}</td><td className="cifra valor">{pesos(datos.totales.total)}</td></tr>}
      </tbody>
    </table>
  )
}
