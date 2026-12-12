import { useApilarTablas } from './apilar'
import './movil.css'
import { useState } from 'react'
import NombreTitular from '../../componentes/NombreTitular'
import InsigniaEstado from '../../componentes/InsigniaEstado'
import { useQueryClient } from '@tanstack/react-query'
import { infoPagina, type FilaVencimiento, type TipoVencimiento } from '../../api/tipos'
import { useVencimientos, type FiltrosVencimientos } from '../../hooks/useVencimientos'
import ErrorCarga from '../../componentes/ErrorCarga'
import BarraFiltros, { CampoFiltro, Periodo, TextoResultados, VacioFiltros } from '../../componentes/BarraFiltros'
import { ATAJOS_VENCIMIENTO } from '../../utilidades/atajosPeriodo'
import { useFiltrosUrl } from '../../hooks/useFiltrosUrl'
import { useScrollLista } from '../../hooks/useScrollLista'
import { DialogoMovimiento } from '../../componentes/Cartera'
import { Link } from 'react-router-dom'
import BotonFila from '../../componentes/BotonFila'
import ModalDocumento from '../../componentes/documentos/ModalDocumento'
import { useDocumentoUrl } from '../../componentes/documentos/useDocumentoUrl'
import Medida from '../../componentes/Medida'
import Resumen from '../../componentes/Resumen'
import Paginacion from '../../componentes/Paginacion'
import { fechaCorta } from '../../componentes/fechas'
import { pesos } from '../../componentes/numeros'
import { invalidarCartera } from './cartera'
import '../../componentes/cartera.css'
import './vencimientos.css'
import { TituloOculto } from '../../componentes/TituloOculto'

type Filtro = 'todas' | TipoVencimiento
type Estado = 'todos' | 'vencidas' | 'por_vencer'

/** «Factura N.º X» en dos líneas controladas: el número y, debajo, su tipo. «Venta #5» queda en una. */
function Documento({ texto }: { texto: string }) {
  const partes = /^(Factura|Remisión)\s+(?:N\.º\s+)?(.+)$/.exec(texto)
  const numero = partes ? (partes[2] === 'sin número' ? 'Sin número' : partes[2]) : texto
  return (
    <span className="documento-vencimiento" title={texto}>
      <strong>{numero}</strong>
      {partes && <small>{partes[1]}</small>}
    </span>
  )
}

/**
 * RF-30: lo vencido y lo que vence dentro del aviso, por pagar (proveedores) y por cobrar
 * (clientes). Desde una factura por pagar se registra su pago (RF-17, ajuste). Solo en el programa.
 * S-89: filtros en el servidor (en la URL): tipo, estado, texto, rango de vencimiento y orden; las
 * tarjetas son de lo filtrado.
 */
