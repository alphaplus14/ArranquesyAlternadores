import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router-dom'
import { useMarcarVista, useResumenActividad, useUltimosEventos } from '../../hooks/useActividad'
import { RUTA_ACTIVIDAD } from '../../rutas'
import ErrorCarga from '../ErrorCarga'
import { useCentroActividad } from './centroActividad'
import FilaActividad from './FilaActividad'

/**
 * S-180 (solo admin; lo monta el Layout): la pestaña «Actividad» de la campana. Pide el resumen cada 30 s (y al volver
 * el foco) y le pasa al centro las novedades sin ver; con la pestaña a la vista pide los últimos 20 eventos y marca
 * visto hasta el más alto mostrado. Lo que estaba sin ver al abrir sigue resaltado hasta cerrar el panel.
 * Lo propio del admin aparece pero nunca se resalta.
 */
export default function ActividadCampana({ miId }: { miId: number }) {
  const centro = useCentroActividad()
  const resumen = useResumenActividad(centro !== null)
  const sinVer = resumen.data?.sin_ver ?? 0
  const informar = centro?.informar
  const visible = centro?.visible ?? false
  const abierto = centro?.abierto ?? false

  useLayoutEffect(() => { informar?.(sinVer) }, [informar, sinVer])
  useLayoutEffect(() => () => informar?.(null), [informar])

  const eventos = useUltimosEventos(visible, resumen.data?.ultimo_id)
  const pagina = eventos.data
  const { mutate: marcar } = useMarcarVista()
  /** Lo más alto marcado como visto en esta sesión (la página en caché puede traer un «visto hasta» viejo). */
  const marcada = useRef(0)
  /** Hasta qué evento estaba visto al abrir la pestaña: lo de después se resalta mientras el panel siga abierto. */
  const [corte, setCorte] = useState<number | null>(null)

  useEffect(() => {
    if (!visible || !pagina) return
    const visto = Math.max(pagina.vista_hasta ?? 0, marcada.current)
    setCorte((c) => c ?? visto)
    const mayor = pagina.data[0]?.id ?? 0
    if (mayor > visto) {
      marcada.current = mayor
      marcar(mayor)
    }
  }, [visible, pagina, marcar])

  useEffect(() => {
    if (!abierto) setCorte(null)
  }, [abierto])

  if (!centro) return null
  const desde = corte ?? (pagina ? Math.max(pagina.vista_hasta ?? 0, marcada.current) : Number.MAX_SAFE_INTEGER)

  return createPortal(
    <div className="actividad-campana">
      {eventos.isError && !pagina && <ErrorCarga texto="No se pudo cargar la actividad." onReintentar={() => { void eventos.refetch() }} />}
      {!pagina && !eventos.isError && <p className="centro-vacio" aria-busy="true">Cargando la actividad…</p>}
      {pagina && pagina.data.length === 0 && (
        <p className="centro-vacio">Aquí verá lo que hagan los usuarios desde hoy. Las ediciones anteriores están en Auditoría.</p>
      )}
      {pagina && pagina.data.length > 0 && (
        <ul className="actividad-lista" aria-label="Últimos movimientos de los usuarios">
          {pagina.data.map((e) => (
            <FilaActividad key={e.id} evento={e} sinVer={e.id > desde && e.usuario?.id !== miId} alAbrir={centro.cerrarPanel} />
          ))}
        </ul>
      )}
      <p className="actividad-pie">
        <Link to={RUTA_ACTIVIDAD} onClick={centro.cerrarPanel}>Ver todo el historial</Link>
      </p>
    </div>,
    centro.contenedor,
  )
}
