import { useCallback, useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { IDS_AJUSTES, ajusteDe } from './secciones'

/** Px desde arriba de la ventana (bajo la barra superior) a partir de los cuales un ajuste es «el que se está viendo». */
const LINEA = 140
/** Tras un salto con el índice, el desplazamiento suave no cambia el resaltado (no parpadea al pasar por otras tarjetas). */
const BLOQUEO_SALTO = 900
/** Mientras siga moviéndose la página después de un salto, el bloqueo dura un poco más. */
const BLOQUEO_EXTRA = 150
const DURACION_RESALTE = 1600

const movimientoReducido = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false

/** Marca la tarjeta a la que se llegó; la hoja la hace destellar una vez (sin animación si se pidió menos movimiento). */
function resaltar(el: HTMLElement) {
  el.removeAttribute('data-resaltado')
  void el.offsetWidth // reinicia la animación si se repite el salto
  el.setAttribute('data-resaltado', '')
  window.setTimeout(() => el.removeAttribute('data-resaltado'), DURACION_RESALTE)
}

/**
 * S-119: índice de Configuración. Sabe qué ajuste se está viendo (según el desplazamiento) y lleva a un ajuste o a un
 * grupo: lo desplaza bajo la barra, le pasa el foco (para seguir con el teclado desde ahí) y deja el ancla en la dirección.
 * Si se entra con un ancla (p. ej. desde «Cambiar valor por defecto» del panel), lleva a ella al abrir.
 */
export function useIndiceConfiguracion() {
  const location = useLocation()
  const navigate = useNavigate()
  const [activo, setActivo] = useState(IDS_AJUSTES[0])
  const bloqueadoHasta = useRef(0)
  const hashInicial = useRef(location.hash)

  const llevarA = useCallback((id: string, suave: boolean) => {
    const el = document.getElementById(id)
    if (!el) return false
    bloqueadoHasta.current = Date.now() + BLOQUEO_SALTO
    setActivo(ajusteDe(id))
    el.scrollIntoView?.({ behavior: suave && !movimientoReducido() ? 'smooth' : 'auto', block: 'start' })
    el.focus({ preventScroll: true })
    resaltar(el)
    return true
  }, [])

  const ir = useCallback((id: string) => {
    if (llevarA(id, true)) navigate({ search: location.search, hash: `#${id}` }, { replace: true, preventScrollReset: true })
  }, [llevarA, navigate, location.search])

  // Ancla al entrar: cuando la pantalla ya está pintada.
  useEffect(() => {
    const id = decodeURIComponent(hashInicial.current.replace(/^#/, ''))
    if (!id) return
    const cuadro = requestAnimationFrame(() => { llevarA(id, false) })
    return () => cancelAnimationFrame(cuadro)
  }, [llevarA])

  // Ajuste visible: el último cuya parte de arriba ya pasó la línea; al final de la página, el último.
  useEffect(() => {
    let cuadro = 0
    const medir = () => {
      cuadro = 0
      const medidas: { id: string; arriba: number }[] = []
      for (const id of IDS_AJUSTES) {
        const r = document.getElementById(id)?.getBoundingClientRect()
        if (r && r.height > 0) medidas.push({ id, arriba: r.top })
      }
      if (medidas.length === 0) return // sin maquetar todavía
      let visible = medidas[0].id
      for (const m of medidas) if (m.arriba <= LINEA) visible = m.id
      const raiz = document.documentElement
      if (window.scrollY > 0 && window.innerHeight + window.scrollY >= raiz.scrollHeight - 2) visible = medidas[medidas.length - 1].id
      setActivo(visible)
    }
    const alMover = () => {
      const ahora = Date.now()
      if (ahora < bloqueadoHasta.current) {
        bloqueadoHasta.current = Math.max(bloqueadoHasta.current, ahora + BLOQUEO_EXTRA)
        return
      }
      if (!cuadro) cuadro = requestAnimationFrame(medir)
    }
    document.addEventListener('scroll', alMover, { passive: true, capture: true })
    window.addEventListener('resize', alMover)
    alMover()
    return () => {
      document.removeEventListener('scroll', alMover, { capture: true })
      window.removeEventListener('resize', alMover)
      if (cuadro) cancelAnimationFrame(cuadro)
    }
  }, [])

  return { activo, ir }
}
