import { Link } from 'react-router-dom'
import { DOCUMENTOS_LEGALES, type DocumentoLegal } from './textos'

/** Enlaces discretos a los textos legales (pie del login, menú lateral y páginas legales). */
export default function EnlacesLegales({ actual }: { actual?: DocumentoLegal }) {
  return (
    <nav className="pie-legal" aria-label="Información legal">
      {(Object.keys(DOCUMENTOS_LEGALES) as DocumentoLegal[]).map((clave) => {
        const { titulo, ruta } = DOCUMENTOS_LEGALES[clave]
        return (
          <Link key={clave} to={ruta} aria-current={actual === clave ? 'page' : undefined}>{titulo}</Link>
        )
      })}
    </nav>
  )
}
