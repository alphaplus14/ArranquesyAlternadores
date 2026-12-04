import { Link } from 'react-router-dom'
import { DOCUMENTOS_LEGALES, ORDEN_LEGAL, type DocumentoLegal } from './documentos'

/**
 * S-159: enlaces discretos a los textos legales: pie del Login, final del menú lateral y pie de las páginas legales.
 * No importa el contenido (está en textos.ts), así el Login y el menú no lo descargan.
 */
export default function EnlacesLegales({ actual }: { actual?: DocumentoLegal }) {
  return (
    <nav className="pie-legal" aria-label="Información legal">
      {ORDEN_LEGAL.map((clave) => {
        const { titulo, ruta } = DOCUMENTOS_LEGALES[clave]
        return <Link key={clave} to={ruta} aria-current={actual === clave ? 'page' : undefined}>{titulo}</Link>
      })}
    </nav>
  )
}
