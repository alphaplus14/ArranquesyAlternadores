const NOMBRE_TIPO: Record<string, string> = { factura: 'Factura', remision: 'Remisión' }

/**
 * S-124 / S-73: columna «Documento»: el número en semibold y el tipo debajo en gris. Sin número se dice y se muestra el
 * id con el que se puede encontrar.
 */
export default function CeldaDocumento({ tipo, numero, id, unidad = 'venta' }: {
  tipo?: string | null
  numero?: string | null
  id: number
  unidad?: 'venta' | 'ingreso'
}) {
  const nombreTipo = tipo ? NOMBRE_TIPO[tipo] : undefined
  return (
    <span className="celda-documento">
      {numero ? <strong>{numero}</strong> : <span className="sin-numero">Sin número</span>}
      <small>{numero ? (nombreTipo ?? 'Venta') : nombreTipo ? `${nombreTipo} · ${unidad} #${id}` : `Venta #${id}`}</small>
    </span>
  )
}
