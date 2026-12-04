import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react'
import { createPortal } from 'react-dom'
import { useCategorias } from '../hooks/useCatalogos'
import { normalizarTexto } from './filtroProveedores'

/** Filas visibles a la vez en la lista; con más categorías, scroll interno. */
const FILAS_VISIBLES = 8
/** Alto mínimo de una opción (`.selector-opcion`: 40 px; 44 px en táctil) más el relleno de la lista. */
const altoFila = () => (window.matchMedia?.('(pointer: coarse)').matches || window.innerWidth <= 639 ? 44 : 40)
const RELLENO_LISTA = 10

interface Opcion { valor: string; nombre: string }
type Via = 'enter' | 'clic' | 'tab'

/**
 * Filtro «Categoría» de Inventario (RF-12; S-72, S-90): combobox con búsqueda y la misma apariencia y comportamiento que
 * `SelectorProveedor` (mismas clases `.selector*`, lista en un portal con posición fija que abre hacia arriba si abajo no cabe),
 * con una lista de ocho filas visibles y scroll interno. Se escribe para buscar por nombre (sin tildes ni mayúsculas, en
 * cualquier parte del nombre); la primera opción es «Todas las categorías». El valor es el id como string ('' = todas).
 * Una categoría de la URL que ya no existe se muestra como «Categoría #id» y se puede quitar. El de los formularios
 * (`SelectorCategoria`) es otro y no cambia. La altura del campo la fija el CSS de la barra (`--alto-control`).
 */
