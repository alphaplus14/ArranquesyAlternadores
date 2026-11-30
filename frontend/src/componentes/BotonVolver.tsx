import { Link } from 'react-router-dom'

/**
 * Botón de volver de las pantallas de detalle: flecha a la izquierda del título y, si hay espacio,
 * el nombre corto de la lista. `to` ya trae los filtros y la página de la lista de origen.
 */
export default function BotonVolver({ to, destino, corto = destino }: { to: string; destino: string; corto?: string }) {
  return (
    <Link to={to} className="boton-volver" aria-label={`Volver a ${destino}`} title={`Volver a ${destino}`}>
      <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M19 12H5M11 6l-6 6 6 6" /></svg>
      <span className="boton-volver-texto" aria-hidden>{corto}</span>
    </Link>
  )
}
