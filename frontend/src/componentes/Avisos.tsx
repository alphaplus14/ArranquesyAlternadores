import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { duracionAviso } from '../hooks/useAutoCierre'
import { Alerta, CentroAlertasProvider, olvidarCentroAlertas } from './CentroAlertas'

export type TonoAviso = 'ok' | 'error' | 'atencion'

interface EnlaceAviso { to: string; texto: string }

interface Mensaje {
  id: number
  tono: TonoAviso
  texto: string
  enlace?: EnlaceAviso
  /** ms hasta cerrarse solo; sin valor lo da el tono y el largo del texto (duracionAviso). Un error crítico puede pedir más. */
  espera?: number
}

interface Avisos {
  /** Reemplaza al aviso anterior. Devuelve el id para poder cerrar solo ese. `espera` (ms) lo cierra solo aunque el tono no lo haga. */
  mostrar: (tono: TonoAviso, texto: string, enlace?: EnlaceAviso, espera?: number) => number
  /** Sin id cierra el que esté. Con id, solo si sigue siendo ese. */
  limpiar: (id?: number) => void
  /** Cierra el aviso solo si es de ese tono. Un acierto no borra un error, ni al revés. */
  limpiarSi: (tono: TonoAviso) => void
}

const Contexto = createContext<Avisos | null>(null)

let secuencia = 0

/**
 * Un aviso a la vez (resultado de una acción): ahora lo recibe el centro de alertas de la esquina
 * inferior derecha, que pone el tono, el anuncio a lectores y el contador. Quien llama solo entrega el texto.
 * Este proveedor monta también el centro de alertas, así que cubre Login y las pantallas sin Layout.
 * `sesion` (id del usuario) separa las sesiones: nada de un usuario le llega al siguiente.
 */
export function AvisosProvider({ children, sesion }: { children: ReactNode; sesion?: string | number | null }) {
  // Al cambiar de usuario o cerrar sesión se descarta todo: el aviso, las alertas vivas y lo recordado
  // del panel. El `key` vuelve a montar el centro; lo recordado se borra antes de que el nuevo lo lea.
  // La carga inicial (aún sin usuario, y luego el id) no es un cambio: si se borrara, las alertas ya
  // vistas volverían a abrirse en cada recarga.
  const [previa, setPrevia] = useState(sesion)
  if (previa !== sesion) {
    setPrevia(sesion)
    if (previa != null) olvidarCentroAlertas()
  }
  return <AvisosDeSesion key={sesion ?? 'sin-sesion'}>{children}</AvisosDeSesion>
}

function AvisosDeSesion({ children }: { children: ReactNode }) {
  const [mensaje, setMensaje] = useState<Mensaje | null>(null)

  const mostrar = useCallback((tono: TonoAviso, texto: string, enlace?: EnlaceAviso, espera?: number) => {
    const id = ++secuencia
    setMensaje({ id, tono, texto, enlace, espera })
    return id
  }, [])

  const limpiar = useCallback((id?: number) => {
    setMensaje((actual) => (!actual || (id !== undefined && actual.id !== id) ? actual : null))
  }, [])

  const limpiarSi = useCallback((tono: TonoAviso) => {
    setMensaje((actual) => (actual?.tono === tono ? null : actual))
  }, [])

  const api = useMemo<Avisos>(() => ({ mostrar, limpiar, limpiarSi }), [mostrar, limpiar, limpiarSi])

  return (
    <CentroAlertasProvider>
      <Contexto.Provider value={api}>
        {children}
        {mensaje && <AvisoTemporal key={mensaje.id} mensaje={mensaje} limpiar={limpiar} />}
      </Contexto.Provider>
    </CentroAlertasProvider>
  )
}

export function useAviso() {
  const ctx = useContext(Contexto)
  if (!ctx) throw new Error('useAviso fuera de AvisosProvider')
  return ctx
}

/**
 * Muestra `texto` mientras no sea null y cierra ese aviso al cambiar o al desmontar.
 * No pisa un aviso más nuevo: limpiar solo actúa si el id sigue siendo el suyo.
 */
export function useAvisoTexto(texto: string | null, tono: TonoAviso = 'error', enlace?: EnlaceAviso | null) {
  const { mostrar, limpiar } = useAviso()
  const id = useRef<number | null>(null)
  const destino = enlace?.to ?? ''
  const etiqueta = enlace?.texto ?? ''

  useEffect(() => {
    if (!texto) {
      if (id.current !== null) limpiar(id.current)
      id.current = null
      return
    }
    id.current = mostrar(tono, texto, destino ? { to: destino, texto: etiqueta } : undefined)
    return () => {
      if (id.current !== null) limpiar(id.current)
      id.current = null
    }
  }, [texto, tono, destino, etiqueta, mostrar, limpiar])
}

function AvisoTemporal({ mensaje, limpiar }: { mensaje: Mensaje; limpiar: (id?: number) => void }) {
  const espera = mensaje.espera ?? duracionAviso(mensaje.tono, mensaje.texto)
  const cerrar = useCallback(() => limpiar(mensaje.id), [limpiar, mensaje.id])
  return (
    <Alerta tono={mensaje.tono} espera={espera} alCerrar={cerrar} claveCuenta={mensaje.id}>
      <p className="alerta-texto">{mensaje.texto}</p>
      {mensaje.enlace && <Link to={mensaje.enlace.to} onClick={cerrar}>{mensaje.enlace.texto}</Link>}
    </Alerta>
  )
}
