import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router-dom'
import { useMarcarVista, useResumenActividad, useUltimosEventos } from '../../hooks/useActividad'
import { useAuth } from '../../auth/AuthProvider'
import { RUTA_ACTIVIDAD, RUTA_RECAUDOS_SAS } from '../../rutas'
import ErrorCarga from '../ErrorCarga'
import { useCentroActividad } from './centroActividad'
import FilaActividad from './FilaActividad'
import PaginasActividad from './PaginasActividad'

/**
 * S-180 (solo admin; lo monta el Layout): la pestaña «Actividad» de la campana. Pide el resumen cada 30 s (y al volver
 * el foco) y le pasa al centro las novedades sin ver. Con la pestaña a la vista muestra una página corta y marca
 * visto hasta el más alto de la primera. Lo que estaba sin ver al abrir sigue resaltado hasta cerrar el panel.
 * Lo propio del admin aparece pero nunca se resalta.
 */
export default function ActividadCampana({ miId }: { miId: number }) {
  const { usuario } = useAuth()
  // S-185: el contable usa la misma campana, pero solo recibe los recaudos de cartera SAS: «Novedades» y su informe.
  const contable = usuario?.rol === 'contable'
  const centro = useCentroActividad()
  const resumen = useResumenActividad(centro !== null)
  const sinVer = resumen.data?.sin_ver ?? 0
  const informar = centro?.informar
  const visible = centro?.visible ?? false
  const abierto = centro?.abierto ?? false

  useLayoutEffect(() => { informar?.(sinVer, contable ? 'Novedades' : 'Actividad') }, [informar, sinVer, contable])
  useLayoutEffect(() => () => informar?.(null), [informar])

  const [cursor, setCursor] = useState<number | null>(null)
  const [pila, setPila] = useState<(number | null)[]>([])
  const eventos = useUltimosEventos(visible, resumen.data?.ultimo_id, cursor)
  const pagina = eventos.data
  const { mutate: marcar } = useMarcarVista()
  /** Lo más alto marcado como visto en esta sesión (la página en caché puede traer un «visto hasta» viejo). */
  const marcada = useRef(0)
  /** Hasta qué evento estaba visto al abrir la pestaña: lo de después se resalta mientras el panel siga abierto. */
  const [corte, setCorte] = useState<number | null>(null)

  useEffect(() => {
    if (!visible || !pagina || cursor !== null) return
    const visto = Math.max(pagina.vista_hasta ?? 0, marcada.current)
    setCorte((c) => c ?? visto)
    const mayor = pagina.data[0]?.id ?? 0
    if (mayor > visto) {
      marcada.current = mayor
      marcar(mayor)
    }
  }, [visible, pagina, cursor, marcar])

  useEffect(() => {
    if (!abierto) {
      setCorte(null)
      setCursor(null)
      setPila([])
    }
  }, [abierto])

  if (!centro) return null
  const desde = corte ?? (pagina ? Math.max(pagina.vista_hasta ?? 0, marcada.current) : Number.MAX_SAFE_INTEGER)

  return createPortal(
    <div className="actividad-campana">
      {eventos.isError && !pagina && <ErrorCarga texto="No se pudo cargar la actividad." onReintentar={() => { void eventos.refetch() }} />}
      {!pagina && !eventos.isError && <p className="centro-vacio" aria-busy="true">Cargando la actividad…</p>}
      {pagina && pagina.data.length === 0 && (
        <p className="centro-vacio">{contable
          ? 'Aquí verá los recaudos de cartera SAS que registre el mostrador, desde hoy. Los anteriores están en «Recaudos de cartera SAS».'
          : 'Aquí verá lo que hagan los usuarios desde hoy. Las ediciones anteriores están en Auditoría.'}</p>
      )}
      {pagina && pagina.data.length > 0 && (
        <ul className="actividad-lista" aria-label={contable ? 'Últimos recaudos de cartera SAS' : 'Últimos movimientos de los usuarios'}>
          {pagina.data.map((e) => (
            <FilaActividad key={e.id} evento={e} sinVer={e.id > desde && e.usuario?.id !== miId} alAbrir={centro.cerrarPanel} rol={usuario?.rol} />
          ))}
        </ul>
      )}
      <PaginasActividad
        numero={pila.length + 1}
        hayAnterior={pila.length > 0}
        haySiguiente={pagina?.siguiente != null}
        cargando={eventos.isFetching}
        onAnterior={() => setPila((actual) => {
          const previa = actual[actual.length - 1] ?? null
          setCursor(previa)
          return actual.slice(0, -1)
        })}
        onSiguiente={() => {
          const sig = pagina?.siguiente
          if (sig == null) return
          setPila((actual) => [...actual, cursor])
          setCursor(sig)
        }}
      />
      <p className="actividad-pie">
        {contable
          ? <Link to={RUTA_RECAUDOS_SAS} onClick={centro.cerrarPanel}>Ver los recaudos de cartera SAS</Link>
          : <Link to={RUTA_ACTIVIDAD} onClick={centro.cerrarPanel}>Ver todo el historial</Link>}
      </p>
    </div>,
    centro.contenedor,
  )
}
