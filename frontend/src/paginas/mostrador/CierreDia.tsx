import { useEffect, useState, type KeyboardEvent } from 'react'
import { createPortal } from 'react-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Navigate, useSearchParams } from 'react-router-dom'
import { api, mensajeError } from '../../api/cliente'
import { type Abono, type CierreCaja, type DiaCaja, type MovimientoCaja, type MovimientoEmpleadoDia, type RecaudoDocumento, type ResumenCaja } from '../../api/tipos'
import { useAuth } from '../../auth/AuthProvider'
import { useAviso } from '../../componentes/Avisos'
import { Alerta } from '../../componentes/CentroAlertas'
import { DialogoAnular } from '../../componentes/Cartera'
import Dialogo from '../../componentes/Dialogo'
import Icono from '../../componentes/Icono'
import { pesos } from '../../componentes/numeros'
import { AYUDA_ANULAR_RECAUDO, ayudaAnularMovimiento } from './textosAnulacion'
import { hoyEnBogota } from '../../utilidades/periodos'
import { formatearFecha, formatearFechaHora } from '../../utilidades/fechas'
import { RUTA_CAJA_ADMIN } from '../../rutas'
import { ResumenPorCuenta, DesgloseEfectivo } from './cierre/ResumenCaja'
import { ListaMovimientos } from './cierre/ListaMovimientos'
import DialogoRecaudoHenry from '../../componentes/caja/DialogoRecaudoHenry'
import DialogoAnularAbono from '../../componentes/cartera/DialogoAnularAbono'
import { CierreGuardado, FormularioCierre } from './cierre/FormularioCierre'
import { DialogoRecaudo } from './cierre/DialogoRecaudo'
import { DialogoMovimiento } from './cierre/DialogoMovimiento'
import { DialogoEmpleados } from './cierre/DialogoEmpleados'
import { IngresoRapido } from './cierre/IngresoRapido'
import { CuadreVentas } from './cierre/ResultadoDia'
import { metaDelDia } from './cierre/calculoVentas'
import ResumenCompacto, { type IndicadorResumen } from '../../componentes/ResumenCompacto'
import ErrorCarga from '../../componentes/ErrorCarga'
import './cierre/caja.css'

// Los demás módulos y las pruebas siguen importando estas piezas desde CierreDia.
export { DesgloseEfectivo, FormularioCierre }

/**
 * RF-25 / RF-26 (S-49 a S-54): caja del día del mostrador. Registra movimientos, los anula con motivo
 * y cierra el día con el efectivo contado. El admin la ve en modo consulta dentro de su página Caja
 * (pestaña Día, con "Reabrir"), junto al cuadre mensual. Todo en pantalla: no se exporta ni se imprime.
 */
export default function CierreDia() {
  const { usuario } = useAuth()
  if (usuario?.rol === 'admin') return <Navigate to={RUTA_CAJA_ADMIN} replace />

  return <VistaDia soloConsulta={false} titulo="Caja del día" pantalla />
}

/**
 * El día de caja; con soloConsulta (admin) no hay escritura salvo "Reabrir" un cierre.
 * Distribución (solo presentación): encabezado en una fila con fecha, estado y apertura; franja de
 * tres tarjetas; los movimientos ocupan el ancho y el efectivo esperado se abre en una tarjeta.
 * Con `pantalla` (mostrador) la vista ocupa el alto útil de la
 * ventana y cada columna desplaza su propio contenido: en escritorio no hay scroll de página.
 */
