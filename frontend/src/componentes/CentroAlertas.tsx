import { createContext, useCallback, useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactNode, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { MAX_ESPERA, acotarEspera, duracionAviso, useAutoCierre, type TonoAlerta } from '../hooks/useAutoCierre'
import { ATRIBUTO_CENTRO, atraparTabCentro, hayDialogoAbierto } from './foco'
import { ContextoActividad, type CentroActividad } from './actividad/centroActividad'

/**
 * Centro de alertas: una campana en la barra superior (`BotonCentroAlertas`, siempre visible) que
 * despliega, en un panel bajo ella, todas las alertas vivas de la aplicación. Fuera del Layout
 * (Login, páginas legales) no hay barra y el proveedor pinta un botón flotante abajo a la derecha.
 *
 * Cada alerta se escribe con `<Alerta>` en el mismo sitio donde antes iba el `<div className="aviso …">`.
 * Su JSX (texto, enlaces, botones y manejadores) y su estado siguen en la pantalla que la dueña;
 * `Alerta` solo lo dibuja, por un portal, dentro del panel. Si deja de renderizarse, desaparece del
 * panel. Sin proveedor (pruebas aisladas) se dibuja en el lugar, como antes.
 *
 * S-180 (admin) y S-185 (contable): el Layout monta `ActividadCampana`, que se anuncia con `useCentroActividad`. Entonces
 * el panel tiene dos pestañas («Alertas» y «Actividad»; «Novedades» para el contable, que solo recibe los recaudos de
 * cartera SAS), el número de la campana suma las novedades sin ver y la actividad se dibuja por un portal en su pestaña.
 * Sin ella (mostrador y logística), la campana es la de siempre.
 * Una alerta `fija` (estado que sigue vigente, p. ej. días sin cerrar) no se desvanece, no se da por vista y no abre
 * el panel sola: cuenta mientras esté montada.
 */

export type { TonoAlerta }

const GRAVEDAD: Record<TonoAlerta, number> = { error: 0, atencion: 1, info: 2, ok: 3 }
const ROTULO: Record<TonoAlerta, string> = { error: 'Error', atencion: 'Atención', info: 'Información', ok: 'Listo' }
/** Por debajo de este ancho el panel es una hoja sobre la pantalla: se cierra al tocar fuera y al cambiar de pantalla. */
const CORTE_PANEL_MOVIL = '(max-width: 859px)'
const CLAVE_ABIERTO = 'centro-alertas-abierto'
/** Alertas de la página que ya salieron en esta sesión: no vuelven a abrirse al recargar. */
const CLAVE_VISTAS = 'centro-alertas-vistas'
/** Tope absoluto de una alerta temporal que nadie llegó a ver (panel retraído): no se acumulan para siempre. */
const TOPE_SIN_VER = 45000
/** Cuánto dura la vista previa de una alerta temporal nueva cuando el panel está retraído. */
const DURACION_VISTA = 5000
/** Una alerta visible se desvanece y sale del panel a los 3 s, para no tapar la pantalla. */
const DURACION_ALERTA = 3000
const SALIDA_ALERTA = 280

interface Registro {
  id: string
  tono: TonoAlerta
  seq: number
  texto: string
  temporal: boolean
  fija: boolean
  li: HTMLLIElement
}

interface Centro {
  abierto: boolean
  registrar: (r: { id: string; tono: TonoAlerta; temporal: boolean; fija: boolean; li: HTMLLIElement; texto: string }) => void
  quitar: (id: string) => void
}

const Contexto = createContext<Centro | null>(null)

type Pestana = 'alertas' | 'actividad'

/** Lo que necesita la campana de la barra; va aparte para que las alertas no se repinten con cada cambio del contador. */
interface Campana {
  total: number
  peor: TonoAlerta | null
  pulso: number
  abierto: boolean
  idPanel: string
  nombre: string
  botonBarra: RefObject<HTMLButtonElement | null>
  botonFlotante: RefObject<HTMLButtonElement | null>
  alternar: () => void
  /** H-11: cierra el panel (al cambiar de pantalla en un celular). */
  cerrarPanel: () => void
  /** Anuncia que hay una campana en la barra: el proveedor deja de pintar el botón flotante. Devuelve cómo retirarla. */
  montar: () => () => void
  alTeclear: (e: ReactKeyboardEvent<HTMLElement>) => void
}

const ContextoCampana = createContext<Campana | null>(null)

function leerAbierto(): boolean {
  try { return sessionStorage.getItem(CLAVE_ABIERTO) === '1' } catch { return false }
}
function guardarAbierto(v: boolean) {
  try { sessionStorage.setItem(CLAVE_ABIERTO, v ? '1' : '0') } catch { /* sin sessionStorage funciona igual */ }
}

function leerVistas(): Set<string> {
  try {
    const raw = sessionStorage.getItem(CLAVE_VISTAS)
    const lista = raw ? JSON.parse(raw) as unknown : []
    return new Set(Array.isArray(lista) ? lista.filter((x): x is string => typeof x === 'string' && x !== '') : [])
  } catch { return new Set() }
}

function guardarVistas(vistas: Set<string>) {
  try { sessionStorage.setItem(CLAVE_VISTAS, JSON.stringify([...vistas])) } catch { /* sin sessionStorage funciona igual */ }
}

const claveContenido = (r: Registro) => `${r.tono}|${r.texto}`
/** Lo que se anunció de una alerta: su id, su tono y su texto. Si cambia cualquiera, se anuncia de nuevo. */
const claveAnuncio = (r: Registro) => `${r.id}|${r.tono}|${r.texto}`

/** Una alerta que protege una operación del mostrador (o falla): abre el panel al aparecer. Una fija (estado) no. */
const abrePanel = (r: Registro) => !r.fija && (r.tono === 'error' || (r.tono === 'atencion' && !r.temporal))

/** Alertas visibles: las repetidas (mismo tono y texto) cuentan una sola vez, y se queda a la vista la más antigua. */
function ordenar(registros: Registro[]) {
  const orden = [...registros].sort((a, b) => GRAVEDAD[a.tono] - GRAVEDAD[b.tono] || b.seq - a.seq)
  const primera = new Map<string, Registro>()
  for (const r of registros) {
    if (!r.texto) continue
    const k = claveContenido(r)
    const actual = primera.get(k)
    if (!actual || r.seq < actual.seq) primera.set(k, r)
  }
  const repetidas = new Set<string>()
  for (const r of orden) if (r.texto && primera.get(claveContenido(r)) !== r) repetidas.add(r.id)
  const visibles = orden.filter((r) => !repetidas.has(r.id))
  return { orden, visibles, repetidas }
}

/** Lo que el centro recuerda de la sesión del navegador. Se borra al cambiar de usuario. */
export function olvidarCentroAlertas() {
  try {
    sessionStorage.removeItem(CLAVE_ABIERTO)
    sessionStorage.removeItem(CLAVE_VISTAS)
  } catch { /* sin sessionStorage no hay nada que borrar */ }
}

const ESPACIO_DURO = '\u00a0'
/** Una región viva solo se vuelve a leer si cambia su contenido: ante el mismo texto se alterna un espacio duro. */
function renovar(previo: string, nuevo: string) {
  if (nuevo !== previo.replace(ESPACIO_DURO, '')) return nuevo
  return previo.endsWith(ESPACIO_DURO) ? nuevo : nuevo + ESPACIO_DURO
}

export function CentroAlertasProvider({ children }: { children: ReactNode }) {
  const registros = useRef(new Map<string, Registro>())
  const secuencia = useRef(0)
  const [version, setVersion] = useState(0)
  const [abierto, setAbierto] = useState(leerAbierto)
  const [vista, setVista] = useState<{ id: string; tono: TonoAlerta; texto: string } | null>(null)
  const [anuncio, setAnuncio] = useState({ error: '', aviso: '' })
  const [pulso, setPulso] = useState(0)
  const [campanasEnBarra, setCampanasEnBarra] = useState(0)
  const lista = useRef<HTMLUListElement>(null)
  const botonBarra = useRef<HTMLButtonElement>(null)
  const botonFlotante = useRef<HTMLButtonElement>(null)
  const anunciadas = useRef(new Map<string, string>())
  const ocultas = useRef(new Set<string>())
  const vistas = useRef(leerVistas())
  const programadas = useRef(new Map<string, string>())
  const timers = useRef(new Map<string, number>())
  const visiblesRef = useRef<Registro[]>([])
  const abiertoRef = useRef(abierto)
  const temporizador = useRef<number | null>(null)
  const idPanel = useId()
  const refrescar = useCallback(() => setVersion((v) => v + 1), [])
  // S-180: actividad del admin. null = no hay (los demás roles): campana sin pestañas.
  const [sinVerActividad, setSinVerActividad] = useState<number | null>(null)
  const [rotuloActividad, setRotuloActividad] = useState('Actividad') // S-185: «Novedades» en la campana del contable
  const [pestana, setPestana] = useState<Pestana>('alertas')
  const [contenedorActividad] = useState(() => document.createElement('div'))
  const conActividad = sinVerActividad !== null
  const sinVerRef = useRef(0)
  const totalAlertasRef = useRef(0)

  const registrar = useCallback<Centro['registrar']>((r) => {
    const previo = registros.current.get(r.id)
    if (previo && previo.tono === r.tono && previo.li === r.li && previo.temporal === r.temporal && previo.fija === r.fija && previo.texto === r.texto) return
    registros.current.set(r.id, { ...r, seq: previo?.seq ?? ++secuencia.current })
    refrescar()
  }, [refrescar])

  const quitar = useCallback((id: string) => {
    if (registros.current.delete(id)) {
      anunciadas.current.delete(id)
      refrescar()
    }
  }, [refrescar])

  const { orden, repetidas, candidatas } = useMemo(() => {
    const o = ordenar([...registros.current.values()])
    return { orden: o.orden, repetidas: o.repetidas, candidatas: o.visibles }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version])
  const yaVista = (r: Registro) => !r.fija && (ocultas.current.has(claveAnuncio(r)) || (!r.temporal && vistas.current.has(claveContenido(r))))
  const visibles = candidatas.filter((r) => !yaVista(r))
  const totalAlertas = visibles.length
  const peorAlerta: TonoAlerta | null = visibles[0]?.tono ?? null
  // S-180: con actividad, el número suma las novedades sin ver; si solo hay novedades, el tono es informativo.
  const total = totalAlertas + (sinVerActividad ?? 0)
  const peor: TonoAlerta | null = peorAlerta ?? ((sinVerActividad ?? 0) > 0 ? 'info' : null)
  useEffect(() => {
    sinVerRef.current = sinVerActividad ?? 0
    totalAlertasRef.current = totalAlertas
  })

  // El DOM de la lista lo ordena este efecto (las alertas son portales hacia cada <li>): el orden
  // visual y el del teclado coinciden. Solo se mueve lo que cambió de sitio, para no perder el foco.
  // S-180: al aparecer las pestañas la lista se vuelve a montar dentro de la suya; se rehace aquí.
  useLayoutEffect(() => {
    const ul = lista.current
    if (!ul) return
    const vivos = new Set(orden.map((r) => r.li))
    orden.forEach((r, i) => {
      r.li.hidden = repetidas.has(r.id) || (!r.fija && (ocultas.current.has(claveAnuncio(r)) || (!r.temporal && vistas.current.has(claveContenido(r)))))
      if (ul.children[i] !== r.li) ul.insertBefore(r.li, ul.children[i] ?? null)
    })
    for (const hijo of [...ul.children]) if (!vivos.has(hijo as HTMLLIElement)) hijo.remove()
  }, [orden, repetidas, conActividad])

  useEffect(() => { abiertoRef.current = abierto })

  const empezarSalida = useCallback((id: string, clave: string) => {
    timers.current.delete(id)
    const r = registros.current.get(id)
    if (!r || ocultas.current.has(clave)) return
    r.li.classList.add('saliendo')
    window.setTimeout(() => {
      r.li.classList.remove('saliendo')
      ocultas.current.add(clave)
      if (!r.temporal && r.texto && clave === claveAnuncio(r)) {
        vistas.current.add(claveContenido(r))
        guardarVistas(vistas.current)
      }
      setVista((v) => (v?.id === id ? null : v))
      refrescar()
    }, SALIDA_ALERTA)
  }, [refrescar])

  useEffect(() => {
    const activas = new Set(visibles.map((r) => r.id))
    for (const [id, t] of timers.current) {
      if (!activas.has(id)) {
        window.clearTimeout(t)
        timers.current.delete(id)
        programadas.current.delete(id)
      }
    }
    for (const r of visibles) {
      if (r.fija) continue // S-180: un estado vigente no se desvanece
      const clave = claveAnuncio(r)
      if (programadas.current.get(r.id) === clave) continue
      const previo = timers.current.get(r.id)
      if (previo) window.clearTimeout(previo)
      programadas.current.set(r.id, clave)
      timers.current.set(r.id, window.setTimeout(() => empezarSalida(r.id, clave), DURACION_ALERTA))
    }
  }, [visibles, empezarSalida])

  useEffect(() => () => {
    for (const t of timers.current.values()) window.clearTimeout(t)
    timers.current.clear()
  }, [])

  // Alertas nuevas (id, tono o texto no anunciados): anuncio en región viva, contador que late, apertura
  // del panel (error o aviso de atención persistente) y vista previa de las temporales con el panel
  // retraído. Se agrupan las que llegan con menos de 120 ms de diferencia; lo anunciado se marca al
  // disparar y el temporizador no se cancela por un render intermedio, así ninguna se pierde.
  const disparar = useCallback(() => {
    temporizador.current = null
    const nuevas = visiblesRef.current.filter((r) => r.texto && anunciadas.current.get(r.id) !== claveAnuncio(r))
    if (nuevas.length === 0) return
    nuevas.forEach((r) => anunciadas.current.set(r.id, claveAnuncio(r)))
    const errores = nuevas.filter((r) => r.tono === 'error').map((r) => r.texto)
    const otras = nuevas.filter((r) => r.tono !== 'error').map((r) => r.texto)
    setAnuncio((a) => ({
      error: errores.length ? renovar(a.error, errores.join('. ')) : a.error,
      aviso: otras.length ? renovar(a.aviso, otras.join('. ')) : a.aviso,
    }))
    setPulso((p) => p + 1)
    const protege = nuevas.find(abrePanel)
    // Con un diálogo abierto el panel no se abre solo (taparía su pie): queda la vista previa.
    if (protege && !hayDialogoAbierto()) {
      setAbierto(true)
      setPestana('alertas')
    } else if (!abiertoRef.current) {
      const ultima = protege ?? nuevas.find((r) => r.temporal)
      if (ultima) setVista({ id: ultima.id, tono: ultima.tono, texto: ultima.texto.replace(/^(Error|Atención|Información|Listo)\. /, '') })
    }
  }, [])

  useEffect(() => {
    visiblesRef.current = visibles
    if (temporizador.current !== null) return
    if (!visibles.some((r) => r.texto && anunciadas.current.get(r.id) !== claveAnuncio(r))) return
    temporizador.current = window.setTimeout(disparar, 120)
  }, [visibles, disparar])

  useEffect(() => () => {
    if (temporizador.current !== null) window.clearTimeout(temporizador.current)
    temporizador.current = null
  }, [])

  useEffect(() => {
    if (!vista) return
    const t = window.setTimeout(() => setVista(null), DURACION_VISTA)
    return () => window.clearTimeout(t)
  }, [vista])

  const alternar = useCallback(() => {
    // S-180: al abrirla sin alertas y con novedades, el admin ve primero la actividad.
    if (!abiertoRef.current && totalAlertasRef.current === 0 && sinVerRef.current > 0) setPestana('actividad')
    setAbierto((a) => {
      guardarAbierto(!a)
      return !a
    })
    setVista(null)
  }, [])

  const cerrar = useCallback((devolverFoco: boolean) => {
    setAbierto(false)
    guardarAbierto(false)
    // Durante un instante pueden convivir los dos botones: manda el de la barra.
    if (devolverFoco) (botonBarra.current ?? botonFlotante.current)?.focus()
  }, [])

  // Escape cierra el panel. Dentro del centro lo atiende su propio manejador (el diálogo lo ignora por
  // `data-escape-local`); fuera de él, solo si no hay un diálogo abierto, que se queda con la tecla.
  useEffect(() => {
    if (!abierto) return
    const alPulsar = (e: globalThis.KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return
      if (hayDialogoAbierto()) return
      cerrar(false)
    }
    document.addEventListener('keydown', alPulsar)
    return () => document.removeEventListener('keydown', alPulsar)
  }, [abierto, cerrar])

  // H-11: en un celular o tablet angosta el panel se cierra al tocar fuera de él (así tampoco tapa el menú del usuario).
  useEffect(() => {
    if (!abierto) return
    const fuera = (e: PointerEvent) => {
      if (!window.matchMedia?.(CORTE_PANEL_MOVIL).matches) return
      if (e.target instanceof Element && e.target.closest(`[${ATRIBUTO_CENTRO}]`)) return
      cerrar(false)
    }
    document.addEventListener('pointerdown', fuera)
    return () => document.removeEventListener('pointerdown', fuera)
  }, [abierto, cerrar])

  const centro = useMemo<Centro>(() => ({ abierto, registrar, quitar }), [abierto, registrar, quitar])
  const nombre = conActividad
    ? `Alertas: ${totalAlertas} ${totalAlertas === 1 ? 'activa' : 'activas'}, ${(sinVerActividad ?? 0) > 99 ? 'más de 99' : sinVerActividad} ${sinVerActividad === 1 ? 'novedad sin ver' : 'novedades sin ver'}`
    : `Alertas, ${total} ${total === 1 ? 'activa' : 'activas'}`
  const enBarra = campanasEnBarra > 0

  // S-180: el contador late cuando llegan novedades nuevas (sin abrir el panel).
  const sinVerPrevio = useRef(0)
  useEffect(() => {
    const ahora = sinVerActividad ?? 0
    if (ahora > sinVerPrevio.current) setPulso((p) => p + 1)
    sinVerPrevio.current = ahora
  }, [sinVerActividad])

  const informar = useCallback((n: number | null, rotulo = 'Actividad') => {
    setSinVerActividad(n)
    setRotuloActividad(rotulo)
    if (n === null) setPestana('alertas')
  }, [])
  const cerrarPanel = useCallback(() => cerrar(false), [cerrar])
  const actividad = useMemo<CentroActividad>(
    () => ({ contenedor: contenedorActividad, abierto, visible: abierto && pestana === 'actividad', informar, cerrarPanel }),
    [contenedorActividad, abierto, pestana, informar, cerrarPanel],
  )
  // El nodo de la actividad vive dentro de su pestaña (como cada <li> de las alertas dentro de la lista).
  const montarContenedor = useCallback((nodo: HTMLDivElement | null) => {
    if (nodo && contenedorActividad.parentNode !== nodo) nodo.appendChild(contenedorActividad)
  }, [contenedorActividad])
  const PESTANAS: Pestana[] = ['alertas', 'actividad']
  const moverPestana = (e: ReactKeyboardEvent<HTMLElement>) => {
    const i = PESTANAS.indexOf(pestana)
    const destino = e.key === 'ArrowRight' ? PESTANAS[(i + 1) % 2]
      : e.key === 'ArrowLeft' ? PESTANAS[(i + 1) % 2]
        : e.key === 'Home' ? 'alertas'
          : e.key === 'End' ? 'actividad'
            : null
    if (!destino) return
    e.preventDefault()
    setPestana(destino)
    document.getElementById(`${idPanel}-pestana-${destino}`)?.focus()
  }

  const montar = useCallback(() => {
    setCampanasEnBarra((n) => n + 1)
    return () => setCampanasEnBarra((n) => n - 1)
  }, [])
  // Escape con el foco en la campana o en el panel cierra y devuelve el foco a la campana; Tab, con un diálogo abierto, sigue su recorrido.
  const alTeclear = useCallback((e: ReactKeyboardEvent<HTMLElement>) => {
    if (e.key === 'Escape' && abiertoRef.current) {
      e.preventDefault()
      e.stopPropagation()
      cerrar(true)
    } else atraparTabCentro(e)
  }, [cerrar])
  const campana = useMemo<Campana>(
    () => ({ total, peor, pulso, abierto, idPanel, nombre, botonBarra, botonFlotante, alternar, cerrarPanel, montar, alTeclear }),
    [total, peor, pulso, abierto, idPanel, nombre, alternar, cerrarPanel, montar, alTeclear],
  )

  const botonCerrar = (
    <button type="button" className="aviso-cerrar" aria-label="Cerrar alertas" onClick={() => cerrar(true)}>
      <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" aria-hidden><path d="M6 6l12 12M18 6L6 18" /></svg>
    </button>
  )
  const pestanaBoton = (clave: Pestana, contenido: ReactNode) => (
    <button
      type="button"
      role="tab"
      id={`${idPanel}-pestana-${clave}`}
      aria-selected={pestana === clave}
      aria-controls={`${idPanel}-panel-${clave}`}
      tabIndex={pestana === clave ? 0 : -1}
      className={pestana === clave ? 'centro-pestana activa' : 'centro-pestana'}
      onClick={() => setPestana(clave)}
    >
      {contenido}
    </button>
  )

  return (
    <Contexto.Provider value={centro}>
     <ContextoCampana.Provider value={campana}>
      <ContextoActividad.Provider value={actividad}>
      {children}
      {createPortal(<>
      <div
        className={`centro-alertas${enBarra ? ' en-barra' : total === 0 ? ' vacio' : ''}${abierto ? ' abierto' : ''}${conActividad ? ' con-actividad' : ''}`}
        data-escape-local=""
        {...{ [ATRIBUTO_CENTRO]: '' }}
        onKeyDown={alTeclear}
      >
        {conActividad ? (
          <section id={idPanel} className="centro-panel" role="region" aria-label="Alertas y actividad">
            <header className="centro-panel-cabeza">
              <div className="centro-pestanas" role="tablist" aria-label="Alertas y actividad" onKeyDown={moverPestana}>
                {pestanaBoton('alertas', <>Alertas <span className="centro-pestana-numero">({totalAlertas})</span></>)}
                {pestanaBoton('actividad', <>{rotuloActividad}{sinVerActividad > 0 && <span className="centro-pestana-novedades">{corto(sinVerActividad)}<span className="solo-lector"> sin ver</span></span>}</>)}
              </div>
              {botonCerrar}
            </header>
            <div role="tabpanel" id={`${idPanel}-panel-alertas`} aria-labelledby={`${idPanel}-pestana-alertas`} hidden={pestana !== 'alertas'} className="centro-seccion">
              {totalAlertas === 0 && <p className="centro-vacio">No hay alertas por ahora.</p>}
              <ul ref={lista} className="centro-lista" />
            </div>
            <div role="tabpanel" id={`${idPanel}-panel-actividad`} aria-labelledby={`${idPanel}-pestana-actividad`} hidden={pestana !== 'actividad'} className="centro-seccion" ref={montarContenedor} />
          </section>
        ) : (
          <section id={idPanel} className="centro-panel" role="region" aria-label="Alertas activas">
            <header className="centro-panel-cabeza">
              <h2>Alertas <span>({total})</span></h2>
              {botonCerrar}
            </header>
            {total === 0 && <p className="centro-vacio">No hay alertas por ahora.</p>}
            <ul ref={lista} className="centro-lista" />
          </section>
        )}
        {vista && !abierto && (
          <button type="button" className={`centro-vista ${vista.tono}`} onClick={alternar} tabIndex={-1} aria-hidden>
            <IconoTono tono={vista.tono} />
            <span>{vista.texto.length > 140 ? `${vista.texto.slice(0, 139)}…` : vista.texto}</span>
          </button>
        )}
        {!enBarra && <BotonCampana className="centro-boton" flotante />}
      </div>
      {/* Regiones vivas persistentes, fuera del contenedor que se oculta (display:none no se lee): solo se reemplaza su texto. */}
      <div className="solo-lector" role="alert">{anuncio.error}</div>
      <div className="solo-lector" role="status">{anuncio.aviso}</div>
      </>, document.body)}
      </ContextoActividad.Provider>
     </ContextoCampana.Provider>
    </Contexto.Provider>
  )
}

/** S-180: el servidor cuenta las novedades hasta 100; a la vista, más de 99 es «99+». */
function corto(n: number): string {
  return n > 99 ? '99+' : String(n)
}

/** El botón con su icono, contador y marca; lo usan la campana de la barra y el botón flotante. */
function BotonCampana({ className, flotante = false }: { className: string; flotante?: boolean }) {
  const c = useContext(ContextoCampana)
  if (!c) return null
  const { total, peor, pulso, abierto, idPanel, nombre, alternar } = c
  return (
    <button
      ref={flotante ? c.botonFlotante : c.botonBarra}
      type="button"
      className={`${className} ${peor ?? ''}`.trim()}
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
      <span key={pulso} className={`centro-contador${pulso > 0 && !abierto ? ' late' : ''}`} aria-hidden>{corto(total)}</span>
      {(peor === 'error' || peor === 'atencion') && <span className="centro-marca" aria-hidden>!</span>}
    </button>
  )
}

/**
 * La campana del centro de alertas en la barra superior: siempre visible, también con 0 alertas.
 * Mientras esté montada, el proveedor no pinta el botón flotante. Sin proveedor no pinta nada.
 */
/** H-11: la campana se cierra al cambiar de pantalla en un celular. El Layout lo llama con la ruta actual. */
export function useCerrarCampanaAlNavegar(ruta: string) {
  const cerrarPanel = useContext(ContextoCampana)?.cerrarPanel
  const anterior = useRef(ruta)
  useEffect(() => {
    if (anterior.current === ruta) return
    anterior.current = ruta
    if (window.matchMedia?.(CORTE_PANEL_MOVIL).matches) cerrarPanel?.()
  }, [ruta, cerrarPanel])
}

export function BotonCentroAlertas() {
  const c = useContext(ContextoCampana)
  const montar = c?.montar
  useLayoutEffect(() => montar?.(), [montar])
  if (!c) return null
  return (
    <span className={`centro-barra${c.abierto ? ' abierto' : ''}`} {...{ [ATRIBUTO_CENTRO]: '' }} onKeyDown={c.alTeclear}>
      <BotonCampana className="centro-boton en-barra" />
    </span>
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
  /**
   * S-180: estado que sigue vigente (días sin cerrar del admin, datos de muestra): no se desvanece a los 3 s, no se da por
   * vista y no abre el panel sola. Cuenta en la campana mientras la pantalla la tenga montada. No combina con `alCerrar`.
   */
  fija?: boolean
}

/**
 * Sustituye al `<div className="aviso …">`. Los lectores de pantalla oyen la alerta nueva por la
 * región viva del centro, no por el rol de este elemento (no se anuncia dos veces).
 */
export function Alerta({ tono, children, className = '', espera, alCerrar, claveCuenta, fija = false }: Props) {
  const centro = useContext(Contexto)
  const [li] = useState(() => (centro ? document.createElement('li') : null))
  const id = useId()
  const cuerpo = useRef<HTMLDivElement>(null)
  const temporal = alCerrar !== undefined
  const esFija = fija && !temporal
  const registrar = centro?.registrar
  const quitar = centro?.quitar

  // En layout y en cada render: el texto llega con la alerta (el contador no cuenta una alerta vacía)
  // y un cambio de texto, de tono o de `temporal` sin desmontar se anuncia de nuevo.
  useLayoutEffect(() => {
    if (registrar && li) registrar({ id, tono, temporal, fija: esFija, li, texto: (cuerpo.current?.textContent ?? '').replace(/\s+/g, ' ').trim() })
  })
  useLayoutEffect(() => () => quitar?.(id), [quitar, id])

  const texto = typeof children === 'string' ? children : ''
  const porDefecto = duracionAviso(tono, texto)
  const ms = temporal ? acotarEspera(espera === undefined || espera === true ? porDefecto : espera, porDefecto) : null
  const visto = centro?.abierto ?? true
  const cerrar = useRef(alCerrar)
  useEffect(() => { cerrar.current = alCerrar })
  const { pausado, pausar, reanudar } = useAutoCierre(temporal && visto ? ms : null, () => cerrar.current?.(), claveCuenta ?? texto)
  // Una temporal que nadie vio (panel retraído) no se acumula: cae sola tras un tope largo.
  useEffect(() => {
    if (!temporal) return
    const t = window.setTimeout(() => cerrar.current?.(), Math.min(MAX_ESPERA, Math.max(TOPE_SIN_VER, (ms ?? 0) * 3)))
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
        <strong className="solo-lector">{ROTULO[tono]}. </strong>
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
