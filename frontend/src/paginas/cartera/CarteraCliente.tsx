import { useEffect, useRef, useState } from 'react'
import { useLocation, useParams, useSearchParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { api, mensajeError } from '../../api/cliente'
import { type EstadoCuenta, type DetalleCartera, type EstadoFiltroVenta, type MovimientoCuenta, type VentaCartera } from '../../api/tipos'
import { useAuth } from '../../auth/AuthProvider'
import { useDebounce } from '../../hooks/useDebounce'
import BotonFila from '../../componentes/BotonFila'
import ModalDocumento from '../../componentes/documentos/ModalDocumento'
import { useDocumentoUrl } from '../../componentes/documentos/useDocumentoUrl'
import Icono from '../../componentes/Icono'
import EncabezadoDetalle from '../../componentes/EncabezadoDetalle'
import InsigniaEstado, { type VarianteInsignia } from '../../componentes/InsigniaEstado'
import Paginacion from '../../componentes/Paginacion'
import CeldaDocumento from '../../componentes/cartera/CeldaDocumento'
import CeldaMovimiento, { CifraMovimiento } from '../../componentes/cartera/CeldaMovimiento'
import ResumenCuenta from '../../componentes/cartera/ResumenCuenta'
import ControlSegmentado from '../../componentes/ControlSegmentado'
import FiltroPeriodo, { type ValorPeriodo } from '../../componentes/FiltroPeriodo'
import BarraAntiguedad from '../../componentes/cartera/BarraAntiguedad'
import DialogoRegistrarAbono from '../../componentes/cartera/DialogoRegistrarAbono'
import DialogoAplicarSaldoFavor from '../../componentes/cartera/DialogoAplicarSaldoFavor'
import DialogoAnularAbono from '../../componentes/cartera/DialogoAnularAbono'
import { pesos } from '../../componentes/numeros'
import { fechaCorta } from '../../componentes/fechas'
import { nombreVenta, textoSaldo } from '../../utilidades/cartera'
import { errorRango, esPeriodo, hoyEnBogota, rangoDe } from '../../utilidades/periodos'
import { Alerta } from '../../componentes/CentroAlertas'
import '../mostrador/movil.css'

type Seccion = 'ventas' | 'cuenta'

/** S-30: estados calculados con el pendiente FIFO de todas las ventas del cliente. */
const ESTADOS: { valor: EstadoFiltroVenta; texto: string }[] = [
  { valor: 'todas', texto: 'Todas' },
  { valor: 'pendientes', texto: 'Con pendiente' },
  { valor: 'vencidas', texto: 'Vencidas' },
  { valor: 'pagadas', texto: 'Pagadas' },
]

const SECCIONES: { valor: Seccion; texto: string }[] = [
  { valor: 'ventas', texto: 'Ventas a crédito' },
  { valor: 'cuenta', texto: 'Estado de cuenta' },
]

/** Insignia de estado de una venta: el texto dice el estado, el color solo lo refuerza. */
const VARIANTE_ESTADO: Record<VentaCartera['estado'], VarianteInsignia> = { al_dia: 'al-dia', por_vencer: 'por-vencer', vencida: 'vencida' }

/**
 * RF-18 (S-30): cartera de un cliente. Ventas a crédito con el abono aplicado (FIFO), pendiente y
 * estado; estado de cuenta con saldo acumulado. Registrar abono (mostrador y admin) y anular abono
 * (solo admin). Solo en pantalla.
 */
export default function CarteraCliente() {
  const { clienteId } = useParams()
  const id = Number(clienteId)
  const qc = useQueryClient()
  const { usuario } = useAuth()
  const esAdmin = usuario?.rol === 'admin'
  // S-124: «Ver» abre la venta en solo consulta, sin salir de la cuenta del cliente.
  const documento = useDocumentoUrl()
  /** S-32: abierto con o sin una venta elegida ("Abonar" desde la fila). */
  const [abonando, setAbonando] = useState<{ venta?: VentaCartera } | null>(null)
  /** Botón que abrió la modal de abono: recupera el foco al cerrarla. */
  const disparadorAbono = useRef<HTMLButtonElement | null>(null)
  const [anulando, setAnulando] = useState<MovimientoCuenta | null>(null)
  /** S-140: aplicar el saldo a favor a facturas. */
  const [aplicandoFavor, setAplicandoFavor] = useState(false)
  const [aviso, setAviso] = useState<string | null>(null)
  const botonAbono = useRef<HTMLButtonElement>(null)

  // Encabezado y lista completa: sin filtros, así el saldo, el vencido y la antigüedad nunca cambian
  // al filtrar (S-30).
  const detalle = useQuery({
    queryKey: ['cartera-cliente', id],
    queryFn: async () => (await api.get<DetalleCartera>(`/clientes/${id}/cartera`)).data,
    enabled: Number.isFinite(id),
  })

  // Filtros de "Ventas a crédito" en la URL (?q=&estado=&periodo=; desde/hasta si es personalizado)
  // para que recargar o compartir el enlace conserve la vista.
  const [params, setParams] = useSearchParams()
  // S-124: sección, período y página del estado de cuenta, también en la URL (?vista=cuenta&ec_periodo=&ec_pagina=).
  const seccion: Seccion = params.get('vista') === 'cuenta' ? 'cuenta' : 'ventas'
  const crudoPeriodoCuenta = params.get('ec_periodo')
  const periodo: ValorPeriodo = {
    periodo: esPeriodo(crudoPeriodoCuenta) ? crudoPeriodoCuenta : 'todo',
    desde: params.get('ec_desde') ?? '',
    hasta: params.get('ec_hasta') ?? '',
  }
  const paginaCuenta = Math.max(1, Number(params.get('ec_pagina') ?? 1) || 1)
  // Aparte de `cambiarParams`: nada de aquí mueve la página de las ventas.
  const fijarParams = (cambios: Record<string, string | null>) => setParams((actual) => {
    const siguiente = new URLSearchParams(actual)
    for (const [k, v] of Object.entries(cambios)) {
      if (v) siguiente.set(k, v)
      else siguiente.delete(k)
    }
    return siguiente
  }, { replace: true })
  const setSeccion = (s: Seccion) => fijarParams({ vista: s === 'cuenta' ? 'cuenta' : null })
  const setPeriodo = (v: ValorPeriodo) => fijarParams({
    ec_periodo: v.periodo === 'todo' ? null : v.periodo,
    ec_desde: v.periodo === 'personalizado' && v.desde ? v.desde : null,
    ec_hasta: v.periodo === 'personalizado' && v.hasta ? v.hasta : null,
    ec_pagina: null,
  })
  // Filtros de la lista de Cartera de la que se vino (q, saldo, vencidos, corte, desde, hasta).
  const origen = useLocation().state as { lista?: string } | null
  const listaOrigen = typeof origen?.lista === 'string' ? origen.lista : ''
  const [q, setQ] = useState(() => params.get('q') ?? '')
  const termino = useDebounce(q.trim())
  const crudoEstado = params.get('estado')
  const estado: EstadoFiltroVenta = ESTADOS.some((e) => e.valor === crudoEstado) ? crudoEstado as EstadoFiltroVenta : 'todas'
  const crudoPeriodo = params.get('periodo')
  const periodoVentas: ValorPeriodo = {
    periodo: esPeriodo(crudoPeriodo) ? crudoPeriodo : 'todo',
    desde: params.get('desde') ?? '',
    hasta: params.get('hasta') ?? '',
  }
  const rangoVentas = rangoDe(periodoVentas.periodo, hoyEnBogota(), periodoVentas)
  const errorFechasVentas = errorRango(rangoVentas)
  const hayFiltros = termino !== '' || estado !== 'todas' || periodoVentas.periodo !== 'todo'
  const pagina = Math.max(1, Number(params.get('page') ?? 1) || 1)

  const cambiarParams = (cambios: Record<string, string | null>) => setParams((actual) => {
    const siguiente = new URLSearchParams(actual)
    // Cambiar un filtro o la búsqueda vuelve a la primera página.
    if (!('page' in cambios)) siguiente.delete('page')
    for (const [k, v] of Object.entries(cambios)) {
      if (v) siguiente.set(k, v)
      else siguiente.delete(k)
    }
    return siguiente
  }, { replace: true })

  useEffect(() => {
    if ((params.get('q') ?? '') !== termino) cambiarParams({ q: termino || null })
    // Solo cuando cambia el término ya demorado.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [termino])

  const cambiarPeriodoVentas = (v: ValorPeriodo) => cambiarParams({
    periodo: v.periodo === 'todo' ? null : v.periodo,
    desde: v.periodo === 'personalizado' && v.desde ? v.desde : null,
    hasta: v.periodo === 'personalizado' && v.hasta ? v.hasta : null,
  })
  const limpiarFiltros = () => {
    setQ('')
    cambiarParams({ q: null, estado: null, periodo: null, desde: null, hasta: null })
  }

  // La tabla pide su página al servidor (con los filtros); el encabezado queda quieto.
  const tabla = useQuery({
    queryKey: ['cartera-cliente', id, 'ventas', termino, estado, rangoVentas.desde, rangoVentas.hasta, pagina],
    queryFn: async () => (await api.get<DetalleCartera>(`/clientes/${id}/cartera`, {
      params: {
        busqueda: termino || undefined,
        estado: estado === 'todas' ? undefined : estado,
        desde: rangoVentas.desde ?? undefined,
        hasta: rangoVentas.hasta ?? undefined,
        page: pagina,
        por_pagina: 25,
      },
    })).data,
    enabled: Number.isFinite(id) && errorFechasVentas === null,
    placeholderData: (previo) => previo,
  })

  const rango = rangoDe(periodo.periodo, hoyEnBogota(), periodo)
  const errorFechas = errorRango(rango)
  const cuenta = useQuery({
    queryKey: ['cartera-cliente', id, 'cuenta', rango.desde, rango.hasta, paginaCuenta],
    queryFn: async () => (await api.get<EstadoCuenta>(`/clientes/${id}/estado-cuenta`, { params: { desde: rango.desde ?? undefined, hasta: rango.hasta ?? undefined, page: paginaCuenta, por_pagina: 25 } })).data,
    enabled: Number.isFinite(id) && seccion === 'cuenta' && errorFechas === null,
    placeholderData: (previo) => previo,
  })

  // Al cerrar la modal de abono el foco vuelve al botón que la abrió (el de la fila o el del encabezado).
  // Si ese botón ya no existe (la venta quedó saldada), vuelve a "Registrar abono".
  const cerrarAbono = () => {
    setAbonando(null)
    setTimeout(() => {
      const b = disparadorAbono.current
      ;(b && b.isConnected ? b : botonAbono.current)?.focus()
    }, 0)
  }

  const refrescar = () => {
    qc.invalidateQueries({ queryKey: ['cartera-cliente', id] })
    qc.invalidateQueries({ queryKey: ['cartera'] })
  }

  if (detalle.isError) return <div className="aviso error">{mensajeError(detalle.error)}</div>
  if (!detalle.data) return <div className="panel">Cargando…</div>

  const { resumen, ventas_total: totalVentas } = detalle.data
  const ventas = tabla.data?.ventas ?? []
  const cargandoVentas = errorFechasVentas === null && !tabla.isError && (tabla.isFetching || !tabla.data)
  const datosPagina = tabla.data ? { data: ventas, ...(tabla.data.paginacion ?? { current_page: 1, last_page: 1, total: ventas.length }) } : undefined
  const c = resumen.cliente
  if (!c) return <div className="aviso error">Cliente no encontrado.</div>
  // S-79: todo abono va a una venta con pendiente (de todas las del cliente, no solo las filtradas).
  const conSaldo = detalle.data.ventas.some((v) => Number(v.pendiente) > 0)
  const motivoSinAbono = !c.activo ? 'Cliente inactivo' : !conSaldo ? 'Este cliente no tiene facturas con saldo.' : undefined
  // S-140: saldo a favor por aplicar (recibos con excedente).
  const aFavor = Number(resumen.a_favor_disponible ?? 0)
  const selectorSeccion = <ControlSegmentado id="cartera-seccion" etiqueta="Sección" opciones={SECCIONES} valor={seccion} onCambio={setSeccion} />

  return (
    <div className="pila pagina-tabla-fija detalle-cuenta">
      <EncabezadoDetalle
        alternativa={`/cartera${listaOrigen}`}
        destino="Cartera"
        icono="persona"
        titulo={c.nombre}
        insignia={!c.activo && <span className="chip inactiva">Inactivo</span>}
        detalle={[c.documento && `Doc. ${c.documento}`, c.telefono && `Tel. ${c.telefono}`, `Plazo ${c.plazo_dias} días`].filter(Boolean).join(' · ')}
      >
        {aFavor > 0 && (
          <>
            <span className="chip saldo-favor">A favor {pesos(aFavor)}</span>
            <button type="button" className="secundario" disabled={!c.activo || !conSaldo} title={!conSaldo ? 'Este cliente no tiene facturas con saldo.' : undefined} onClick={() => { setAviso(null); setAplicandoFavor(true) }}>Aplicar saldo a favor</button>
          </>
        )}
        {motivoSinAbono && <small id="abono-no-disponible" className="ayuda">{motivoSinAbono}</small>}
        <button
          ref={botonAbono}
          type="button"
          className="primario"
          disabled={motivoSinAbono !== undefined}
          title={motivoSinAbono}
          aria-describedby={motivoSinAbono ? 'abono-no-disponible' : undefined}
          onClick={(e) => { disparadorAbono.current = e.currentTarget; setAviso(null); setAbonando({}) }}
        >
          Registrar abono
        </button>
      </EncabezadoDetalle>

      <ResumenCuenta
        clave="cartera-cliente-resumen"
        saldo={resumen.saldo}
        pieSaldo={`Ventas ${pesos(resumen.ventas)} · abonos ${pesos(resumen.abonado)}`}
        vencido={resumen.vencido}
        vencidaDesde={resumen.vencida_desde}
        proximo={resumen.proximo_vencimiento}
        cuarta={{ etiqueta: 'Ventas a crédito', valor: totalVentas }}
      />

      {aviso && <Alerta tono="ok">{aviso}</Alerta>}

      <section className="tarjeta-pagina tarjeta-tabla">
        <BarraAntiguedad valores={resumen.antiguedad} cajas />

        {seccion === 'ventas' ? (
          totalVentas === 0 ? (
          <>
            <div className="fila-seccion fila-detalle">{selectorSeccion}</div>
            <p className="vacio vacio-recuadro">Este cliente no tiene ventas a crédito cerradas.</p>
          </>
          ) : (
          <>
            <div className="fila-seccion fila-detalle">
            {selectorSeccion}
            <div className="formulario en-linea fila-seccion-filtros filtros-ventas-cartera" role="search">
              <div className="campo-buscar">
                <span className="etiqueta-campo" aria-hidden>Buscar</span>
                <label className="busca">
                  <Icono nombre="buscar" />
                  <input placeholder="N.º de factura o remisión" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Buscar por número de venta o factura de Contapyme" />
                </label>
              </div>
              <label>Estado
                <select value={estado} onChange={(e) => cambiarParams({ estado: e.target.value === 'todas' ? null : e.target.value })}>
                  {ESTADOS.map((e) => <option key={e.valor} value={e.valor}>{e.texto}</option>)}
                </select>
              </label>
              <FiltroPeriodo id="ventas-periodo" valor={periodoVentas} onCambio={cambiarPeriodoVentas} />
              {/* Siempre ocupa su lugar: la fila no se mueve al aparecer «Limpiar». */}
              <span className="limpiar-reserva">
                <button type="button" className="ghost-limpiar" aria-label="Limpiar los filtros" hidden={!hayFiltros} onClick={limpiarFiltros}>
                  <Icono nombre="filtro-limpiar" /><span>Limpiar</span>
                </button>
              </span>
            </div>
            </div>
            {errorFechasVentas ? <p className="vacio vacio-recuadro">Corrija el rango de fechas.</p> : tabla.isError ? <div className="aviso error">{mensajeError(tabla.error)}</div> : ventas.length === 0 ? (
              cargandoVentas ? <p className="vacio vacio-recuadro">Cargando…</p> : (
                <div className="vacio vacio-con-accion">
                  <p>Ninguna venta coincide con esos filtros.</p>
                  <button type="button" className="secundario boton-44" onClick={limpiarFiltros}>Limpiar filtros</button>
                </div>
              )
            ) : (
            <div role="region" aria-label="Cuenta del cliente (desplazable)" tabIndex={0} className="tabla-desplazable tabla-viva llena">
            <table className={cargandoVentas ? 'tabla-apilable tabla-cartera-ventas tabla-documentos actualizando' : 'tabla-apilable tabla-cartera-ventas tabla-documentos'}>
              <caption className="solo-lector">Ventas a crédito, de la más antigua a la más reciente; los abonos se aplican en ese orden</caption>
              <thead><tr><th>Documento</th><th>Cierre</th><th className="col-numero" title="Total neto de reversos, con IVA incluido">Total (IVA incl.)</th><th className="col-numero">Aplicado</th><th className="col-numero">Pendiente</th><th>Vence</th><th>Estado</th><th className="boton-fila-columna boton-fila-doble">Acciones</th></tr></thead>
              <tbody>
                {ventas.map((v) => (
                  <tr key={v.id}>
                    <td data-etiqueta="Documento"><CeldaDocumento tipo={v.tipo_documento ?? (v.factura_contapyme ? 'factura' : null)} numero={v.factura_contapyme} id={v.id} /></td>
                    <td data-etiqueta="Cierre" className="dato-secundario">{fechaCorta(v.cerrada_at)}</td>
                    <td data-etiqueta="Total" title="Total neto de reversos, con IVA incluido" className="col-numero dato-secundario">{pesos(v.total)}</td>
                    <td data-etiqueta="Aplicado" className="col-numero dato-secundario">
                      {pesos(v.aplicado)}
                      {Number(v.aplicado_dirigido) > 0 && <small className="bloque desglose-dirigido">{pesos(v.aplicado_dirigido)} dirigido</small>}
                    </td>
                    <td data-etiqueta="Pendiente" className="col-numero dato-pendiente"><strong>{pesos(v.pendiente)}</strong></td>
                    <td data-etiqueta="Vence" className={v.estado === 'vencida' ? 'fecha-vencida' : undefined}>{v.vence_el ? fechaCorta(v.vence_el) : '—'}</td>
                    <td data-etiqueta="Estado"><InsigniaEstado variante={VARIANTE_ESTADO[v.estado]}>{v.estado_texto}</InsigniaEstado></td>
                    <td className="celda-accion boton-fila-columna boton-fila-doble">
                      <span className="boton-fila-acciones">
                        <BotonFila variante="ver" cuadrado title="Ver venta" onClick={() => documento.abrir(v.id)} descripcion={`Ver la venta ${nombreVenta(v)}`} />
                        {Number(v.pendiente) > 0 && c.activo && (
                          <BotonFila
                            variante="pagar"
                            etiqueta="Abonar"
                            descripcion={`Abonar a la venta ${nombreVenta(v)}`}
                            onClick={(e) => { disparadorAbono.current = e.currentTarget; setAviso(null); setAbonando({ venta: v }) }}
                          />
                        )}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
            )}
            {!errorFechasVentas && !tabla.isError && <Paginacion pagina={datosPagina} onCambiar={(n) => cambiarParams({ page: n <= 1 ? null : String(n) })} numeros />}
          </>
          )
        ) : (
          <>
            <div className="fila-seccion fila-detalle">
              {selectorSeccion}
              <div className="formulario en-linea fila-seccion-filtros filtros-ventas-cartera" role="search">
                <FiltroPeriodo id="cuenta-periodo" valor={periodo} onCambio={setPeriodo} />
              </div>
            </div>
            {errorFechas ? <p className="vacio vacio-recuadro">Corrija el rango de fechas.</p> : cuenta.isError ? <div className="aviso error">{mensajeError(cuenta.error)}</div> : !cuenta.data ? <p className="vacio vacio-recuadro">Cargando…</p> : (
              <div key={cuenta.data.paginacion?.current_page} role="region" aria-label="Cuenta del cliente (desplazable)" tabIndex={0} className="tabla-desplazable tabla-viva llena">
              <table className={cuenta.isFetching ? 'tabla-apilable tabla-cuenta tabla-estado actualizando' : 'tabla-apilable tabla-cuenta tabla-estado'}>
                <caption className="solo-lector">Estado de cuenta en orden de fecha con saldo acumulado</caption>
                <thead><tr><th>Fecha</th><th>Movimiento</th><th className="col-numero" title="Ventas por su total con IVA incluido">Cargo (IVA incl.)</th><th className="col-numero">Abono</th><th className="col-numero">Saldo</th><th className="boton-fila-columna boton-fila-icono">Acciones</th></tr></thead>
                <tbody>
                  {(rango.desde !== null) && (cuenta.data.paginacion?.current_page ?? 1) === 1 && (
                    <tr className="fila-saldo-inicial">
                      <td data-etiqueta="Fecha">{rango.desde ? fechaCorta(rango.desde) : ''}</td>
                      <td data-etiqueta="Movimiento">Saldo anterior</td>
                      <td className="col-numero mov-atenuado">—</td><td className="col-numero mov-atenuado">—</td>
                      <td data-etiqueta="Saldo" className="col-numero mov-saldo"><strong>{textoSaldo(cuenta.data.saldo_inicial)}</strong></td>
                      <td />
                    </tr>
                  )}
                  {cuenta.data.movimientos.length === 0 && <tr><td colSpan={6} className="vacio">Sin movimientos en este período.</td></tr>}
                  {cuenta.data.movimientos.map((m) => (
                    <tr key={`${m.tipo}-${m.venta_id ?? ''}-${m.reverso_id ?? ''}-${m.abono_id ?? ''}`} className={m.anulado ? 'movimiento-anulado' : undefined}>
                      <td data-etiqueta="Fecha">{fechaCorta(m.dia)}</td>
                      <td data-etiqueta="Movimiento"><CeldaMovimiento m={m} /></td>
                      <td data-etiqueta="Cargo" className="col-numero"><CifraMovimiento valor={m.cargo} /></td>
                      <td data-etiqueta="Abono" className="col-numero"><CifraMovimiento valor={m.abono} abono tachado={m.anulado} /></td>
                      <td data-etiqueta="Saldo" className="col-numero mov-saldo"><strong>{textoSaldo(m.saldo)}</strong></td>
                      <td className="celda-accion boton-fila-columna boton-fila-doble">
                        {m.venta_id ? (
                          <BotonFila variante="ver" cuadrado title="Ver venta" onClick={() => documento.abrir(m.venta_id!)} descripcion={`Ver la venta #${m.venta_id}`} />
                        ) : null}
                        <AccionAnularAbono m={m} cajaCerrada={!!cuenta.data?.caja_hoy_cerrada} esAdmin={esAdmin} onAnular={() => { setAviso(null); setAnulando(m) }} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              </div>
            )}
            {!errorFechas && !cuenta.isError && cuenta.data && (
              <Paginacion
                pagina={{ data: cuenta.data.movimientos, ...(cuenta.data.paginacion ?? { current_page: 1, last_page: 1, total: cuenta.data.movimientos.length }) }}
                onCambiar={(n) => fijarParams({ ec_pagina: n <= 1 ? null : String(n) })}
                numeros
                de="movimiento"
              />
            )}
          </>
        )}
      </section>

      {documento.id !== null && <ModalDocumento clase="venta" id={documento.id} onCerrar={documento.cerrar} />}
      {abonando && (
        <DialogoRegistrarAbono
          cliente={c}
          saldo={resumen.saldo}
          onCerrar={cerrarAbono}
          onGuardado={(recibo, nuevo) => {
            // Saldo y antigüedad nuevos al instante; las listas se refrescan en segundo plano.
            qc.setQueryData<DetalleCartera>(['cartera-cliente', id], (d) => (d ? { ...d, resumen: nuevo } : d))
            refrescar()
            qc.invalidateQueries({ queryKey: ['caja'] })
            const favor = recibo.aplicaciones.filter((a) => a.saldo_a_favor).reduce((s, a) => s + Number(a.valor), 0)
            const facturas = recibo.aplicaciones.filter((a) => !a.saldo_a_favor).length
            setAviso(`Abono de ${pesos(recibo.valor)} registrado${facturas > 0 ? ` a ${facturas} ${facturas === 1 ? 'factura' : 'facturas'}` : ''}${favor > 0 ? `; ${pesos(favor)} quedan como saldo a favor` : ''}. Saldo: ${textoSaldo(nuevo.saldo)}.`)
            cerrarAbono()
          }}
        />
      )}
      {aplicandoFavor && (
        <DialogoAplicarSaldoFavor
          cliente={c}
          disponible={String(aFavor)}
          onCerrar={() => setAplicandoFavor(false)}
          onGuardado={(nuevo) => {
            qc.setQueryData<DetalleCartera>(['cartera-cliente', id], (d) => (d ? { ...d, resumen: nuevo } : d))
            refrescar()
            setAviso(`Saldo a favor aplicado. Saldo: ${textoSaldo(nuevo.saldo)}.`)
            setAplicandoFavor(false)
          }}
        />
      )}
      {anulando?.abono_id && (
        <DialogoAnularAbono
          reciboId={anulando.recibo_id ?? undefined}
          abono={{ id: anulando.abono_id, fecha: anulando.dia, valor: anulando.abono, medio: anulando.medio ?? 'otro', referencia: anulando.referencia, aplicadoA: anulando.aplicado_a }}
          cliente={c.nombre}
          saldoActual={resumen.saldo}
          onCerrar={() => setAnulando(null)}
          onAnulado={(nuevo) => {
            qc.setQueryData<DetalleCartera>(['cartera-cliente', id], (d) => (d ? { ...d, resumen: nuevo } : d))
            refrescar()
            // S-104: la anulación resta en la caja de hoy.
            qc.invalidateQueries({ queryKey: ['caja'] })
            setAviso(`Abono anulado. Saldo: ${textoSaldo(nuevo.saldo)}.`)
            setAnulando(null)
          }}
        />
      )}
    </div>
  )
}

/**
 * S-104: «Anular» de un abono del estado de cuenta. La regla la decide el servidor (`puede_anular`);
 * aquí solo se muestra: deshabilitado con la caja de hoy cerrada; para el mostrador, un abono de otro
 * día dice que lo anula el administrador.
 */
export function AccionAnularAbono({ m, cajaCerrada, esAdmin, onAnular }: { m: MovimientoCuenta; cajaCerrada: boolean; esAdmin: boolean; onAnular: () => void }) {
  if (m.tipo !== 'abono' || m.anulado) return null
  if (!m.puede_anular) {
    return esAdmin ? null : <small className="ayuda anular-no-disponible" title="Los abonos de días anteriores los anula el administrador.">Solo el administrador puede anularlo</small>
  }
  if (cajaCerrada) {
    return (
      <span className="anular-no-disponible" title="La caja de hoy está cerrada: no se anulan abonos.">
        <BotonFila variante="anular" soloIcono disabled descripcion={`Anular el abono de ${pesos(m.abono)}: la caja de hoy está cerrada`} />
        <small className="ayuda">La caja de hoy está cerrada</small>
      </span>
    )
  }
  return <BotonFila variante="anular" soloIcono descripcion={`Anular el abono de ${pesos(m.abono)} del ${fechaCorta(m.dia)}`} onClick={onAnular} />
}