export function VistaDia({ soloConsulta, titulo, pantalla = false, ranuraEncabezado }: { soloConsulta: boolean; titulo?: string; pantalla?: boolean; ranuraEncabezado?: HTMLElement | null }) {
  const { usuario } = useAuth()
  const hoy = hoyEnBogota()
  const [params, setParams] = useSearchParams()
  const fechaParam = params.get('fecha')
  const fecha = fechaParam && /^\d{4}-\d{2}-\d{2}$/.test(fechaParam) && fechaParam <= hoy ? fechaParam : hoy
  const qc = useQueryClient()
  const avisos = useAviso()
  const [agregando, setAgregando] = useState(false)
  const [anulando, setAnulando] = useState<MovimientoCaja | null>(null)
  const [recaudando, setRecaudando] = useState(false)
  const [conEmpleados, setConEmpleados] = useState(false)
  const [anulandoRecaudo, setAnulandoRecaudo] = useState<RecaudoDocumento | null>(null)
  /** S-105: «Recaudo de cartera Henry» (abono real de un cliente) y la anulación de uno de esos abonos. */
  const [abonandoHenry, setAbonandoHenry] = useState(false)
  const [anulandoAbono, setAnulandoAbono] = useState<Abono | null>(null)
  const [reabriendo, setReabriendo] = useState<CierreCaja | null>(null)
  const [cuadreAbierto, setCuadreAbierto] = useState(false)

  const dia = useQuery({
    queryKey: ['caja', 'dia', fecha],
    queryFn: async () => (await api.get<DiaCaja>(`/caja/dias/${fecha}`)).data,
  })
  const refrescar = () => qc.invalidateQueries({ queryKey: ['caja'] })
  const d = dia.data
  const r = d?.resumen
  const cerrado = !!d?.cierre
  const puedeEscribir = !soloConsulta && !!d && !cerrado
  // S-157 (cambia S-54): desde la vigencia el admin también captura los movimientos del cuadre (los recaudos y empleados siguen siendo del mostrador).
  const puedeCapturar = !!d && !cerrado && (!soloConsulta || (usuario?.rol === 'admin' && r?.cuadre_por_registro === true))
  // RF-26 (S-157): «+ Registrar ingreso» abre el ingreso de mostrador (solo cuentas que no son efectivo) en una modal.
  const [registrandoIngreso, setRegistrandoIngreso] = useState(false)
  // S-163: efectivo contado que se está escribiendo (solo pantalla); recalcula «Total ingreso del día» y el faltante.
  const [contadoEscrito, setContadoEscrito] = useState<number | null>(null)
  useEffect(() => { setContadoEscrito(null) }, [fecha])
  const meta = r ? metaDelDia(r, contadoEscrito) : { total: 0, faltante: 0, sobre: 0, pendiente: false, pie: '' }
  const puedeIngreso = puedeCapturar && !!d && !!r && r.cuadre_por_registro === true && fecha === d.hoy
  // S-157 (cambia S-54): el admin también registra el cierre/arqueo; reabrirlo sigue siendo solo suyo.
  const puedeCerrar = !!d && !cerrado && (!soloConsulta || usuario?.rol === 'admin')
  // S-157: con el cuadre por registro las ventas abiertas solo avisan (se descargan después, en ratos libres); sin él, bloquean el cierre.
  const ventasBloquean = !!d && r?.cuadre_por_registro !== true && d.ventas_abiertas.length > 0
  // Las cifras clave en UNA fila (sin abrir nada). La fila se puede ocultar y el navegador recuerda la elección.
  const indicadores: IndicadorResumen[] = !r ? [] : [
    { etiqueta: 'Total ingreso del día', valor: pesos(meta.total), subtitulo: meta.pie, tono: 'azul', icono: 'panel', principal: true },
    {
      etiqueta: meta.pendiente || meta.faltante > 0 ? 'Faltante para la meta' : 'Sobre la meta',
      valor: meta.pendiente ? '—' : pesos(meta.faltante > 0 ? meta.faltante : meta.sobre),
      tono: !meta.pendiente && meta.faltante <= 0 ? 'verde' : 'azul',
      icono: !meta.pendiente && meta.faltante <= 0 ? 'check' : 'objetivo',
    },
    r.cuadre_por_registro && r.cuadre_dia
      ? { etiqueta: 'Gastos del día', valor: pesos(r.cuadre_dia.gastos), subtitulo: `en efectivo ${pesos(r.cuadre_dia.gastos)} / otras cuentas ${pesos(0)}`, tono: 'azul', icono: 'recibo' }
      : {
        etiqueta: 'Efectivo esperado',
        valor: r.efectivo_esperado !== null ? pesos(r.efectivo_esperado) : '—',
        subtitulo: r.apertura ? `Apertura ${pesos(r.apertura.valor)} + neto ${pesos(r.efectivo_neto_dia)}` : `Neto ${pesos(r.efectivo_neto_dia)}`,
        tono: 'verde',
        icono: 'billetera',
      },
    ...(r.apertura ? [{ etiqueta: 'Apertura', valor: pesos(r.apertura.valor), subtitulo: r.apertura.origen === 'base' ? 'base fija' : undefined, tono: 'azul' as const, icono: 'caja-diaria' as const }] : []),
  ]
  const encabezado = (
      <header className="caja-encabezado">
        {titulo && <h1>{titulo}</h1>}
        <label className="caja-encabezado-fecha">
          <span className="solo-lector">Día</span>
          <input
            type="date"
            max={hoy}
            value={fecha}
            onChange={(e) => {
              setParams((p) => {
                const n = new URLSearchParams(p)
                if (!e.target.value || e.target.value === hoy) n.delete('fecha'); else n.set('fecha', e.target.value)
                return n
              }, { replace: true })
            }}
          />
        </label>
        {d && (cerrado
          ? <span className="chip cerrada" title={`Por ${d.cierre!.usuario?.name ?? '—'}, ${formatearFechaHora(d.cierre!.cerrado_at)}`}>Cerrado</span>
          : <span className="chip abierta">Sin cerrar</span>)}
        {/* Acciones en la misma línea del título: «Registrar gasto» (principal) y «Registrar ingreso» siempre a la vista. */}
        {d && r && (
          <div className="caja-encabezado-acciones">
            <button type="button" className="secundario caja-boton-cuadre" onClick={() => setCuadreAbierto(true)} title={cerrado ? 'Día cerrado. Ver el cuadre.' : 'Ver el cuadre y cerrar el día.'}>
              <span aria-hidden className="caja-boton-cuadre-marca"><Icono nombre="caja-diaria" /></span>
              <span>{r.cuadre_por_registro ? 'Cuadre y cierre' : 'Efectivo esperado y cierre'}</span>
            </button>
            <BarraAccionesCaja
              onIngreso={puedeIngreso ? () => setRegistrandoIngreso(true) : undefined}
              onAgregar={puedeCapturar ? () => setAgregando(true) : undefined}
              onRecaudo={!soloConsulta && !!r.apertura ? () => setRecaudando(true) : undefined}
              motivoRecaudo={cerrado ? 'El día está cerrado' : undefined}
              onHenry={!soloConsulta && !!r.apertura ? () => setAbonandoHenry(true) : undefined}
              motivoHenry={cerrado ? 'El día está cerrado' : fecha !== d.hoy ? 'Los abonos se registran con la fecha de hoy' : undefined}
              onEmpleados={puedeEscribir && !!r.apertura && fecha === d.hoy ? () => setConEmpleados(true) : undefined}
            />
          </div>
        )}
      </header>
  )
  return (
    <div className={pantalla ? 'caja-vista caja-vista-pantalla' : 'caja-vista'}>
      {ranuraEncabezado ? createPortal(encabezado, ranuraEncabezado) : encabezado}

      {dia.isLoading && <p className="cargando">Cargando la caja…</p>}
      {dia.isError && <ErrorCarga texto={mensajeError(dia.error)} onReintentar={() => { void dia.refetch() }} />}

      {d && r && (
        <>
          <div className="caja-trabajo">

            <ResumenCompacto clave="caja-resumen" etiqueta="Resumen de la caja del día" indicadores={indicadores} />

            <div className="caja-zona">
              <PanelMovimientos
                dia={fecha}
                resumen={r}
                movimientos={d.movimientos}
                recaudos={d.recaudos ?? []}
                abonos={d.abonos ?? []}
                abonosTotales={d.abonos_totales}
                movimientosEmpleado={d.movimientos_empleado ?? []}
                onAnular={puedeCapturar ? setAnulando : undefined}
                onAnularRecaudo={puedeEscribir ? setAnulandoRecaudo : undefined}
                onAnularAbono={puedeEscribir ? setAnulandoAbono : undefined}
              />
              {r.cuadre_por_registro === true && d.ventas_abiertas.length > 0 && (
                <Alerta tono="atencion">
                  Hay {d.ventas_abiertas.length} {d.ventas_abiertas.length === 1 ? 'venta abierta con ítems' : 'ventas abiertas con ítems'} sin cerrar. No impide cerrar la caja, pero esas ventas todavía no cuentan en las ventas del día.
                </Alerta>
              )}
              {puedeCerrar && ventasBloquean && (
                <Alerta tono="atencion">
                  Hay ventas abiertas con ítems: {d.ventas_abiertas.map((v) => `#${v.id}${v.usuario ? ` (${v.usuario})` : ''}`).join(', ')}. Ciérrelas o anule sus ítems antes de cerrar el día.
                </Alerta>
              )}
              {cuadreAbierto && (
                <Dialogo
                  titulo={r.cuadre_por_registro ? 'Cuadre y cierre' : 'Efectivo esperado y cierre'}
                  descripcion={cerrado ? 'Así quedó el cierre de este día.' : 'Revise el cuadre y, si ya contó el cajón, cierre el día.'}
                  marca={<Icono nombre="caja-diaria" />}
                  variante="cierre"
                  clase="caja-cierre-dialogo"
                  onCerrar={() => setCuadreAbierto(false)}
                >
                  <div className="cierre-cuerpo caja-cierre-cuerpo">
                    {r.cuadre_por_registro !== true && <DesgloseEfectivo resumen={r} />}
                    {cerrado && <CierreGuardado cierre={d.cierre!} porRegistro={r.cuadre_por_registro === true} />}
                    {r.cuadre_por_registro === true && !puedeCerrar && (
                      <CuadreVentas key={fecha} resumen={r} contado={cerrado ? Number(d.cierre!.efectivo_contado) : null} ventasAbiertas={d.ventas_abiertas.length} />
                    )}
                    {cerrado && soloConsulta && (
                      <div className="acciones acciones-izquierda">
                        <button type="button" className="secundario boton-44" onClick={() => setReabriendo(d.cierre)}>Reabrir</button>
                      </div>
                    )}
                    {d.cierres_reabiertos.length > 0 && (
                      <details className="caja-historial">
                        <summary>Cierres reabiertos ({d.cierres_reabiertos.length})</summary>
                        <ul>
                          {d.cierres_reabiertos.map((c) => (
                            <li key={c.id}>
                              Cerrado por {c.usuario?.name ?? '—'} el {formatearFechaHora(c.cerrado_at)} (contado {pesos(c.efectivo_contado)}, diferencia {pesos(c.diferencia)}).
                              {' '}Reabierto por {c.reapertura?.usuario?.name ?? '—'} el {formatearFechaHora(c.reapertura?.created_at)}: «{c.reapertura?.motivo}»
                            </li>
                          ))}
                        </ul>
                      </details>
                    )}
                    {puedeCerrar && (
                      <FormularioCierre
                        key={fecha}
                        fecha={fecha}
                        esperado={r.efectivo_esperado ?? '0'}
                        bloqueado={ventasBloquean}
                        porRegistro={r.cuadre_por_registro === true}
                        onCerrado={() => { setCuadreAbierto(false); refrescar(); avisos.mostrar('ok', `Caja del ${formatearFecha(fecha)} cerrada.`, undefined, 5000) }}
                        onContado={setContadoEscrito}
                        intermedio={(contado) => <CuadreVentas resumen={r} contado={contado} ventasAbiertas={d.ventas_abiertas.length} />}
                      />
                    )}
                  </div>
                </Dialogo>
              )}
            </div>
          </div>
        </>
      )}

      {registrandoIngreso && d && <IngresoRapido onCerrar={() => setRegistrandoIngreso(false)} onCambio={refrescar} />}
      {agregando && (
        <DialogoMovimiento
          fecha={fecha}
          esperado={r?.efectivo_esperado ?? null}
          porRegistro={r?.cuadre_por_registro === true}
          onCerrar={() => setAgregando(false)}
          onGuardado={(avisoNegativo) => { setAgregando(false); refrescar(); if (avisoNegativo && !r?.cuadre_por_registro) avisos.mostrar('atencion', 'El movimiento deja el efectivo esperado del día por debajo de $ 0: revise la caja.') }}
        />
      )}
      {recaudando && <DialogoRecaudo fecha={fecha} onCerrar={() => setRecaudando(false)} onGuardado={() => { setRecaudando(false); refrescar() }} />}
      {conEmpleados && (
        <DialogoEmpleados
          esperado={fecha === d?.hoy ? (r?.efectivo_esperado ?? null) : null}
          porRegistro={r?.cuadre_por_registro === true}
          onCerrar={() => setConEmpleados(false)}
          onGuardado={(aviso, avisoNegativo) => {
            setConEmpleados(false); refrescar(); qc.invalidateQueries({ queryKey: ['empleados'] })
            if (avisoNegativo && !r?.cuadre_por_registro) avisos.mostrar('atencion', `${aviso} Deja el efectivo esperado por debajo de $ 0.`)
            else avisos.mostrar('ok', aviso, undefined, 5000)
          }}
        />
      )}
      {abonandoHenry && (
        <DialogoRecaudoHenry
          onCerrar={() => setAbonandoHenry(false)}
          onGuardado={(recibo, resumen) => {
            setAbonandoHenry(false)
            // El saldo, el historial del cliente y la caja del día se actualizan.
            refrescar()
            qc.invalidateQueries({ queryKey: ['cartera'] })
            qc.invalidateQueries({ queryKey: ['cartera-cliente', recibo.cliente_id] })
            avisos.mostrar('ok', `Abono de ${pesos(recibo.valor)} registrado a ${resumen.cliente?.nombre ?? 'el cliente'}.`, undefined, 5000)
          }}
        />
      )}
      {anulandoAbono && (
        <DialogoAnularAbono
          reciboId={anulandoAbono.recibo_id ?? undefined}
          abono={{ id: anulandoAbono.id, fecha: anulandoAbono.fecha, valor: anulandoAbono.valor, medio: anulandoAbono.medio, referencia: anulandoAbono.referencia, aplicadoA: anulandoAbono.aplicado_a }}
          cliente={anulandoAbono.cliente?.nombre}
          onCerrar={() => setAnulandoAbono(null)}
          onAnulado={() => {
            const a = anulandoAbono
            setAnulandoAbono(null)
            refrescar()
            qc.invalidateQueries({ queryKey: ['cartera'] })
            qc.invalidateQueries({ queryKey: ['cartera-cliente', a.cliente_id] })
            avisos.mostrar('ok', 'Abono anulado.', undefined, 5000)
          }}
        />
      )}
      {anulandoRecaudo && (
        <DialogoAnular
          titulo="Anular recaudo"
          descripcion={`Recaudo de cartera · ${anulandoRecaudo.documento} · ${pesos(anulandoRecaudo.valor)}. Queda visible como anulado.`}
          ruta={`/caja/recaudos/${anulandoRecaudo.id}/anular`}
          ayuda={AYUDA_ANULAR_RECAUDO}
          onHecho={() => { setAnulandoRecaudo(null); refrescar() }}
          onCerrar={() => setAnulandoRecaudo(null)}
        />
      )}
      {anulando && (
        <DialogoAnular
          titulo="Anular movimiento"
          descripcion={`${anulando.grupo_nombre} · ${anulando.categoria.nombre} · ${pesos(anulando.valor)}. Queda visible como anulado.`}
          ruta={`/caja/movimientos/${anulando.id}/anulaciones`}
          ayuda={ayudaAnularMovimiento(anulando)}
          onHecho={() => { setAnulando(null); refrescar() }}
          onCerrar={() => setAnulando(null)}
        />
      )}
      {reabriendo && (
        <DialogoAnular
          titulo={`Reabrir la caja del ${formatearFecha(reabriendo.fecha)}`}
          descripcion="El cierre queda en el historial con su reapertura; el mostrador podrá corregir y volver a cerrar."
          ruta={`/caja/cierres/${reabriendo.id}/reaperturas`}
          onHecho={() => { setReabriendo(null); refrescar(); avisos.mostrar('ok', 'Caja reabierta.') }}
          textoBoton="Reabrir caja"
          textoPendiente="Reabriendo…"
          ayuda="El cierre no se borra: queda en el historial con su reapertura y el motivo."
          onCerrar={() => setReabriendo(null)}
        />
      )}
    </div>
  )
}

