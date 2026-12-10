import { infoPagina, type Pagina } from '../api/tipos'

const textoRegistros = (total: number) => (total === 0 ? 'Sin registros' : total === 1 ? '1 registro' : `${total.toLocaleString('es-CO')} registros`)

/** S-124: pie de una lista que llega completa del servidor (sin páginas): solo el recuento. */
export function ConteoRegistros({ total }: { total: number }) {
  return <div className="paginacion"><span aria-live="polite">{textoRegistros(total)}</span></div>
}

export default function Paginacion<T>({ pagina, onCambiar, numeros = false }: {
  pagina?: Pagina<T>
  onCambiar: (n: number) => void
  /** S-124: «1 2 3» en vez de solo la página actual (hasta cinco alrededor de ella). */
  numeros?: boolean
}) {
  if (!pagina) return null
  const { actual, ultima, total } = infoPagina(pagina)
  const desde = Math.max(1, Math.min(actual - 2, ultima - 4))
  const visibles = numeros ? Array.from({ length: Math.min(5, ultima) }, (_, i) => desde + i) : [actual]

  return (
    <div className="paginacion">
      <span>{textoRegistros(total)}</span>
      <div className="paginacion-controles">
        <button type="button" aria-label="Primera página" disabled={actual <= 1} onClick={() => onCambiar(1)}>«</button>
        <button type="button" aria-label="Página anterior" disabled={actual <= 1} onClick={() => onCambiar(actual - 1)}>‹</button>
        {visibles.map((n) => n === actual
          ? <span key={n} className="pagina-actual" aria-current="page">{n}</span>
          : <button key={n} type="button" aria-label={`Página ${n}`} onClick={() => onCambiar(n)}>{n}</button>)}
        <button type="button" aria-label="Página siguiente" disabled={actual >= ultima} onClick={() => onCambiar(actual + 1)}>›</button>
        <button type="button" aria-label="Última página" disabled={actual >= ultima} onClick={() => onCambiar(ultima)}>»</button>
      </div>
    </div>
  )
}
