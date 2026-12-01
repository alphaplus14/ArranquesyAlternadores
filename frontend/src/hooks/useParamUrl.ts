import { useCallback } from 'react'
import { useSearchParams } from 'react-router-dom'

/**
 * S-124: un valor de pantalla (pestaña, texto de búsqueda…) guardado en la URL como `?nombre=valor`; el valor por
 * defecto se omite. Se escribe con `replace` (no ensucia el historial) y se conserva al volver de un detalle.
 * `alCambiar` lista otros parámetros que se quitan al cambiar este (p. ej. la página al cambiar la búsqueda).
 */
export function useParamUrl(nombre: string, defecto = '', alCambiar: string[] = []): [string, (valor: string) => void] {
  const [params, setParams] = useSearchParams()
  const valor = params.get(nombre) ?? defecto
  const claves = alCambiar.join(',')
  const fijar = useCallback((nuevo: string) => {
    setParams((actual) => {
      const p = new URLSearchParams(actual)
      if (nuevo === '' || nuevo === defecto) p.delete(nombre)
      else p.set(nombre, nuevo)
      for (const k of claves ? claves.split(',') : []) p.delete(k)
      return p
    }, { replace: true })
  }, [setParams, nombre, defecto, claves])
  return [valor, fijar]
}