/**
 * RF-26: barra de acciones de la Caja, debajo del título y alineada a la derecha. Si no caben en una línea pasan a la siguiente
 * (flex-wrap), sin scroll ni recorte. «+ Registrar ingreso» (azul) y «+ Registrar gasto» (rojo ladrillo `.boton-gasto`, RF-25) son los botones principales.
 */
export function BarraAccionesCaja({ onIngreso, onAgregar, onRecaudo, motivoRecaudo, onHenry, motivoHenry, onEmpleados }: {
  onIngreso?: () => void
  onAgregar?: () => void
  onRecaudo?: () => void
  motivoRecaudo?: string
  onHenry?: () => void
  motivoHenry?: string
  onEmpleados?: () => void
}) {
  if (!(onIngreso || onAgregar || onRecaudo || onHenry || onEmpleados)) return null
  return (
    <div className="caja-acciones" role="group" aria-label="Acciones de la caja">
      {onEmpleados && <button type="button" className="secundario caja-accion" title="Empleados" onClick={onEmpleados}><span className="caja-accion-texto">Empleados</span></button>}
      {onRecaudo && (
        <button type="button" className="secundario caja-accion" disabled={!!motivoRecaudo} title={motivoRecaudo ?? 'Recaudo de cartera SAS'} onClick={onRecaudo}>
          <span className="caja-accion-texto">Recaudo SAS</span>{motivoRecaudo && <span className="solo-lector"> ({motivoRecaudo})</span>}
        </button>
      )}
      {onHenry && (
        <button type="button" className="secundario caja-accion" disabled={!!motivoHenry} title={motivoHenry ?? 'Recaudo de cartera Henry'} onClick={onHenry}>
          <span className="caja-accion-texto">Recaudo Henry</span>{motivoHenry && <span className="solo-lector"> ({motivoHenry})</span>}
        </button>
      )}
      {onIngreso && <button type="button" className="primario caja-accion" title="Registrar ingreso" onClick={onIngreso}><span className="caja-accion-texto">+ Registrar ingreso</span></button>}
      {onAgregar && <button type="button" className="boton-gasto caja-accion" title="Registrar gasto" onClick={onAgregar}><span className="caja-accion-texto">+ Registrar gasto</span></button>}
    </div>
  )
}

