import { useLayoutEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../auth/AuthProvider'
import { useDiasPendientes } from '../hooks/useDiasPendientes'
import { RUTA_CAJA, RUTA_CAJA_ADMIN } from '../rutas'
import { Alerta } from './CentroAlertas'

/** 'AAAA-MM-DD' → 'DD/MM'. */
const corta = (fecha: string) => `${fecha.slice(8, 10)}/${fecha.slice(5, 7)}`

/**
 * S-122 (RF-24 a RF-26): franja de aviso de días sin cerrar. SOLO avisa: no bloquea ninguna operación.
 * Mostrador y admin; para otros roles no consulta ni muestra nada. No aparece hasta que responde la
 * primera consulta y desaparece sola cuando ya no quedan días pendientes. La X la oculta solo mientras
 * la pantalla siga montada (quien la usa la monta con `key` de la ruta: al cambiar de pantalla vuelve).
 * El mostrador va a cerrar el día más antiguo; el admin, que solo consulta la caja, a verlo.
 * S-180: con el admin no es una franja en el contenido sino una alerta fija de la campana (mismo texto y «Ver día»),
 * que cuenta en el número mientras queden días sin cerrar. El mostrador la sigue viendo como siempre.
 */
export default function FranjaDiasSinCerrar() {
  const { usuario } = useAuth()
  const puede = usuario?.rol === 'mostrador' || usuario?.rol === 'admin'
  const admin = usuario?.rol === 'admin'
  const pendientes = useDiasPendientes(puede)
  const [oculta, setOculta] = useState(false)
  const dias = pendientes.data
  const franja = useRef<HTMLDivElement>(null)
  const visible = puede && !admin && !!dias && dias.length > 0 && !oculta
  // Las pantallas de alto fijo descuentan el alto REAL de la franja (con su margen), que cambia si el texto pasa a dos líneas.
  // Al cerrarla o desmontarla se quita la variable y recuperan el espacio.
  useLayoutEffect(() => {
    const nodo = franja.current
    if (!visible || !nodo) return
    const raiz = document.documentElement
    const medir = () => {
      const alto = nodo.offsetHeight + (parseFloat(getComputedStyle(nodo).marginBottom) || 0)
      raiz.style.setProperty('--alto-franja', `${Math.ceil(alto)}px`)
    }
    medir()
    const observador = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(medir)
    observador?.observe(nodo)
    return () => {
      observador?.disconnect()
      raiz.style.removeProperty('--alto-franja')
    }
  }, [visible])
  if (!puede || !dias || dias.length === 0 || (oculta && !admin)) return null

  const primero = dias[0]
  const texto = dias.length === 1
    ? `Hay 1 día sin cerrar: ${corta(primero.fecha)}`
    : `Hay ${dias.length} días sin cerrar: ${corta(primero.fecha)} (y otros). Ciérralos para que la caja cuadre`
  const destino = `${admin ? RUTA_CAJA_ADMIN : RUTA_CAJA}?fecha=${primero.fecha}`
  const reabrir = primero.requiere_reabrir && <small> · Para cerrar el {corta(primero.fecha)} el administrador debe reabrir antes el último cierre.</small>

  if (admin) {
    return (
      <Alerta tono="atencion" fija className="alerta-dias-sin-cerrar">
        <p className="alerta-texto">{texto}{reabrir}</p>
        <Link className="boton primario boton-44 alerta-accion" to={destino}>Ver día</Link>
      </Alerta>
    )
  }

  return (
    <div ref={franja} className="franja-caja" role="status">
      <span className="franja-caja-texto">
        {texto}
        {reabrir}
      </span>
      <Link className="boton primario boton-44" to={destino}>Ir a cerrar</Link>
      <button type="button" className="icono-boton" aria-label="Ocultar el aviso por ahora" title="Ocultar por ahora" onClick={() => setOculta(true)}>
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden><path d="M6 6l12 12M18 6L6 18" /></svg>
      </button>
    </div>
  )
}
