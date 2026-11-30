import { createContext, useCallback, useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { duracionAviso, useAutoCierre, type TonoAlerta } from '../hooks/useAutoCierre'

/**
 * Centro de alertas: un botón fijo en la esquina inferior derecha que despliega, en un panel
 * flotante, todas las alertas vivas de la aplicación.
 *
 * Cada alerta se escribe con `<Alerta>` en el mismo sitio donde antes iba el `<div className="aviso …">`.
 * Su JSX (texto, enlaces, botones y manejadores) y su estado siguen en la pantalla que la dueña;
 * `Alerta` solo lo dibuja, por un portal, dentro del panel. Si deja de renderizarse, desaparece del
 * panel. Sin proveedor (pruebas aisladas) se dibuja en el lugar, como antes.
 */

export type { TonoAlerta }

const GRAVEDAD: Record<TonoAlerta, number> = { error: 0, atencion: 1, info: 2, ok: 3 }
const ROTULO: Record<TonoAlerta, string> = { error: 'Error', atencion: 'Atención', info: 'Información', ok: 'Listo' }
const CLAVE_ABIERTO = 'centro-alertas-abierto'
/** Tope absoluto de una alerta temporal que nadie llegó a ver (panel retraído): no se acumulan para siempre. */
const TOPE_SIN_VER = 45000
/** Cuánto dura la vista previa de una alerta temporal nueva cuando el panel está retraído. */
const DURACION_VISTA = 5000

interface Registro {
  id: string
  tono: TonoAlerta
  seq: number
  texto: string
  temporal: boolean
  li: HTMLLIElement
}

interface Centro {
  abierto: boolean
  registrar: (r: { id: string; tono: TonoAlerta; temporal: boolean; li: HTMLLIElement }) => void
  quitar: (id: string) => void
  texto: (id: string, texto: string) => void
}

const Contexto = createContext<Centro | null>(null)

function leerAbierto(): boolean {
  try { return sessionStorage.getItem(CLAVE_ABIERTO) === '1' } catch { return false }
}
function guardarAbierto(v: boolean) {
  try { sessionStorage.setItem(CLAVE_ABIERTO, v ? '1' : '0') } catch { /* sin sessionStorage funciona igual */ }
}

const clave = (r: Registro) => `${r.tono}|${r.texto}`

/** Alertas visibles: las repetidas (mismo tono y texto) cuentan una sola vez. */
function ordenar(registros: Registro[]) {
  const orden = [...registros].sort((a, b) => GRAVEDAD[a.tono] - GRAVEDAD[b.tono] || b.seq - a.seq)
  const vistas = new Set<string>()
  const visibles: Registro[] = []
  const repetidas = new Set<string>()
  for (const r of orden) {
    const k = clave(r)
    if (r.texto && vistas.has(k)) repetidas.add(r.id)
    else { vistas.add(k); visibles.push(r) }
  }
  return { orden, visibles, repetidas }
}

export function CentroAlertasProvider({ children }: { children: ReactNode }) {
  const registros = useRef(new Map<string, Registro>())
  const secuencia = useRef(0)
  const [version, setVersion] = useState(0)
  const [abierto, setAbierto] = useState(leerAbierto)
  const [vista, setVista] = useState<{ id: string; tono: TonoAlerta; texto: string } | null>(null)
  const [anuncio, setAnuncio] = useState({ n: 0, error: '', aviso: '' })
  const [pulso, setPulso] = useState(0)
  const lista = useRef<HTMLUListElement>(null)
  const boton = useRef<HTMLButtonElement>(null)
  const anunciadas = useRef(new Set<string>())
  const idPanel = useId()
  const refrescar = useCallback(() => setVersion((v) => v + 1), [])

  const registrar = useCallback<Centro['registrar']>((r) => {
    const previo = registros.current.get(r.id)
    if (previo && previo.tono === r.tono && previo.li === r.li) return
    registros.current.set(r.id, { ...r, seq: previo?.seq ?? ++secuencia.current, texto: previo?.texto ?? '' , temporal: r.temporal })
    refrescar()
  }, [refrescar])

  const quitar = useCallback((id: string) => {
    if (registros.current.delete(id)) {
      anunciadas.current.delete(id)
      refrescar()
    }
  }, [refrescar])

  const texto = useCallback((id: string, t: string) => {
    const r = registros.current.get(id)
    if (!r || r.texto === t) return
    r.texto = t
    refrescar()
  }, [refrescar])

  const { orden, visibles, repetidas } = useMemo(() => ordenar([...registros.current.values()]),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [version])
  const total = visibles.length
  const peor: TonoAlerta | null = visibles[0]?.tono ?? null

  // El DOM de la lista lo ordena este efecto (las alertas son portales hacia cada <li>): el orden
  // visual y el del teclado coinciden. Solo se mueve lo que cambió de sitio, para no perder el foco.
  useLayoutEffect(() => {
    const ul = lista.current
    if (!ul) return
    const vivos = new Set(orden.map((r) => r.li))
    orden.forEach((r, i) => {
      r.li.hidden = repetidas.has(r.id)
      if (ul.children[i] !== r.li) ul.insertBefore(r.li, ul.children[i] ?? null)
    })
    for (const hijo of [...ul.children]) if (!vivos.has(hijo as HTMLLIElement)) hijo.remove()
  }, [orden, repetidas])

  // Alertas nuevas: anuncio en región viva (una sola vez por alerta), contador que late, error que
  // abre el panel y vista previa de las temporales con el panel retraído.
  useEffect(() => {
    const nuevas = visibles.filter((r) => r.texto && !anunciadas.current.has(r.id))
    if (nuevas.length === 0) return
    nuevas.forEach((r) => anunciadas.current.add(r.id))
    const t = window.setTimeout(() => {
      const errores = nuevas.filter((r) => r.tono === 'error').map((r) => r.texto)
      const otras = nuevas.filter((r) => r.tono !== 'error').map((r) => r.texto)
      setAnuncio((a) => ({ n: a.n + 1, error: errores.join('. '), aviso: otras.join('. ') }))
      setPulso((p) => p + 1)
      const error = nuevas.find((r) => r.tono === 'error')
      if (error) setAbierto(true)
      else {
        const ultima = nuevas.find((r) => r.temporal)
        if (ultima && !abierto) setVista({ id: ultima.id, tono: ultima.tono, texto: ultima.texto.replace(/^(Error|Atención|Información|Listo)\. /, '') })
      }
    }, 120)
    return () => window.clearTimeout(t)
  // `abierto` se lee solo para decidir la vista previa; no debe repetir el anuncio.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visibles])

  useEffect(() => {
    if (!vista) return
    const t = window.setTimeout(() => setVista(null), DURACION_VISTA)
    return () => window.clearTimeout(t)
  }, [vista])

  const alternar = useCallback(() => {
    setAbierto((a) => {
      guardarAbierto(!a)
      return !a
    })
    setVista(null)
  }, [])

  const cerrar = useCallback((devolverFoco: boolean) => {
    setAbierto(false)
    guardarAbierto(false)
    if (devolverFoco) boton.current?.focus()
  }, [])

  // Escape cierra el panel. Dentro del centro lo atiende su propio manejador (el diálogo lo ignora por
  // `data-escape-local`); fuera de él, solo si no hay un diálogo abierto, que se queda con la tecla.
  useEffect(() => {
    if (!abierto) return
    const alPulsar = (e: globalThis.KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return
      if (document.querySelector('[data-dialogo]')) return
      cerrar(false)
    }
    document.addEventListener('keydown', alPulsar)
    return () => document.removeEventListener('keydown', alPulsar)
  }, [abierto, cerrar])

  const centro = useMemo<Centro>(() => ({ abierto, registrar, quitar, texto }), [abierto, registrar, quitar, texto])
  const nombre = `Alertas, ${total} ${total === 1 ? 'activa' : 'activas'}`

  return (
    <Contexto.Provider value={centro}>
      {children}
      {createPortal(<div
        className={`centro-alertas${total === 0 ? ' vacio' : ''}${abierto ? ' abierto' : ''}`}
        data-escape-local=""
        onKeyDown={(e) => {
          if (e.key === 'Escape' && abierto) {
            e.preventDefault()
            e.stopPropagation()
            cerrar(true)
          }
        }}
      >
        <section id={idPanel} className="centro-panel" role="region" aria-label="Alertas activas">
          <header className="centro-panel-cabeza">
            <h2>Alertas <span>({total})</span></h2>
            <button type="button" className="aviso-cerrar" aria-label="Cerrar alertas" onClick={() => cerrar(true)}>
              <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" aria-hidden><path d="M6 6l12 12M18 6L6 18" /></svg>
            </button>
          </header>
          <ul ref={lista} className="centro-lista" />
        </section>
        {vista && !abierto && (
          <button type="button" className={`centro-vista ${vista.tono}`} onClick={alternar} tabIndex={-1} aria-hidden>
            <IconoTono tono={vista.tono} />
            <span>{vista.texto}</span>
          </button>
        )}
        <button
          ref={boton}
          type="button"
          className={`centro-boton ${peor ?? ''}`}
          aria-expanded={abierto}
          aria-controls={idPanel}
          aria-label={nombre}
          title={nombre}
          onClick={alternar}
          data-pulso={pulso}
        >
          <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M6 9a6 6 0 0 1 12 0c0 6 2.5 7.5 2.5 7.5h-17S6 15 6 9" />
            <path d="M10 20a2 2 0 0 0 4 0" />
          </svg>
          <span key={pulso} className={`centro-contador${pulso > 0 && !abierto ? ' late' : ''}`} aria-hidden>{total}</span>
        </button>
        <div className="solo-lectores" role="alert" key={`e${anuncio.n}`}>{anuncio.error}</div>
        <div className="solo-lectores" role="status" key={`s${anuncio.n}`}>{anuncio.aviso}</div>
      </div>, document.body)}
    </Contexto.Provider>
  )
}

function IconoTono({ tono }: { tono: TonoAlerta }) {
  return <span className="aviso-icono" aria-hidden>{tono === 'ok' ? '✓' : tono === 'info' ? 'i' : '!'}</span>
}

interface Props {
  tono: TonoAlerta
  children: ReactNode
  /** Clases del contenido (diseño propio de cada alerta, por ejemplo `caja-abrir`). */
  className?: string
  /** Alerta temporal: se cierra sola pasados estos ms, con el panel a la vista. `true` toma el tiempo del tono y del texto. */
  espera?: number | true
  /** Con `alCerrar` la alerta lleva su botón de cierre y es temporal. */
  alCerrar?: () => void
  /** Reinicia la cuenta de una temporal cuando cambia (un aviso nuevo, aunque sea el mismo componente). */
  claveCuenta?: unknown
}

/**
 * Sustituye al `<div className="aviso …">`. Los lectores de pantalla oyen la alerta nueva por la
 * región viva del centro, no por el rol de este elemento (no se anuncia dos veces).
 */
export function Alerta({ tono, children, className = '', espera, alCerrar, claveCuenta }: Props) {
  const centro = useContext(Contexto)
  const [li] = useState(() => (centro ? document.createElement('li') : null))
  const id = useId()
  const cuerpo = useRef<HTMLDivElement>(null)
  const temporal = alCerrar !== undefined
  const registrar = centro?.registrar
  const quitar = centro?.quitar
  const informar = centro?.texto

  useLayoutEffect(() => {
    if (registrar && li) registrar({ id, tono, temporal, li })
  }, [registrar, li, id, tono, temporal])
  useLayoutEffect(() => () => quitar?.(id), [quitar, id])
  useEffect(() => {
    informar?.(id, (cuerpo.current?.textContent ?? '').replace(/\s+/g, ' ').trim())
  })

  const texto = typeof children === 'string' ? children : ''
  const ms = temporal ? (espera === undefined || espera === true ? duracionAviso(tono, texto) : espera) : null
  const visto = centro?.abierto ?? true
  const cerrar = useRef(alCerrar)
  useEffect(() => { cerrar.current = alCerrar })
  const { pausado, pausar, reanudar } = useAutoCierre(temporal && visto ? ms : null, () => cerrar.current?.(), claveCuenta ?? texto)
  // Una temporal que nadie vio (panel retraído) no se acumula: cae sola tras un tope largo.
  useEffect(() => {
    if (!temporal) return
    const t = window.setTimeout(() => cerrar.current?.(), Math.max(TOPE_SIN_VER, (ms ?? 0) * 3))
    return () => window.clearTimeout(t)
  }, [temporal, ms, claveCuenta, texto])

  const interior = (
    <div
      className={`alerta ${tono}${temporal ? ' temporal' : ''}`}
      data-tono={tono}
      onMouseEnter={temporal ? pausar : undefined}
      onMouseLeave={temporal ? reanudar : undefined}
      onFocus={temporal ? pausar : undefined}
      onBlur={temporal ? reanudar : undefined}
    >
      <IconoTono tono={tono} />
      <div ref={cuerpo} className={`alerta-cuerpo ${className}`.trim()}>
        <strong className="solo-lectores">{ROTULO[tono]}. </strong>
        {children}
      </div>
      {temporal && (
        <button type="button" className="aviso-cerrar" aria-label="Cerrar aviso" onClick={alCerrar}>
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" aria-hidden><path d="M6 6l12 12M18 6L6 18" /></svg>
        </button>
      )}
      {temporal && ms !== null && visto && (
        <span key={String(claveCuenta ?? texto)} className="aviso-progreso" aria-hidden style={{ animationDuration: `${ms}ms`, animationPlayState: pausado ? 'paused' : 'running' }} />
      )}
    </div>
  )

  if (!centro || !li) {
    // Sin centro de alertas (prueba aislada): en el lugar, con su rol.
    return <div className={`aviso ${tono} ${className}`.trim()} role={tono === 'error' ? 'alert' : 'status'}>{children}{temporal && <button type="button" className="aviso-cerrar" aria-label="Cerrar aviso" onClick={alCerrar}>×</button>}</div>
  }
  return createPortal(interior, li)
}
