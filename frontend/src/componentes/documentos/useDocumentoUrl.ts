import { useLocation, useSearchParams } from 'react-router-dom'
import type { ClaseDocumento } from '../../api/tipos'

/**
 * S-124: el documento abierto en la modal vive en la URL (`?doc=221`; `doc_tipo=ingreso` donde se mezclan ventas y
 * compras), así se puede recargar o compartir. Abrir y cerrar no tocan la página, los filtros ni el estado de navegación.
 */
export function useDocumentoUrl() {
  const [params, setParams] = useSearchParams()
  const { state } = useLocation()
  const id = Number(params.get('doc'))
  const abierto = Number.isInteger(id) && id > 0 ? id : null
  const clase: ClaseDocumento = params.get('doc_tipo') === 'ingreso' ? 'ingreso' : 'venta'

  const fijar = (doc: number | null, tipo?: ClaseDocumento) => setParams((actual) => {
    const n = new URLSearchParams(actual)
    if (doc === null) n.delete('doc'); else n.set('doc', String(doc))
    if (doc === null || tipo !== 'ingreso') n.delete('doc_tipo'); else n.set('doc_tipo', tipo)
    return n
  }, { replace: true, state })

  return { id: abierto, clase, abrir: (doc: number, tipo?: ClaseDocumento) => fijar(doc, tipo), cerrar: () => fijar(null) }
}
