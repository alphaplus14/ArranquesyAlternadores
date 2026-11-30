import { Link } from 'react-router-dom'
import { type Referencia } from '../../api/tipos'
import { formatoNumero } from '../../componentes/numeros'
import { RUTA_COSTOS } from '../../rutas'
import '../consulta/costos.css'

/**
 * S-71: último costo de compra (neto unitario sin IVA), solo el valor; la fecha está en el
 * historial. Con ver-historial-costos (admin, logística) es enlace al historial; para el mostrador, texto.
 */
export function CeldaUltimoCosto({ r, conEnlace }: { r: Referencia; conEnlace: boolean }) {
  const c = r.ultimo_costo
  if (!c) return <span className="costos-sin-dato" title="Sin compras confirmadas">—</span>
  const valor = `$ ${formatoNumero(c.valor)}`
  return conEnlace
    ? <Link className="enlace-costo" to={`${RUTA_COSTOS}?referencia=${r.id}`} title={`Ver el historial de costos de ${r.codigo_referencia}`}>{valor}</Link>
    : <span>{valor}</span>
}