/** Columna izquierda: pestañas "Movimientos" | "Por cuenta"; cada una desplaza su propio contenido. */
export function PanelMovimientos({ dia, resumen: r, movimientos, recaudos, abonos, abonosTotales, movimientosEmpleado, onAnular, onAnularRecaudo, onAnularAbono }: {
  dia?: string
  resumen: ResumenCaja
  movimientos: MovimientoCaja[]
  recaudos: RecaudoDocumento[]
  /** S-105: abonos de clientes del día (los registrados con «Recaudo de cartera Henry» y desde Cartera). */
  abonos: Abono[]
  abonosTotales?: { cantidad: number; total: string }
  movimientosEmpleado: MovimientoEmpleadoDia[]
  /** S-76: «Recaudo de cartera SAS» (facturas de Contapyme). `motivo*` = por qué está deshabilitado. */
  /** S-105: «Recaudo de cartera Henry» (abono real de un cliente). */
  onAnular?: (m: MovimientoCaja) => void
  onAnularRecaudo?: (r: RecaudoDocumento) => void
  onAnularAbono?: (a: Abono) => void
}) {
  const [pestana, setPestana] = useState<'movimientos' | 'cuentas'>('movimientos')
  // El filtro de la lista se dibuja en la línea de las pestañas (ahorra una fila de alto para la tabla).
  const [ranuraFiltro, setRanuraFiltro] = useState<HTMLDivElement | null>(null)
  const pestanas = [
    { clave: 'movimientos' as const, texto: 'Movimientos' },
    { clave: 'cuentas' as const, texto: 'Por cuenta' },
  ]
  const mover = (e: KeyboardEvent) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return
    e.preventDefault()
    const siguiente = pestana === 'movimientos' ? 'cuentas' : 'movimientos'
    setPestana(siguiente)
    document.getElementById(`caja-pestana-${siguiente}`)?.focus()
  }

  return (
    <section className="tarjeta-pagina caja-panel caja-panel-movimientos" aria-label="Movimientos del día">
      <div className="caja-panel-cabeza">
        <div className="pestanas caja-pestanas" role="tablist" aria-label="Movimientos del día" onKeyDown={mover}>
          {pestanas.map((p) => (
            <button
              key={p.clave}
              type="button"
              role="tab"
              id={`caja-pestana-${p.clave}`}
              aria-selected={pestana === p.clave}
              aria-controls={`caja-panel-${p.clave}`}
              tabIndex={pestana === p.clave ? 0 : -1}
              className={pestana === p.clave ? 'pestana activa' : 'pestana'}
              onClick={() => setPestana(p.clave)}
            >
              {p.texto}
              {p.clave === 'movimientos' && <span className="pestana-cuenta">{movimientos.length + recaudos.length + abonos.length + movimientosEmpleado.length}</span>}
            </button>
          ))}
        </div>
        <div className="caja-panel-filtro" ref={setRanuraFiltro} />
      </div>
      <div className={pestana === 'movimientos' ? 'caja-panel-cuerpo caja-cuerpo-lista' : 'caja-panel-cuerpo caja-cuerpo-scroll'} role="tabpanel" id={`caja-panel-${pestana}`} aria-labelledby={`caja-pestana-${pestana}`}>
        {pestana === 'movimientos'
          ? <ListaMovimientos ranuraFiltro={ranuraFiltro} dia={dia} movimientos={movimientos} recaudos={recaudos} abonos={abonos} abonosTotales={abonosTotales} movimientosEmpleado={movimientosEmpleado} totales={r.totales_movimientos} onAnular={onAnular} onAnularRecaudo={onAnularRecaudo} onAnularAbono={onAnularAbono} />
          : <ResumenPorCuenta resumen={r} />}
      </div>
    </section>
  )
}
