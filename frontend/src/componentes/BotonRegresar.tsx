import { useLocation, useNavigate } from 'react-router-dom'
import './botonRegresar.css'

/**
 * S-124: «Regresar» de una pantalla de detalle o de creación. Con historial dentro de la aplicación vuelve un paso
 * atrás (la lista reaparece con la URL que tenía: búsqueda, filtros y página); si se entró directo (enlace,
 * recarga), va a `alternativa`, la lista de origen con los filtros que guardó.
 * S-173, S-187: se ve solo como una flecha hacia la izquierda, en un círculo; el nombre queda en `aria-label` y `title`.
 */
export default function BotonRegresar({ alternativa, destino, soloConHistorial = false }: {
  alternativa: string
  destino: string
  /** Listas y pantallas de primer nivel: solo aparece si se llegó desde otra pantalla de la app (S-146). */
  soloConHistorial?: boolean
}) {
  const navigate = useNavigate()
  const { key } = useLocation()
  const hayHistorial = key !== 'default'
  if (soloConHistorial && !hayHistorial) return null
  return (
    <button
      type="button"
      className="boton-volver boton-volver-flecha"
      aria-label={`Regresar a ${destino}`}
      title={`Regresar a ${destino}`}
      onClick={() => (hayHistorial ? navigate(-1) : navigate(alternativa))}
    >
      <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M19 12H5M11 6l-6 6 6 6" /></svg>
    </button>
  )
}