export default function FiltroCategoria({ value, onChange, className, 'aria-label': ariaLabel = 'Categoría', todas = 'Todas las categorías' }: {
  value: string
  onChange: (id: string) => void
  className?: string
  'aria-label'?: string
  /** Texto de la opción que equivale a «sin filtro». */
  todas?: string
}) {
  const categorias = useCategorias()
  const base = useId()
  const listaId = `${base}-lista`
  const input = useRef<HTMLInputElement>(null)
  const [texto, setTexto] = useState<string | null>(null)
  const [abierta, setAbierta] = useState(false)
  const [activa, setActiva] = useState(-1)
  const [posicion, setPosicion] = useState<CSSProperties>({})
  const escribiendo = useRef(false)

  const lista = useMemo(() => categorias.data ?? [], [categorias.data])
  const elegida = lista.find((c) => String(c.id) === value)
  // Elegida pero que ya no existe (o está desactivada): «Categoría #id» (mientras llegan las categorías, vacío: sin parpadeo).
  const nombreElegido = value === '' ? '' : (elegida?.nombre ?? (categorias.isSuccess ? `Categoría #${value}` : ''))

  const consulta = normalizarTexto(texto ?? '')
  const encontradas: Opcion[] = useMemo(() => {
    const coinciden = consulta === '' ? lista : lista.filter((c) => normalizarTexto(c.nombre).includes(consulta))
    return coinciden.map((c) => ({ valor: String(c.id), nombre: c.nombre }))
  }, [lista, consulta])
  const opciones: Opcion[] = useMemo(
    () => (consulta === '' ? [{ valor: '', nombre: todas }, ...encontradas] : encontradas),
    [encontradas, consulta, todas],
  )
  const conLimpiar = value !== '' && texto === null

  const cerrar = () => { setAbierta(false); setActiva(-1) }
  const abrir = () => {
    setActiva(Math.max(0, opciones.findIndex((o) => o.valor === value)))
    setAbierta(true)
  }

  const elegir = (o: Opcion, via: Via) => {
    escribiendo.current = false
    setTexto(null)
    cerrar()
    if (o.valor !== value) onChange(o.valor)
    if (via !== 'tab') input.current?.focus()
  }

  const alEscribir = (v: string) => {
    escribiendo.current = true
    setTexto(v)
    setAbierta(true)
    setActiva(0)
  }

  const alPulsar = (e: KeyboardEvent<HTMLInputElement>) => {
    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault()
        if (!abierta) abrir()
        else setActiva((i) => Math.min(i + 1, opciones.length - 1))
        break
      case 'ArrowUp':
        e.preventDefault()
        if (abierta) setActiva((i) => Math.max(i - 1, 0))
        break
      case 'Home':
      case 'End':
        if (abierta) {
          e.preventDefault()
          setActiva(e.key === 'Home' ? 0 : opciones.length - 1)
        }
        break
      case 'Enter':
        if (abierta) {
          e.preventDefault()
          if (opciones[activa]) elegir(opciones[activa], 'enter')
        }
        break
      case 'Escape':
        if (abierta || texto !== null) {
          // Cierra solo la lista (y quita lo escrito): que no llegue a otro manejador de Esc de la página.
          e.preventDefault()
          e.stopPropagation()
          escribiendo.current = false
          setTexto(null)
          cerrar()
        }
        break
      case 'Tab':
        // Si se buscó, Tab toma la opción marcada; si solo se abrió, se sale sin cambiar nada.
        if (abierta && escribiendo.current && opciones[activa]) elegir(opciones[activa], 'tab')
        else { escribiendo.current = false; setTexto(null); cerrar() }
        break
    }
  }

  const alSalir = () => {
    cerrar()
    if (escribiendo.current) {
      escribiendo.current = false
      setTexto(null)
    }
  }

  const limpiar = () => {
    escribiendo.current = false
    setTexto(null)
    onChange('')
    input.current?.focus()
  }

  const ubicar = useCallback(() => {
    const el = input.current
    if (!el) return
    const r = el.getBoundingClientRect()
    const vista = window.visualViewport
    const arribaVisible = vista?.offsetTop ?? 0
    const abajoVisible = vista ? vista.offsetTop + vista.height : window.innerHeight
    const espacioAbajo = abajoVisible - r.bottom - 8
    const espacioArriba = r.top - arribaVisible - 8
    const tope = FILAS_VISIBLES * altoFila() + RELLENO_LISTA
    const ancho = Math.min(Math.max(r.width, 240), window.innerWidth - 16)
    const left = Math.max(8, Math.min(r.left, window.innerWidth - ancho - 8))
    const haciaAbajo = espacioAbajo >= Math.min(tope, 180) || espacioAbajo >= espacioArriba
    setPosicion(haciaAbajo
      ? { left, width: ancho, top: r.bottom + 4, maxHeight: Math.min(tope, espacioAbajo) }
      : { left, width: ancho, bottom: window.innerHeight - r.top + 4, maxHeight: Math.min(tope, espacioArriba) })
  }, [])

  useLayoutEffect(() => {
    if (!abierta) return
    ubicar()
    const vista = window.visualViewport
    window.addEventListener('resize', ubicar)
    window.addEventListener('scroll', ubicar, true)
    vista?.addEventListener('resize', ubicar)
    vista?.addEventListener('scroll', ubicar)
    return () => {
      window.removeEventListener('resize', ubicar)
      window.removeEventListener('scroll', ubicar, true)
      vista?.removeEventListener('resize', ubicar)
      vista?.removeEventListener('scroll', ubicar)
    }
  }, [abierta, ubicar])

  // La opción activa siempre a la vista dentro del scroll de la lista.
  useEffect(() => {
    if (abierta && activa >= 0) document.getElementById(`${listaId}-${activa}`)?.scrollIntoView?.({ block: 'nearest' })
  }, [abierta, activa, listaId])

  const anuncio = consulta === ''
    ? `${lista.length} ${lista.length === 1 ? 'categoría' : 'categorías'}`
    : `${encontradas.length} ${encontradas.length === 1 ? 'resultado' : 'resultados'}`

  return (
    <>
      <div className={`selector filtro filtro-categoria${conLimpiar ? ' con-limpiar' : ''}${className ? ` ${className}` : ''}`}>
        <input
          ref={input}
          type="text"
          role="combobox"
          aria-expanded={abierta}
          aria-controls={listaId}
          aria-autocomplete="list"
          aria-activedescendant={abierta && activa >= 0 && opciones[activa] ? `${listaId}-${activa}` : undefined}
          aria-label={ariaLabel}
          autoComplete="off"
          title={nombreElegido || undefined}
          placeholder={todas}
          value={texto ?? nombreElegido}
          onChange={(e) => alEscribir(e.target.value)}
          onKeyDown={alPulsar}
          onClick={() => { if (!abierta) abrir() }}
          // Al entrar se selecciona lo que hay: lo que se escriba reemplaza al nombre elegido.
          onFocus={(e) => { const el = e.currentTarget; setTimeout(() => el.select(), 0) }}
          onBlur={alSalir}
        />
        {conLimpiar && (
          <button type="button" className="selector-limpiar" aria-label="Quitar la categoría elegida" onClick={limpiar}>
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden><path d="M6 6l12 12M18 6L6 18" /></svg>
          </button>
        )}
        <svg className="selector-flecha" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M6 9l6 6 6-6" /></svg>
        <span className="solo-lector" role="status" aria-live="polite">{abierta ? anuncio : ''}</span>
      </div>

      {abierta && createPortal(
        // mousedown no quita el foco del input: el clic elige sin disparar el blur.
        <div className="selector-lista selector-lista-categorias" style={{ position: 'fixed', ...posicion }} onMouseDown={(e) => e.preventDefault()}>
          {encontradas.length === 0 && <div className="selector-nota">Ninguna categoría coincide</div>}
          <ul role="listbox" id={listaId} aria-label="Categorías">
            {opciones.map((o, i) => (
              <li
                key={o.valor || 'todas'}
                id={`${listaId}-${i}`}
                role="option"
                aria-selected={o.valor === value}
                title={o.nombre}
                className={`selector-opcion${i === activa ? ' activa' : ''}${o.valor === value ? ' elegida' : ''}`}
                onMouseMove={() => { if (i !== activa) setActiva(i) }}
                onClick={() => elegir(o, 'clic')}
              >
                <span>{o.nombre}</span>
              </li>
            ))}
          </ul>
        </div>,
        document.body,
      )}
    </>
  )
}
