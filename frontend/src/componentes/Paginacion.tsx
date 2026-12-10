import { infoPagina, type Pagina } from '../api/tipos'

const textoRegistros = (total: number, de = 'registro') => (total === 0 ? `Sin ${de}s` : total === 1 ? `1 ${de}` : `${total.toLocaleString('es-CO')} ${de}s`)

/** S-124: pie de una lista que llega completa del servidor (sin páginas): solo el recuento. */
export function ConteoRegistros({ total }: { total: number }) {
  return <div className="paginacion"><span aria-live="polite">{textoRegistros(total)}</span></div>
}

export default function Paginacion<T>({ pagina, onCambiar, numeros = false, de }: {
  pagina?: Pagina<T>
  onCambiar: (n: number) => void
  /** S-124: «1 2 3» en vez de solo la página actual (hasta cinco alrededor de ella). */
  numeros?: boolean
  /** Qué se cuenta, en singular («movimiento»); por defecto «registro». */
  de?: string
}) {
  if (!pagina) return null
  const { actual, ultima, total } = infoPagina(pagina)
  const desde = Math.max(1, Math.min(actual - 2, ultima - 4))
  const visibles = numeros ? Array.from({ length: Math.min(5, ultima) }, (_, i) => desde + i) : [actual]

  return (
    <div className="paginacion">
      <span>{textoRegistros(total, de)}</span>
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
