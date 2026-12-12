/**
 * RF-09 / RF-28 (solo presentación): la referencia de una fila de ítems (código y descripción) como botón. Al pulsarlo
 * se abre la ventana de la referencia (`DialogoReferenciaItem`); los campos de cantidad, costo, descuento e IVA y
 * «Quitar» son controles aparte y no abren nada. Es un botón, no solo texto con enlace, y dice qué hace.
 */
export default function BotonReferencia({ codigo, descripcion, descripcionPrimero = false, onAbrir }: {
  codigo: string
  descripcion?: string | null
  /** Detalle confirmado: la descripción como texto principal y el código debajo. */
  descripcionPrimero?: boolean
  onAbrir: () => void
}) {
  return (
    <button
      type="button"
      className="boton-referencia"
      title="Ver movimientos o editar"
      aria-label={`${codigo}${descripcion ? ` ${descripcion}` : ''}. Ver movimientos o editar`}
      onClick={onAbrir}
    >
      {descripcionPrimero && descripcion ? (
        <>
          <span className="ref-descripcion" title={descripcion}>{descripcion}</span>{' '}
          <small className="ref-codigo">{codigo}</small>
        </>
      ) : (
        <>
          {codigo}{' '}
          {descripcion ? <small title={descripcion}>{descripcion}</small> : null}
        </>
      )}
    </button>
  )
}
