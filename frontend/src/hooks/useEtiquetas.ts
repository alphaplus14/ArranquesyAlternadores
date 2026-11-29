import { useCallback, useEffect, useRef, useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { api } from '../api/cliente'
import { pedirPdfEtiquetas, type CuerpoEtiquetas, type TamanoEtiqueta } from '../api/etiquetas'

export function useTamanosEtiqueta() {
  return useQuery({
    queryKey: ['etiquetas', 'tamanos'],
    queryFn: async () => (await api.get<TamanoEtiqueta[]>('/etiquetas/tamanos')).data,
    staleTime: Infinity,
  })
}

const LIBERAR_MS = 60_000

/**
 * Pide el PDF y lo abre. La ventana se abre ANTES de pedirlo (dentro del clic) para que el bloqueador
 * de ventanas no la impida; si aun así no abre, `enlace` trae la URL para mostrar «Abrir PDF».
 * Las URLs de objeto se liberan solas.
 */
export function useImprimirEtiquetas() {
  const [enlace, setEnlace] = useState<string | null>(null)
  const pendientes = useRef(new Set<string>())

  const liberar = useCallback((url: string) => {
    if (pendientes.current.delete(url)) URL.revokeObjectURL(url)
  }, [])
  useEffect(() => {
    const urls = pendientes.current
    return () => { urls.forEach((u) => URL.revokeObjectURL(u)); urls.clear() }
  }, [])

  const mutacion = useMutation({
    mutationFn: async (cuerpo: CuerpoEtiquetas) => {
      const ventana = window.open('', '_blank')
      try {
        const url = await pedirPdfEtiquetas(cuerpo)
        pendientes.current.add(url)
        return { url, ventana }
      } catch (e) {
        ventana?.close()
        throw e
      }
    },
    onMutate: () => setEnlace(null),
    onSuccess: ({ url, ventana }) => {
      if (ventana && !ventana.closed) {
        ventana.location.href = url
        window.setTimeout(() => liberar(url), LIBERAR_MS)
      } else {
        setEnlace(url) // bloqueada: queda el enlace; se libera al desmontar
      }
    },
  })

  return { ...mutacion, enlace }
}
