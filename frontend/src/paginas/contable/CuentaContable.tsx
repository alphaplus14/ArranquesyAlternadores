import { useApilarTablas } from './apilar'
import './movil.css'
import { useState } from 'react'
import { createPortal } from 'react-dom'
import { useSearchParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '../../api/cliente'
import { infoPagina, type DatosPagina, type DocumentoPendiente, type PaginaHistorial, type ResumenSaldo } from '../../api/tipos'
import { useAuth } from '../../auth/AuthProvider'
import BarraFiltros, {CampoFiltro, TextoResultados, VacioFiltros } from '../../componentes/BarraFiltros'
import { rangoAtajo } from '../../utilidades/atajosPeriodo'
import EncabezadoDetalle from '../../componentes/EncabezadoDetalle'
import BotonFila from '../../componentes/BotonFila'
import ModalDocumento from '../../componentes/documentos/ModalDocumento'
import { useDocumentoUrl } from '../../componentes/documentos/useDocumentoUrl'
import { DialogoAnular, DialogoMovimiento } from '../../componentes/Cartera'
import BarraAntiguedad from '../../componentes/cartera/BarraAntiguedad'
import CeldaDocumento from '../../componentes/cartera/CeldaDocumento'
import ResumenCuenta from '../../componentes/cartera/ResumenCuenta'
import ControlSegmentado from '../../componentes/ControlSegmentado'
import Paginacion from '../../componentes/Paginacion'
import { fechaCorta } from '../../componentes/fechas'
import { pesos } from '../../componentes/numeros'
import { useCuentasPago } from '../../hooks/useCatalogos'
import { useFiltrosUrl } from '../../hooks/useFiltrosUrl'
import { formatearFechaHora } from '../../utilidades/fechas'
import EstadoCuenta from './EstadoCuenta'
import { invalidarCartera, urlVolver, varianteVencimiento } from './cartera'
import { useVencimientos } from '../../hooks/useVencimientos'
import '../../componentes/cartera.css'
import InsigniaEstado from '../../componentes/InsigniaEstado'
import ErrorCarga from '../../componentes/ErrorCarga'

/** Saldo de un titular (proveedor o cliente) con el contrato común de /saldo. */
interface SaldoTitular extends ResumenSaldo {
  corte: string
  documentos: DocumentoPendiente[]
}

/** Fila del historial de pagos (proveedor) o abonos (cliente), con lo común de los dos recursos. */
interface MovimientoHistorial {
  id: number
  fecha: string
  valor: string
  medio: string
  cuenta?: { id: number; nombre: string } | null
  referencia: string | null
  nota: string | null
  created_at: string
  usuario?: { id: number; name: string }
  /** Proveedor: la factura del pago. */
  ingreso?: { id: number; tipo: string; numero_documento: string } | null
  /** Cliente: "Venta #11 · FE-1042" o "General". */
  aplicado_a?: string
  /** S-104: en abonos, el usuario actual puede anularlo (los pagos no lo traen). */
  puede_anular?: boolean
  anulacion?: { motivo: string; created_at: string; usuario?: { id: number; name: string } | null } | null
}

type Pestana = 'facturas' | 'historial' | 'estado'

export interface ConfigCuenta {
  tipo: 'proveedor' | 'cliente'
  id: string
  /** Lista a la que vuelve la miga (con sus filtros, si se guardaron). */
  lista: { ruta: string; texto: string; detalle: string }
  rutaSaldo: string
  rutaHistorial: string
  rutaEstado: string
  rutaAnular: (id: number) => string
  /** Nombre y subtítulo del titular, sacados de la respuesta de /saldo. */
  titular: (d: SaldoTitular & Record<string, unknown>) => { nombre: string; detalle: string }
  /** Solo proveedor: registrar un pago a la factura (contable y admin, S-79). */
  conPagar: boolean
}

const nombreDocumento = (d: DocumentoPendiente) => d.documento
  ?? (d.tipo === 'factura' ? `Factura ${d.numero_documento ?? `#${d.id}`}` : d.tipo === 'remision' ? `Remisión ${d.numero_documento ?? `#${d.id}`}` : `Venta #${d.id}`)

const PESTANAS: { valor: Pestana; texto: string }[] = [
  { valor: 'facturas', texto: 'Facturas con saldo' },
  { valor: 'historial', texto: 'Historial' },
  { valor: 'estado', texto: 'Estado de cuenta' },
]

/**
 * RF-17 / RF-18 / RF-29 y S-89: cuenta de un proveedor o de un cliente para el contable (y el
 * admin). Encabezado con «Regresar», resumen y antigüedad; secciones (en la URL) Facturas con saldo |
 * Historial de pagos o abonos | Estado de cuenta. Solo el proveedor tiene "Pagar" (S-79); en el
 * cliente es solo lectura. "Anular" en el historial, solo el admin (S-27).
 */
export default function CuentaContable({ config: c }: { config: ConfigCuenta }) {
  const apilar = useApilarTablas()
  const [params, setParams] = useSearchParams()
  const pestana = (PESTANAS.some((p) => p.valor === params.get('pestana')) ? params.get('pestana') : 'facturas') as Pestana
  const fijarPestana = (p: Pestana) => setParams((a) => { const n = new URLSearchParams(a); if (p === 'facturas') n.delete('pestana'); else n.set('pestana', p); return n }, { replace: true })
  // S-124: el documento abierto (?doc=) en solo consulta.
  const documento = useDocumentoUrl()
  // Cada sección pone sus filtros en la misma fila que su selector (S-124): se montan en este hueco.
  const [hueco, setHueco] = useState<HTMLDivElement | null>(null)

  const { data, isError, refetch } = useQuery({
    queryKey: [c.tipo === 'proveedor' ? 'saldo-proveedor' : 'saldo-cliente', c.id],
    queryFn: async () => (await api.get<SaldoTitular & Record<string, unknown>>(c.rutaSaldo)).data,
  })

  if (!data) return isError ? <ErrorCarga onReintentar={() => void refetch()} /> : <div className="cargando">Cargando…</div>
  const t = c.titular(data)
  const historial = c.tipo === 'proveedor' ? 'Historial de pagos' : 'Historial de abonos'
  // El vencimiento más cercano entre los documentos con saldo que aún no vencen (los que ya trae /saldo).
  const proximo = data.documentos.filter((d) => d.dias_vencido === 0 && d.vence_el).map((d) => d.vence_el as string).sort()[0]
  const vencidaDesde = data.documentos.filter((d) => d.dias_vencido > 0 && d.vence_el).map((d) => d.vence_el as string).sort()[0]
  // S-124: las secciones son un control segmentado; «Facturas con saldo» lleva su conteo.
  const secciones = PESTANAS.map((p) => ({
    valor: p.valor,
    texto: p.valor === 'historial' ? historial
      : p.valor === 'facturas' ? <>{p.texto} <span className="pestana-cuenta">{data.documentos.length}</span></>
        : p.texto,
  }))

  return (
    <div className="pila pagina-tabla-fija detalle-cuenta movil-contable" ref={apilar}>
      {/* RF-29: encabezado compacto; el saldo va en la línea de resumen, no se repite en el subtítulo. */}
      <EncabezadoDetalle
        alternativa={urlVolver(c.lista.detalle, c.lista.ruta)}
        destino={c.lista.texto}
        icono={c.tipo === 'cliente' ? 'persona' : 'edificio'}
        titulo={t.nombre}
        detalle={t.detalle}
      />

      <ResumenCuenta
        clave={`${c.tipo}-cuenta-resumen`}
        saldo={data.saldo}
        pieSaldo={`${c.tipo === 'cliente' ? 'Ventas' : 'Compras'} ${pesos(data.cargos)} · ${c.tipo === 'cliente' ? 'abonos' : 'pagos'} ${pesos(data.abonos)}`}
        vencido={data.vencido ?? '0'}
        vencidaDesde={vencidaDesde}
        proximo={proximo}
        cuarta={{ etiqueta: 'Facturas con saldo', valor: data.documentos.length }}
      />

      <section className="tarjeta-pagina tarjeta-tabla">
        <BarraAntiguedad valores={data.rangos} cajas />
        <div className="fila-seccion fila-detalle fila-cuenta">
          <ControlSegmentado<Pestana> id={`${c.tipo}-cuenta-seccion`} etiqueta="Sección" opciones={secciones} valor={pestana} onCambio={fijarPestana} />
          <div className="fila-seccion-filtros" ref={setHueco} />
        </div>

        <div className="flujo">
          {pestana === 'facturas' && <FacturasConSaldo config={c} titular={t.nombre} hueco={hueco} />}
          {pestana === 'historial' && <HistorialDinero config={c} titular={t.nombre} hueco={hueco} />}
          {pestana === 'estado' && <EstadoCuenta ruta={c.rutaEstado} hueco={hueco} deCliente={c.tipo === 'cliente'} />}
        </div>
      </section>
      {documento.id !== null && <ModalDocumento clase={c.tipo === 'proveedor' ? 'ingreso' : 'venta'} id={documento.id} onCerrar={documento.cerrar} />}
    </div>
  )
}

type EstadoFactura = 'todas' | 'vencidas' | 'por_vencer'

/** S-124: la misma respuesta de /saldo cuando se pide `por_pagina`: `documentos` es la página filtrada. */
interface PaginaSaldo extends SaldoTitular {
  paginacion?: DatosPagina
  /** Pendiente de todo lo filtrado, no solo de la página. */
  pendiente_filtrado?: string
}

/** Facturas con saldo: filtros (estado y número) y páginas en el servidor. */
function FacturasConSaldo({ config: c, titular, hueco }: {
  config: ConfigCuenta
  titular: string
  hueco: HTMLDivElement | null
}) {
  const qc = useQueryClient()
  const { filtros: f, fijar, pagina, irA, activos, limpiar } = useFiltrosUrl({ f_estado: 'todas', f_q: '' })
  const [pagando, setPagando] = useState<DocumentoPendiente | null>(null)
  const documento = useDocumentoUrl()
  const params = { estado: f.f_estado, q: f.f_q.trim() || undefined, page: pagina, por_pagina: 25 }
  // La clave empieza como la del saldo: registrar un pago la vuelve a pedir.
  const tabla = useQuery({
    queryKey: [c.tipo === 'proveedor' ? 'saldo-proveedor' : 'saldo-cliente', c.id, 'documentos', params],
    queryFn: async () => (await api.get<PaginaSaldo>(c.rutaSaldo, { params })).data,
    placeholderData: (previo) => previo,
  })
  const visibles = tabla.data?.documentos ?? []
  const datosPagina = tabla.data ? { data: visibles, ...(tabla.data.paginacion ?? { current_page: 1, last_page: 1, total: visibles.length }) } : undefined
  // RF-30: el umbral «por vencer» es el de la bandeja (cartera.aviso_dias); no se escribe a mano.
  const avisoDias = useVencimientos().data?.aviso_dias
  const pendiente = tabla.data?.pendiente_filtrado ?? String(visibles.reduce((s, d) => s + Number(d.pendiente), 0))

  return (
    <div className="flujo">
      {hueco && createPortal(
      <BarraFiltros busqueda={{ valor: f.f_q, onCambio: (v) => fijar({ f_q: v }), placeholder: 'Número de documento' }} activos={activos} onLimpiar={limpiar} clase="barra-lista barra-contable">
        <ControlSegmentado<EstadoFactura>
          id={`${c.tipo}-facturas-estado`}
          etiqueta="Estado"
          valor={f.f_estado as EstadoFactura}
          onCambio={(v) => fijar({ f_estado: v })}
          opciones={[{ valor: 'todas', texto: 'Todas' }, { valor: 'vencidas', texto: 'Vencidas' }, { valor: 'por_vencer', texto: 'Por vencer' }]}
        />
      </BarraFiltros>, hueco)}
      {tabla.isError && !tabla.data ? <ErrorCarga onReintentar={() => void tabla.refetch()} /> : !tabla.data ? <p className="vacio">Cargando…</p> : visibles.length === 0 ? (
        <p className="vacio"><VacioFiltros hayFiltros={activos > 0} sinFiltros={`${c.tipo === 'proveedor' ? 'Este proveedor' : 'Este cliente'} no tiene facturas con saldo.`} onLimpiar={limpiar} /></p>
      ) : (
        <div role="region" aria-label="Cuenta contable (desplazable)" tabIndex={0} className="tabla-desplazable tabla-viva llena">
          <table className="documentos-pendientes tabla-documentos" aria-busy={tabla.isFetching}>
            <thead>
              <tr><th>Documento</th><th>Fecha</th><th className="cifra">Valor</th><th className="cifra">Abonado</th><th className="cifra">Pendiente</th><th>Vence</th><th>Estado</th><th className="boton-fila-columna">Acciones</th></tr>
            </thead>
            <tbody>
              {visibles.map((d) => (
                <tr key={d.id}>
                  <td className="col-documento"><CeldaDocumento tipo={d.tipo} numero={d.numero_documento} id={d.id} unidad={c.tipo === 'proveedor' ? 'ingreso' : 'venta'} /></td>
                  <td className="dato-secundario">{fechaCorta(d.fecha)}</td>
                  <td className="cifra dato-secundario">{pesos(d.valor)}</td>
                  <td className="cifra dato-secundario">{pesos(d.abonado)}</td>
                  <td className="cifra dato-pendiente"><strong>{pesos(d.pendiente)}</strong></td>
                  <td className={d.dias_vencido > 0 ? 'fecha-vencida' : undefined}>{d.vence_el ? fechaCorta(d.vence_el) : '—'}</td>
                  <td>
                    <InsigniaEstado variante={varianteVencimiento(d, avisoDias)}>
                      {d.dias_vencido > 0 ? `Vencida · ${d.dias_vencido} d` : !d.vence_el ? 'Sin vencimiento' : d.dias_para_vencer === 0 ? 'Vence hoy' : `Faltan ${d.dias_para_vencer} d`}
                    </InsigniaEstado>
                  </td>
                  <td className="boton-fila-columna">
                    <span className="boton-fila-acciones">
                      <BotonFila variante="ver" cuadrado title={c.tipo === 'proveedor' ? 'Ver factura' : 'Ver venta'} descripcion={`Ver ${nombreDocumento(d)} de ${titular}`} onClick={() => documento.abrir(d.id)} />
                      {c.conPagar && <BotonFila variante="pagar" descripcion={`Pagar ${nombreDocumento(d)} de ${titular}`} onClick={() => setPagando(d)} />}
                    </span>
                  </td>
                </tr>
              ))}
              <tr className="fila-total">
                <td colSpan={4}>{activos > 0 ? 'Pendiente de lo filtrado' : 'Pendiente total'}</td>
                <td className="cifra">{pesos(pendiente)}</td>
                <td colSpan={3} />
              </tr>
            </tbody>
          </table>
        </div>
      )}
      <Paginacion pagina={datosPagina} onCambiar={irA} numeros />
      {pagando && (
        <DialogoMovimiento
          titulo="Registrar pago"
          titular={titular}
          ruta={`/proveedores/${c.id}/pagos`}
          documento={{ id: pagando.id, nombre: nombreDocumento(pagando), valor: pagando.valor, abonado: pagando.abonado, pendiente: pagando.pendiente }}
          onCerrar={() => setPagando(null)}
          onGuardado={() => { setPagando(null); invalidarCartera(qc) }}
        />
      )}
    </div>
  )
}

type EstadoHistorial = 'vigentes' | 'anulados' | 'todos'

/** S-89: historial de pagos o abonos, paginado en el servidor, con filtros en la URL (prefijo h_). */
function HistorialDinero({ config: c, titular, hueco }: { config: ConfigCuenta; titular: string; hueco: HTMLDivElement | null }) {
  const qc = useQueryClient()
  const esAdmin = useAuth().usuario?.rol === 'admin'
  const cuentas = useCuentasPago()
  const porDefecto = rangoAtajo('este_anio')
  const { filtros: f, fijar, pagina, irA, activos, limpiar } = useFiltrosUrl({
    desde: porDefecto.desde, hasta: porDefecto.hasta, estado: 'vigentes', cuenta: '', q: '',
  }, 'h_')
  const [anulando, setAnulando] = useState<MovimientoHistorial | null>(null)
  const params = { desde: f.desde, hasta: f.hasta, estado: f.estado, cuenta_pago_id: f.cuenta || undefined, q: f.q || undefined }

  const { data, isFetching, isError, refetch } = useQuery({
    queryKey: ['historial-dinero', c.rutaHistorial, params, pagina],
    queryFn: async () => (await api.get<PaginaHistorial<MovimientoHistorial>>(c.rutaHistorial, { params: { ...params, page: pagina, por_pagina: 50 } })).data,
    placeholderData: (previo, consultaPrevia) => (consultaPrevia?.queryKey[1] === c.rutaHistorial ? previo : undefined),
  })
  const info = data ? infoPagina(data) : null
  const t = data?.totales
  const nombre = c.tipo === 'proveedor' ? 'pago' : 'abono'
  const aplicado = (m: MovimientoHistorial) => (c.tipo === 'proveedor'
    ? (m.ingreso ? `A ${m.ingreso.tipo === 'factura' ? 'factura' : 'remisión'} ${m.ingreso.numero_documento}` : 'Sin factura')
    : (m.aplicado_a ?? '—'))

  return (
    <div className="flujo">
      {hueco && createPortal(
      <BarraFiltros
        busqueda={{ valor: f.q, onCambio: (q) => fijar({ q }), placeholder: 'Referencia, nota o n.º de documento' }}
        periodo={{ desde: f.desde, hasta: f.hasta, onCambio: (desde, hasta) => fijar({ desde, hasta }) }}
        activos={activos}
        onLimpiar={limpiar}
        clase="barra-lista barra-contable barra-historial"
      >
        <ControlSegmentado<EstadoHistorial>
          id={`${c.tipo}-historial-estado`}
          etiqueta="Estado"
          valor={f.estado as EstadoHistorial}
          onCambio={(estado) => fijar({ estado })}
          opciones={[{ valor: 'vigentes', texto: 'Vigentes' }, { valor: 'anulados', texto: 'Anulados' }, { valor: 'todos', texto: 'Todos' }]}
        />
        <CampoFiltro etiqueta="Cuenta">
          <select value={f.cuenta} onChange={(e) => fijar({ cuenta: e.target.value })}>
            <option value="">Todas las cuentas</option>
            {(cuentas.data ?? []).map((x) => <option key={x.id} value={x.id}>{x.nombre}</option>)}
          </select>
        </CampoFiltro>
      </BarraFiltros>, hueco)}
      {info && <TextoResultados mostrando={data!.data.length} total={info.total} de={`${nombre}s`} />}
      {isError && !data && <ErrorCarga onReintentar={() => void refetch()} />}
      <div role="region" aria-label="Cuenta contable (desplazable)" tabIndex={0} className="tabla-desplazable tabla-viva llena">
        <table aria-busy={isFetching}>
          <thead>
            <tr><th>Fecha</th><th className="cifra">Valor</th><th>Cuenta</th><th>Aplicado a</th><th>Referencia</th><th>Registró</th><th>Estado</th>{esAdmin && <th className="boton-fila-columna boton-fila-icono">Acciones</th>}</tr>
          </thead>
          <tbody>
            {data?.data.map((m) => (
              <tr key={m.id} className={m.anulacion ? 'reversado' : undefined}>
                <td>{fechaCorta(m.fecha)}</td>
                <td className="cifra">{pesos(m.valor)}</td>
                <td>{m.cuenta?.nombre ?? m.medio}</td>
                <td>{aplicado(m)}</td>
                <td>{m.referencia ?? '—'}{m.nota && <small className="bloque">{m.nota}</small>}</td>
                <td>{m.usuario?.name ?? '—'}<small className="bloque">{formatearFechaHora(m.created_at)}</small></td>
                <td>
                  {m.anulacion
                    ? <><span className="chip">Anulado</span><small className="bloque">«{m.anulacion.motivo}» · {m.anulacion.usuario?.name ?? '—'}</small></>
                    : 'Vigente'}
                </td>
                {esAdmin && (
                  <td className="boton-fila-columna boton-fila-icono">
                    {!m.anulacion && (m.puede_anular ?? true) && (
                      <BotonFila variante="anular" soloIcono descripcion={`Anular el ${nombre} de ${pesos(m.valor)} del ${fechaCorta(m.fecha)} de ${titular}`} onClick={() => setAnulando(m)} />
                    )}
                  </td>
                )}
              </tr>
            ))}
            {data && data.data.length === 0 && (
              <tr><td colSpan={esAdmin ? 8 : 7} className="vacio">
                <VacioFiltros hayFiltros={activos > 0} sinFiltros={`Todavía no hay ${nombre}s.`} onLimpiar={limpiar} />
              </td></tr>
            )}
            {data && data.data.length > 0 && t && (
              <tr className="fila-total">
                <td>{activos > 0 ? 'Vigente filtrado' : 'Total vigente'} ({t.cantidad})</td>
                <td className="cifra">{pesos(t.vigente)}</td>
                <td colSpan={esAdmin ? 6 : 5}>{t.cantidad_anulados > 0 ? `Anulados aparte: ${t.cantidad_anulados} por ${pesos(t.anulado)}` : ''}</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <Paginacion pagina={data} onCambiar={irA} />

      {anulando && (
        <DialogoAnular
          titulo={`Anular ${nombre}`}
          descripcion={`${nombre === 'pago' ? 'Pago' : 'Abono'} de ${pesos(anulando.valor)} del ${fechaCorta(anulando.fecha)}`}
          ruta={c.rutaAnular(anulando.id)}
          onCerrar={() => setAnulando(null)}
          onHecho={() => { setAnulando(null); invalidarCartera(qc) }}
        />
      )}
    </div>
  )
}
