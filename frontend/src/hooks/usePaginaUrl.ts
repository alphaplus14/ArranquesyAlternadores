import { useCallback } from 'react'
import { useSearchParams } from 'react-router-dom'

/**
 * S-124: la página de un listado en la URL (`?pagina=3`; la primera se omite), para que al abrir un detalle y
 * volver, o con «atrás» del navegador, la lista reaparezca en la misma página. Se pasa a `useListaPaginada`.
 */
export function usePaginaUrl(nombre = 'pagina') {
  const [params, setParams] = useSearchParams()
  const valor = Math.max(1, Number(params.get(nombre) ?? 1) || 1)
  const alCambiar = useCallback((n: number) => {
    setParams((actual) => {
      const p = new URLSearchParams(actual)
      if (n <= 1) p.delete(nombre)
      else p.set(nombre, String(n))
      return p
    }, { replace: true })
  }, [setParams, nombre])
  return { valor, alCambiar }
}
