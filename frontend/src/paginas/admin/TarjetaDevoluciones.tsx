import { useQuery } from '@tanstack/react-query'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { api } from '../../api/cliente'
import type { ResumenDevoluciones } from '../../api/tipos'
import BotonFila from '../../componentes/BotonFila'
import Icono from '../../componentes/Icono'
import { pesos } from '../../componentes/numeros'
import { hoyEnBogota } from '../../utilidades/periodos'
import { muestraDevoluciones } from './panelMuestra'

/**
 * S-149 (RF-23, RF-07, RF-29): tarjeta «Devoluciones del mes» del panel del admin. Las cifras salen del MISMO servicio
 * que el informe de Contable → Informes → Devoluciones (GET /panel/devoluciones); aquí no se calcula nada. Siempre el mes
 * vigente (del día 1 a hoy), contra el mismo tramo del mes anterior; «Ver informe» abre ese informe con el mes aplicado.
 * Sin márgenes ni costos. Solo lectura.
 */
const CINCO_MINUTOS = 5 * 60_000
const pct = (n: number | null) => (n === null ? '—' : `${n.toLocaleString('es-CO', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} %`)

export default function TarjetaDevoluciones() {
  const navegar = useNavigate()
  const [params] = useSearchParams()
  const ejemplo = params.get('muestra') === '1'
  const hoy = hoyEnBogota()
  const desde = `${hoy.slice(0, 8)}01`
  const consulta = useQuery({
    queryKey: ['panel', 'devoluciones', desde, hoy],
    queryFn: async () => (await api.get<ResumenDevoluciones>('/panel/devoluciones', { params: { desde, hasta: hoy } })).data,
    staleTime: CINCO_MINUTOS,
    enabled: !ejemplo,
  })
  const r = ejemplo ? muestraDevoluciones() : consulta.data
  const v = r?.variacion_valor
  const variacion = !r || !v ? null
    : v.estado === 'normal' && v.porcentaje !== null ? `${v.porcentaje > 0 ? '▲' : v.porcentaje < 0 ? '▼' : '='} ${pct(Math.abs(v.porcentaje))} en valor contra el mes anterior`
      : v.estado === 'nuevo' ? 'Sin devoluciones el mes anterior' : 'Sin base para comparar con el mes anterior'

  return (
    <section className="panel-devoluciones" aria-labelledby="panel-devoluciones-titulo">
      <article className="panel-medida panel-kpi tono-rojo panel-kpi-devoluciones">
        <div className="panel-kpi-cabeza">
          <span className="panel-medida-icono tono-rojo"><Icono nombre="devolucion" /></span>
          <h2 id="panel-devoluciones-titulo" className="panel-medida-etiqueta">Devoluciones del mes</h2>
        </div>
        {consulta.isError && <p className="aviso error" role="alert">No se pudieron cargar las devoluciones.</p>}
        {!r && !consulta.isError && <p className="ayuda" aria-busy="true">Cargando…</p>}
        {r && (
          <div className="panel-devoluciones-cifras">
            <div><span className="panel-medida-linea">Valor devuelto (con IVA)</span><strong className="panel-medida-valor">{pesos(r.valor)}</strong></div>
            <div><span className="panel-medida-linea">Unidades</span><strong className="panel-medida-valor">{r.unidades.toLocaleString('es-CO')}</strong></div>
            <div><span className="panel-medida-linea">Tasa de devolución</span><strong className="panel-medida-valor">{pct(r.tasa)}</strong></div>
          </div>
        )}
        <div className="panel-kpi-pie">
          <span className="panel-medida-linea">
            {r ? `${variacion}${r.tasa === null ? ' · sin ventas en el mes' : ` · sobre ${pesos(r.vendido)} vendido`}` : ''}
          </span>
          <BotonFila
            variante="abrir"
            etiqueta="Ver informe"
            descripcion="Ver el informe de devoluciones del mes"
            onClick={() => navegar(`/contable/informes?informe=devoluciones&desde=${desde}&hasta=${hoy}`)}
          />
        </div>
      </article>
    </section>
  )
}