export default function Vencimientos() {
  const apilar = useApilarTablas()
  const qc = useQueryClient()
  const { filtros: f, fijar, pagina, irA, activos, limpiar } = useFiltrosUrl({
    tipo: 'todas', estado: 'todos', q: '', vence_desde: '', vence_hasta: '', orden: 'vence_asc',
  })
  const [pagando, setPagando] = useState<FilaVencimiento | null>(null)
  const [filtrosAbiertos, setFiltrosAbiertos] = useState(false) // solo se ve en celular: pliega los filtros tras un botón
  // S-124: el documento de la fila en solo consulta (?doc=; doc_tipo=ingreso en las compras).
  const documento = useDocumentoUrl()
  const filtro = f.tipo as Filtro
  const tipo = filtro === 'todas' ? undefined : filtro
  const rangoValido = !(f.vence_desde && f.vence_hasta && f.vence_desde > f.vence_hasta)
  const filtros: FiltrosVencimientos = {
    estado: f.estado === 'todos' ? undefined : f.estado as FiltrosVencimientos['estado'],
    q: f.q || undefined,
    // Con Desde posterior a Hasta no se consulta ese rango (el selector avisa el error).
    vence_desde: rangoValido ? f.vence_desde || undefined : undefined,
    vence_hasta: rangoValido ? f.vence_hasta || undefined : undefined,
    orden: f.orden === 'vence_asc' ? undefined : f.orden as FiltrosVencimientos['orden'],
  }
  const { data, isFetching, isError, refetch } = useVencimientos({ tipo, pagina, filtros })
  const totales = data?.totales
  // «Vencidas» y «Por vencer» no dependen de los filtros (no esconder deuda vencida): salen de la misma consulta
  // sin filtros que alimenta la insignia del menú (misma clave de caché, sin pedido extra). «Pendiente» sí es de lo filtrado.
  const reales = useVencimientos({}).data?.totales
  const info = data ? infoPagina(data) : null
  const refScroll = useScrollLista(!!data) // RF-30: al volver de una cuenta, la tabla queda donde estaba

  return (
    <div className="pila pagina-compacta pagina-tabla-fija movil-contable" ref={apilar}>
      <TituloOculto>Vencimientos</TituloOculto>

      <Resumen
        clave="vencimientos-resumen"
        compacto={(
          <>
            <span className={reales && reales.vencidas.cantidad > 0 ? 'resumen-agotados' : ''}>Vencidas <strong>{reales ? reales.vencidas.cantidad : '—'}</strong></span>
            <span>Por vencer <strong>{reales ? reales.por_vencer.cantidad : '—'}</strong></span>
            <span>{activos > 0 ? 'Pendiente (filtrado)' : 'Pendiente'} <strong>{totales ? pesos(totales.todas.pendiente) : '—'}</strong></span>
          </>
        )}
      >
        <Medida etiqueta="Vencidas" valor={reales ? reales.vencidas.cantidad : '—'} pie={reales ? pesos(reales.vencidas.pendiente) : undefined} tono="rojo" icono="agotados" />
        <Medida etiqueta="Por vencer" valor={reales ? reales.por_vencer.cantidad : '—'} pie={reales ? pesos(reales.por_vencer.pendiente) : undefined} tono="amarillo" icono="auditoria" />
        <Medida etiqueta={activos > 0 ? 'Pendiente (filtrado)' : 'Pendiente total'} valor={totales ? pesos(totales.todas.pendiente) : '—'} tono="azul" icono="caja" />
      </Resumen>

      <section className="tarjeta-pagina tarjeta-tabla seccion-vencimientos">
        <div className={filtrosAbiertos ? 'filtros-plegables abiertos' : 'filtros-plegables'}>
        <button type="button" className="secundario boton-filtros" aria-expanded={filtrosAbiertos} onClick={() => setFiltrosAbiertos((a) => !a)}>{activos > 0 ? `Filtros (${activos})` : 'Filtros'}</button>
        <BarraFiltros busqueda={{ valor: f.q, onCambio: (q) => fijar({ q }), placeholder: 'Proveedor, cliente o n.º de documento' }} activos={activos} onLimpiar={limpiar} clase="barra-lista barra-contable">
          <CampoFiltro etiqueta="Tipo">
            <select value={filtro} onChange={(e) => fijar({ tipo: e.target.value })}>
              <option value="todas">Todo</option>
              <option value="por_pagar">Por pagar</option>
              <option value="por_cobrar">Por cobrar</option>
            </select>
          </CampoFiltro>
          <CampoFiltro etiqueta="Estado">
            <select value={f.estado as Estado} onChange={(e) => fijar({ estado: e.target.value })}>
              <option value="todos">Todas</option>
              <option value="vencidas">Vencidas</option>
              <option value="por_vencer">Por vencer</option>
            </select>
          </CampoFiltro>
          <Periodo
            id="vencimientos-periodo"
            desde={f.vence_desde}
            hasta={f.vence_hasta}
            onCambio={(desde, hasta) => fijar({ vence_desde: desde, vence_hasta: hasta })}
            atajos={ATAJOS_VENCIMIENTO}
            futuro
          />
          <CampoFiltro etiqueta="Orden">
            <select value={f.orden} onChange={(e) => fijar({ orden: e.target.value })}>
              <option value="vence_asc">Lo más vencido primero</option>
              <option value="pendiente_desc">Mayor pendiente</option>
              <option value="titular">Proveedor o cliente</option>
            </select>
          </CampoFiltro>
        </BarraFiltros>
        </div>
        {info && <TextoResultados mostrando={data!.data.length} total={info.total} de="documentos" />}

        {isError && !data && <ErrorCarga onReintentar={() => void refetch()} />}
        <div ref={refScroll} role="region" aria-label="Vencimientos (desplazable)" tabIndex={0} className="tabla-desplazable tabla-viva llena tabla-vencimientos-marco">
          <table className="tabla-vencimientos" aria-busy={isFetching}>
            <colgroup>
              <col className="c-estado" /><col className="c-tipo" /><col className="c-titular" /><col className="c-documento" />
              <col className="c-vence" /><col className="c-valor" /><col className="c-pendiente" /><col className="c-acciones" />
            </colgroup>
            <thead>
              <tr>
                <th>Estado</th><th>Tipo</th><th>Proveedor o cliente</th><th>Documento</th><th>Vence</th>
                <th className="cifra">Valor</th><th className="cifra">Pendiente</th><th className="boton-fila-columna boton-fila-icono">Acciones</th>
              </tr>
            </thead>
            <tbody>
              {data?.data.map((f) => (
                <tr key={`${f.tipo}-${f.documento_id}`}>
                  <td>
                    {f.estado === 'vencida'
                      ? <InsigniaEstado variante="vencida" titulo={`Vencida hace ${f.dias_vencido} ${f.dias_vencido === 1 ? 'día' : 'días'}`}>Vencida · {f.dias_vencido} d</InsigniaEstado>
                      : <InsigniaEstado variante="por-vencer">{f.dias_para_vencer === 0 ? 'Vence hoy' : f.dias_para_vencer === 1 ? 'Vence mañana' : `En ${f.dias_para_vencer} días`}</InsigniaEstado>}
                  </td>
                  <td className="col-tipo">{f.tipo === 'por_pagar' ? 'Por pagar' : 'Por cobrar'}</td>
                  <td>
                    <Link className="enlace-titular" to={`${f.tipo === 'por_pagar' ? '/contable/proveedores' : '/contable/clientes'}/${f.titular.id}`} aria-label={`Ver cuenta de ${f.titular.nombre}`}>
                      <NombreTitular nombre={f.titular.nombre} />
                    </Link>
                  </td>
                  <td className="col-documento"><Documento texto={f.documento} /></td>
                  <td className={f.estado === 'vencida' ? 'col-vence fecha-vencida' : 'col-vence'}>{fechaCorta(f.vence_el)}</td>
                  <td className="cifra col-valor">{pesos(f.valor)}</td>
                  <td className="cifra col-pendiente"><strong>{pesos(f.pendiente)}</strong></td>
                  <td className="boton-fila-columna boton-fila-doble">
                    <span className="boton-fila-acciones">
                      <BotonFila
                        variante="ver"
                        cuadrado
                        title={f.tipo === 'por_pagar' ? 'Ver factura' : 'Ver venta'}
                        descripcion={`Ver ${f.documento} de ${f.titular.nombre}`}
                        onClick={() => documento.abrir(f.documento_id, f.tipo === 'por_pagar' ? 'ingreso' : 'venta')}
                      />
                      {f.tipo === 'por_pagar' && (
                        <BotonFila variante="pagar" title="Pagar" descripcion={`Pagar ${f.documento} de ${f.titular.nombre}`} onClick={() => setPagando(f)} />
                      )}
                    </span>
                  </td>
                </tr>
              ))}
              {data && data.data.length === 0 && (
                <tr><td colSpan={8} className="vacio"><VacioFiltros hayFiltros={activos > 0} sinFiltros="No hay nada vencido ni por vencer. 🎉" onLimpiar={limpiar} /></td></tr>
              )}
            </tbody>
          </table>
        </div>
        <Paginacion pagina={data} onCambiar={irA} />
      </section>

      {documento.id !== null && <ModalDocumento clase={documento.clase} id={documento.id} onCerrar={documento.cerrar} />}
      {pagando && (
        <DialogoMovimiento
          titulo="Registrar pago"
          titular={pagando.titular.nombre}
          ruta={`/proveedores/${pagando.titular.id}/pagos`}
          documento={{ id: pagando.documento_id, nombre: pagando.documento, valor: pagando.valor, abonado: pagando.abonado, pendiente: pagando.pendiente }}
          onCerrar={() => setPagando(null)}
          onGuardado={() => {
            setPagando(null)
            invalidarCartera(qc)
          }}
        />
      )}
    </div>
  )
}
