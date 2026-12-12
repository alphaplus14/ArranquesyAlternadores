/**
 * S-180: pie de la actividad. El servidor no cuenta el total (página por cursor), así que solo hay
 * anterior y siguiente. Cada cambio pide una página y la anterior sale de la vista.
 */
export default function PaginasActividad({
  numero, hayAnterior, haySiguiente, cargando, onAnterior, onSiguiente,
}: {
  numero: number
  hayAnterior: boolean
  haySiguiente: boolean
  cargando: boolean
  onAnterior: () => void
  onSiguiente: () => void
}) {
  if (!hayAnterior && !haySiguiente) return null
  return (
    <div className="paginacion">
      <span aria-live="polite">Página {numero}</span>
      <div className="paginacion-controles">
        <button type="button" aria-label="Página anterior" disabled={!hayAnterior || cargando} onClick={onAnterior}>‹</button>
        <span className="pagina-actual" aria-current="page">{numero}</span>
        <button type="button" aria-label="Página siguiente" disabled={!haySiguiente || cargando} onClick={onSiguiente}>›</button>
      </div>
    </div>
  )
}
