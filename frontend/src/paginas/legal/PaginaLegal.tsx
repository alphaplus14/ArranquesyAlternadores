import { useEffect, useMemo, useState, type MouseEvent } from 'react'
import { Link } from 'react-router-dom'
import BotonRegresar from '../../componentes/BotonRegresar'
import Logo from '../../componentes/Logo'
import { DOCUMENTOS_LEGALES, type DocumentoLegal } from './documentos'
import EnlacesLegales from './EnlacesLegales'
import Markdown from './Markdown'
import { indiceDe } from './anclas'
import { TEXTOS_LEGALES } from './textos'
import './legal.css'

/**
 * S-159, S-177: página pública (con o sin sesión) con uno de los textos legales de docs/legal/. No tiene tema propio: sigue
 * el de src/tema/tema.ts (sin sesión, la preferencia guardada en el dispositivo; con sesión, la del rol) y usa el Logo
 * de cada tema. «Regresar» vuelve a la pantalla anterior o, si se entró directo, a «/» (el Login o el inicio del rol).
 * Lleva un índice con las secciones del documento: al lado en pantallas anchas y plegable arriba en las angostas.
 */
const ANCHO_INDICE_FIJO = '(min-width: 960px)'

function Indice({ secciones }: { secciones: { ancla: string; titulo: string }[] }) {
  const [activa, setActiva] = useState(secciones[0]?.ancla ?? '')
  // En pantallas anchas el índice va abierto al lado; en las angostas arranca plegado para no tapar el texto.
  const [abierto, setAbierto] = useState(() => typeof window.matchMedia === 'function' && window.matchMedia(ANCHO_INDICE_FIJO).matches)

  // Marca en el índice la sección que se está leyendo.
  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return
    const titulos = secciones.map((s) => document.getElementById(s.ancla)).filter((e): e is HTMLElement => !!e)
    const observador = new IntersectionObserver(
      (entradas) => {
        const visible = entradas.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0]
        if (visible) setActiva(visible.target.id)
      },
      { rootMargin: '-72px 0px -70% 0px' },
    )
    titulos.forEach((t) => observador.observe(t))
    return () => observador.disconnect()
  }, [secciones])

  const ir = (e: MouseEvent<HTMLAnchorElement>, ancla: string) => {
    const destino = document.getElementById(ancla)
    if (!destino) return
    e.preventDefault()
    const sinMovimiento = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
    destino.scrollIntoView?.({ behavior: sinMovimiento ? 'auto' : 'smooth', block: 'start' })
    try { window.history.replaceState(null, '', `#${ancla}`) } catch { /* sin historial: el desplazamiento ya se hizo */ }
    setActiva(ancla)
    if (typeof window.matchMedia === 'function' && !window.matchMedia(ANCHO_INDICE_FIJO).matches) setAbierto(false)
  }

  return (
    <nav className="legal-indice" aria-label="Contenido de este documento">
      <details open={abierto} onToggle={(e) => setAbierto(e.currentTarget.open)}>
        <summary>Contenido</summary>
        <ol>
          {secciones.map((s) => (
            <li key={s.ancla}>
              <a href={`#${s.ancla}`} onClick={(e) => ir(e, s.ancla)} aria-current={activa === s.ancla ? 'location' : undefined}>{s.titulo.replace(/^\d+\.\s*/, '')}</a>
            </li>
          ))}
        </ol>
      </details>
    </nav>
  )
}

export default function PaginaLegal({ documento }: { documento: DocumentoLegal }) {
  const { titulo } = DOCUMENTOS_LEGALES[documento]
  const texto = TEXTOS_LEGALES[documento]
  const secciones = useMemo(() => indiceDe(texto), [texto])

  useEffect(() => {
    const anterior = document.title
    document.title = `${titulo} · Inventario la 8va`
    return () => { document.title = anterior }
  }, [titulo])

  // React Router no restaura el desplazamiento: al llegar desde una pantalla larga o desde el pie, se empieza arriba
  // (o en la sección del enlace, si la dirección trae «#sección»).
  useEffect(() => {
    const ancla = window.location.hash.slice(1)
    const destino = ancla ? document.getElementById(ancla) : null
    if (destino) destino.scrollIntoView?.()
    else window.scrollTo(0, 0)
  }, [documento])

  return (
    <div className="legal">
      <header className="legal-cabeza">
        <div className="legal-cabeza-interior">
          <Link to="/" className="logo-enlace" aria-label="Ir al inicio"><Logo className="logo-empresa" /></Link>
          <BotonRegresar alternativa="/" destino="la pantalla anterior" />
        </div>
      </header>
      <main className="legal-cuerpo">
        <div className="legal-rejilla">
          {secciones.length > 0 && <Indice key={documento} secciones={secciones} />}
          <article className="panel legal-texto">
            <Markdown texto={texto} />
          </article>
        </div>
      </main>
      <footer className="legal-pie"><EnlacesLegales actual={documento} /></footer>
    </div>
  )
}
