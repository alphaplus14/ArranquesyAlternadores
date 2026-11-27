import { useEffect } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import logo from '../../assets/logo-la8va.jpg'
import { DOCUMENTOS_LEGALES, type DocumentoLegal } from './textos'
import EnlacesLegales from './EnlacesLegales'
import Markdown from './Markdown'

/** Página pública (sin iniciar sesión) que muestra uno de los textos legales de docs/legal/. */
export default function PaginaLegal({ documento }: { documento: DocumentoLegal }) {
  const { titulo, texto } = DOCUMENTOS_LEGALES[documento]
  const navegar = useNavigate()

  useEffect(() => {
    const anterior = document.title
    document.title = `${titulo} · Inventario la 8va`
    return () => { document.title = anterior }
  }, [titulo])

  return (
    <div className="legal">
      <header className="legal-cabeza">
        <Link to="/" aria-label="Ir al inicio"><img className="legal-logo" src={logo} alt="Arranques y Alternadores la 8va" /></Link>
        <button type="button" onClick={() => (window.history.length > 1 ? navegar(-1) : navegar('/'))}>Volver</button>
      </header>
      <main className="legal-cuerpo">
        <article className="panel legal-texto">
          <Markdown texto={texto} />
        </article>
      </main>
      <footer className="legal-pie"><EnlacesLegales actual={documento} /></footer>
    </div>
  )
}
