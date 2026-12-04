import { useEffect } from 'react'
import { Link } from 'react-router-dom'
import BotonRegresar from '../../componentes/BotonRegresar'
import Logo from '../../componentes/Logo'
import { DOCUMENTOS_LEGALES, type DocumentoLegal } from './documentos'
import EnlacesLegales from './EnlacesLegales'
import Markdown from './Markdown'
import { TEXTOS_LEGALES } from './textos'

/**
 * S-159: página pública (con o sin sesión) con uno de los textos legales de docs/legal/. No tiene tema propio: sigue
 * el de src/tema/tema.ts (sin sesión, la preferencia guardada en el dispositivo; con sesión, la del rol) y usa el Logo
 * de cada tema. «Regresar» vuelve a la pantalla anterior o, si se entró directo, a «/» (el Login o el inicio del rol).
 */
export default function PaginaLegal({ documento }: { documento: DocumentoLegal }) {
  const { titulo } = DOCUMENTOS_LEGALES[documento]

  useEffect(() => {
    const anterior = document.title
    document.title = `${titulo} · Inventario la 8va`
    return () => { document.title = anterior }
  }, [titulo])

  // React Router no restaura el desplazamiento: al llegar desde una pantalla larga o desde el pie, se empieza arriba.
  useEffect(() => { window.scrollTo(0, 0) }, [documento])

  return (
    <div className="legal">
      <header className="legal-cabeza">
        <div className="legal-cabeza-interior">
          <Link to="/" className="logo-enlace" aria-label="Ir al inicio"><Logo className="logo-empresa" /></Link>
          <BotonRegresar alternativa="/" destino="la pantalla anterior" />
        </div>
      </header>
      <main className="legal-cuerpo">
        <article className="panel legal-texto">
          <Markdown texto={TEXTOS_LEGALES[documento]} />
        </article>
      </main>
      <footer className="legal-pie"><EnlacesLegales actual={documento} /></footer>
    </div>
  )
}
