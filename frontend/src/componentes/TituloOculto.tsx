import { useEffect } from 'react'

const NOMBRE_APP = 'Arranques y Alternadores'

/**
 * Título de una pantalla que no ocupa espacio: h1 solo para lectores de pantalla y título de la pestaña.
 * El contenido arranca arriba, a la altura del menú lateral.
 */
export function TituloOculto({ children }: { children: string }) {
  useEffect(() => {
    const antes = document.title
    document.title = `${children} · ${NOMBRE_APP}`
    return () => { document.title = antes }
  }, [children])
  return <h1 className="solo-lector">{children}</h1>
}
