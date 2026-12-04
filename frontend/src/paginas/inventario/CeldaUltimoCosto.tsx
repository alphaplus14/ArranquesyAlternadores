import { useState } from 'react'
import { Link } from 'react-router-dom'
import { type Referencia } from '../../api/tipos'
import { formatoNumero } from '../../componentes/numeros'
import { RUTA_COSTOS } from '../../rutas'
import '../consulta/costos.css'
import DialogoCostoProducto from './DialogoCostoProducto'

/**
 * S-71: último costo de compra (neto unitario sin IVA). Con ver-historial-costos (admin, logística) es enlace
 * al historial. S-120: el mostrador lo ve como botón que abre el detalle de solo lectura (último y anterior,
 * sin enlaces a documentos ni a la pantalla de Costos). Sin compras: guion, salvo que la referencia traiga un costo
 * inicial (S-130): se muestra con la marca «inicial» y sin enlace, porque todavía no hay compra que abrir.
 */
export function CeldaUltimoCosto({ r, conEnlace }: { r: Referencia; conEnlace: boolean }) {
  const [abierto, setAbierto] = useState(false)
  const c = r.ultimo_costo
  if (!c) return <span className="costos-sin-dato" title="Sin compras confirmadas">—</span>
  const valor = `$ ${formatoNumero(c.valor)}`
  if (c.inicial) {
    return (
      <span title={`Costo neto inicial de ${r.codigo_referencia}: todavía no tiene compras confirmadas`} aria-label={`Costo inicial de ${r.codigo_referencia}: ${valor}`}>
        {valor} <small className="costos-inicial">inicial</small>
      </span>
    )
  }
  if (conEnlace) return <Link to={`${RUTA_COSTOS}?referencia=${r.id}`} title={`Ver el historial de costos de ${r.codigo_referencia}`}>{valor}</Link>
  return (
    <>
      <button type="button" className="enlace" title={`Ver el detalle del costo de ${r.codigo_referencia}`} aria-label={`Ver el detalle del costo de ${r.codigo_referencia}: ${valor}`} onClick={() => setAbierto(true)}>{valor}</button>
      {abierto && <DialogoCostoProducto referenciaId={r.id} codigo={r.codigo_referencia} onCerrar={() => setAbierto(false)} />}
    </>
  )
}
