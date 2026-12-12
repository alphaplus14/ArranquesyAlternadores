import { useEffect, useMemo, useState, type MouseEvent } from 'react'
import { Link, useLocation } from 'react-router-dom'
import BotonRegresar from '../../componentes/BotonRegresar'
import Logo from '../../componentes/Logo'
import { ORDEN_LEGAL } from './documentos'
import Markdown from './Markdown'
import { indiceDe } from './anclas'
import { TEXTOS_LEGALES } from './textos'
import './legal.css'

/**
 * S-159, S-177, S-187: página pública (con o sin sesión) con las tres políticas en un solo texto.
 * Sigue el tema de src/tema/tema.ts y usa el Logo de cada tema. «Regresar» vuelve a la pantalla anterior
 * o, si se entró directo, a «/». El índice lista los títulos «## » de los tres textos.
 */
const ANCHO_INDICE_FIJO = '(min-width: 960px)'

function Indice({ secciones }: { secciones: { ancla: string; titulo: string }[] }) {
  const [activa, setActiva] = useState(secciones[0]?.ancla ?? '')
  const [abierto, setAbierto] = useState(() => typeof window.matchMedia === 'function' && window.matchMedia(ANCHO_INDICE_FIJO).matches)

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
    <nav className="legal-indice" aria-label="Contenido">
      <details open={abierto} onToggle={(e) => setAbierto(e.currentTarget.open)}>
        <summary>Contenido</summary>
        <ol>
          {secciones.map((s) => (
            <li key={s.ancla}>
              <a href={`#${s.ancla}`} onClick={(e) => ir(e, s.ancla)} aria-current={activa === s.ancla ? 'location' : undefined}>{s.titulo}</a>
            </li>
          ))}
        </ol>
      </details>
    </nav>
  )
}

export default function PaginaLegal() {
  const { hash } = useLocation()
  const texto = useMemo(() => ORDEN_LEGAL.map((clave) => TEXTOS_LEGALES[clave]).join('\n\n'), [])
  const secciones = useMemo(() => indiceDe(texto), [texto])

  useEffect(() => {
    const anterior = document.title
    document.title = 'Información legal · Inventario la 8va'
    return () => { document.title = anterior }
  }, [])

  useEffect(() => {
    const ancla = hash.slice(1)
    const destino = ancla ? document.getElementById(ancla) : null
    if (destino) destino.scrollIntoView?.()
    else window.scrollTo(0, 0)
  }, [hash])

  return (
    <div className="legal">
      <header className="legal-cabeza">
        <div className="legal-cabeza-interior">
          <BotonRegresar alternativa="/" destino="la pantalla anterior" />
          <Link to="/" className="logo-enlace" aria-label="Ir al inicio"><Logo className="logo-empresa" /></Link>
        </div>
      </header>
      <main className="legal-cuerpo">
        <div className="legal-rejilla">
          {secciones.length > 0 && <Indice secciones={secciones} />}
          <article className="panel legal-texto">
            <h1>Información legal</h1>
            <p>Política de datos, términos de uso y cookies.</p>
            <Markdown texto={texto} />
          </article>
        </div>
      </main>
    </div>
  )
}
