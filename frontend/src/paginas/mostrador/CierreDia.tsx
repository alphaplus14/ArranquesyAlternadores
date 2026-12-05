import { useState, type KeyboardEvent } from 'react'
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
import Medida from '../../componentes/Medida'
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
import { ResultadoDia } from './cierre/ResultadoDia'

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
export function VistaDia({ soloConsulta, titulo, pantalla = false }: { soloConsulta: boolean; titulo?: string; pantalla?: boolean }) {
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
  // S-157 (cambia S-54): el admin también registra el cierre/arqueo; reabrirlo sigue siendo solo suyo.
  const puedeCerrar = !!d && !cerrado && (!soloConsulta || usuario?.rol === 'admin')
  // S-157: con el cuadre por registro las ventas abiertas solo avisan (se descargan después, en ratos libres); sin él, bloquean el cierre.
  const ventasBloquean = !!d && r?.cuadre_por_registro !== true && d.ventas_abiertas.length > 0
  return (
    <div className={pantalla ? 'caja-vista caja-vista-pantalla' : 'caja-vista'}>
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
        {/* S-143: la apertura es siempre la base fija (Configuración); un día cerrado muestra la que guardó. */}
        {r?.apertura && (
          <span className="caja-apertura">
            <span className="caja-apertura-texto">
              Apertura <strong>{pesos(r.apertura.valor)}</strong>
              {r.apertura.origen === 'base' && <span className="caja-apertura-origen"> · base fija</span>}
            </span>
          </span>
        )}
      </header>

      {dia.isLoading && <p className="cargando">Cargando la caja…</p>}
      {dia.isError && <div className="aviso error">{mensajeError(dia.error)}</div>}

      {d && r && (
        <>
          <div className="caja-trabajo">
            <section className="medidas caja-medidas">
              <Medida etiqueta="Total ingreso del día" valor={pesos(r.total_ingreso_dia)} pie={`Meta ${pesos(r.meta_venta_diaria)}`} tono="azul" icono="panel" />
              <Medida
                etiqueta={Number(r.faltante_meta) > 0 ? 'Faltante para la meta' : 'Sobre la meta'}
                valor={pesos(Math.abs(Number(r.faltante_meta)))}
                tono={Number(r.faltante_meta) > 0 ? 'amarillo' : 'verde'}
                icono="agotados"
              />
              <Medida
                etiqueta="Efectivo esperado"
                valor={r.efectivo_esperado !== null ? pesos(r.efectivo_esperado) : '—'}
                pie={r.apertura ? `Apertura ${pesos(r.apertura.valor)} + neto ${pesos(r.efectivo_neto_dia)}` : `Neto ${pesos(r.efectivo_neto_dia)}`}
                tono="verde"
                icono="billetera"
              />
            </section>

            {/* S-157: con el cuadre por registro, el mostrador registra aquí lo que recibe (siempre visible, solo hoy y sin cerrar). */}
            {puedeEscribir && r.cuadre_por_registro === true && fecha === d.hoy && (
              <IngresoRapido fecha={fecha} movimientos={d.movimientos} onCambio={refrescar} />
            )}

            <div className="caja-zona">
              <button type="button" className="caja-cierre-abrir" onClick={() => setCuadreAbierto(true)}>
                <span className="caja-cierre-abrir-marca" aria-hidden><Icono nombre="caja-diaria" /></span>
                <span className="caja-cierre-abrir-texto">
                  <span className="caja-cierre-abrir-titulo">Efectivo esperado y cierre</span>
                  <strong>{r.efectivo_esperado !== null ? pesos(r.efectivo_esperado) : '—'}</strong>
                  <span className="caja-cierre-abrir-pie">{cerrado ? 'Día cerrado. Ver el cuadre.' : 'Ver el cuadre y cerrar el día.'}</span>
                </span>
              </button>
              <PanelMovimientos
                resumen={r}
                movimientos={d.movimientos}
                recaudos={d.recaudos ?? []}
                abonos={d.abonos ?? []}
                abonosTotales={d.abonos_totales}
                movimientosEmpleado={d.movimientos_empleado ?? []}
                onAgregar={puedeEscribir ? () => setAgregando(true) : undefined}
                // S-76 / S-105: los dos recaudos de cartera son del mostrador y exigen apertura. Con el día cerrado
                // se ven deshabilitados con su motivo; el abono (Henry) además es solo con la fecha de hoy.
                onRecaudo={!soloConsulta && !!r.apertura ? () => setRecaudando(true) : undefined}
                motivoRecaudo={cerrado ? 'El día está cerrado' : undefined}
                onHenry={!soloConsulta && !!r.apertura ? () => setAbonandoHenry(true) : undefined}
                motivoHenry={cerrado ? 'El día está cerrado' : fecha !== d.hoy ? 'Los abonos se registran con la fecha de hoy' : undefined}
                // RF-27: préstamos y abonos de empleados entran siempre a la caja de hoy (S-56): solo en el
                // día de hoy, con apertura y sin cerrar. Solo el mostrador (el admin ve la caja en consulta).
                onEmpleados={puedeEscribir && !!r.apertura && fecha === d.hoy ? () => setConEmpleados(true) : undefined}
                onAnular={puedeEscribir ? setAnulando : undefined}
                onAnularRecaudo={puedeEscribir ? setAnulandoRecaudo : undefined}
                onAnularAbono={puedeEscribir ? setAnulandoAbono : undefined}
              />

              {/* S-158: estos avisos viven en la página (no dentro de la tarjeta) para abrir el centro al entrar. */}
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
                  titulo="Efectivo esperado y cierre"
                  descripcion={cerrado ? 'Así quedó el cierre de este día.' : 'Revise el efectivo y, si ya contó el cajón, cierre el día.'}
                  marca={<Icono nombre="caja-diaria" />}
                  variante="cierre"
                  clase="caja-cierre-dialogo"
                  onCerrar={() => setCuadreAbierto(false)}
                >
                  <div className="cierre-cuerpo caja-cierre-cuerpo">
                    <DesgloseEfectivo resumen={r} />
                    <ResultadoDia resumen={r} ventasAbiertas={d.ventas_abiertas.length} />
                    {cerrado && <CierreGuardado cierre={d.cierre!} />}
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
                    {/* S-158: explica por qué «Cerrar día» está deshabilitado (con el cuadre por registro avisa ResultadoDia). */}
                    {puedeCerrar && ventasBloquean && (
                      <Alerta tono="atencion">
                        Hay ventas abiertas con ítems: {d.ventas_abiertas.map((v) => `#${v.id}${v.usuario ? ` (${v.usuario})` : ''}`).join(', ')}. Ciérrelas o anule sus ítems antes de cerrar el día.
                      </Alerta>
                    )}
                    {puedeCerrar && (
                      <FormularioCierre
                        key={fecha}
                        fecha={fecha}
                        esperado={r.efectivo_esperado ?? '0'}
                        bloqueado={ventasBloquean}
                        onCerrado={() => { setCuadreAbierto(false); refrescar(); avisos.mostrar('ok', `Caja del ${formatearFecha(fecha)} cerrada.`, undefined, 5000) }}
                      />
                    )}
                  </div>
                </Dialogo>
              )}
            </div>
          </div>
        </>
      )}

      {agregando && (
        <DialogoMovimiento
          fecha={fecha}
          esperado={r?.efectivo_esperado ?? null}
          onCerrar={() => setAgregando(false)}
          onGuardado={(avisoNegativo) => { setAgregando(false); refrescar(); if (avisoNegativo) avisos.mostrar('atencion', 'El movimiento deja el efectivo esperado del día por debajo de $ 0: revise la caja.') }}
        />
      )}
      {recaudando && <DialogoRecaudo fecha={fecha} onCerrar={() => setRecaudando(false)} onGuardado={() => { setRecaudando(false); refrescar() }} />}
      {conEmpleados && (
        <DialogoEmpleados
          esperado={fecha === d?.hoy ? (r?.efectivo_esperado ?? null) : null}
          onCerrar={() => setConEmpleados(false)}
          onGuardado={(aviso, avisoNegativo) => {
            setConEmpleados(false); refrescar(); qc.invalidateQueries({ queryKey: ['empleados'] })
            if (avisoNegativo) avisos.mostrar('atencion', `${aviso} Deja el efectivo esperado por debajo de $ 0.`)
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

/** Columna izquierda: pestañas "Movimientos" | "Por cuenta"; cada una desplaza su propio contenido. */
export function PanelMovimientos({ resumen: r, movimientos, recaudos, abonos, abonosTotales, movimientosEmpleado, onAgregar, onRecaudo, motivoRecaudo, onHenry, motivoHenry, onEmpleados, onAnular, onAnularRecaudo, onAnularAbono }: {
  resumen: ResumenCaja
  movimientos: MovimientoCaja[]
  recaudos: RecaudoDocumento[]
  /** S-105: abonos de clientes del día (los registrados con «Recaudo de cartera Henry» y desde Cartera). */
  abonos: Abono[]
  abonosTotales?: { cantidad: number; total: string }
  movimientosEmpleado: MovimientoEmpleadoDia[]
  onAgregar?: () => void
  /** S-76: «Recaudo de cartera SAS» (facturas de Contapyme). `motivo*` = por qué está deshabilitado. */
  onRecaudo?: () => void
  motivoRecaudo?: string
  /** S-105: «Recaudo de cartera Henry» (abono real de un cliente). */
  onHenry?: () => void
  motivoHenry?: string
  onEmpleados?: () => void
  onAnular?: (m: MovimientoCaja) => void
  onAnularRecaudo?: (r: RecaudoDocumento) => void
  onAnularAbono?: (a: Abono) => void
}) {
  const [pestana, setPestana] = useState<'movimientos' | 'cuentas'>('movimientos')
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
        {(onAgregar || onRecaudo || onHenry || onEmpleados) && (
          <div className="recaudo-acciones">
            {onEmpleados && <button type="button" className="secundario boton-44" onClick={onEmpleados}>Empleados</button>}
            {onRecaudo && (
              <button type="button" className="secundario boton-44" disabled={!!motivoRecaudo} title={motivoRecaudo} onClick={onRecaudo}>
                Recaudo de cartera SAS{motivoRecaudo && <span className="solo-lector"> ({motivoRecaudo})</span>}
              </button>
            )}
            {onHenry && (
              <button type="button" className="secundario boton-44" disabled={!!motivoHenry} title={motivoHenry} onClick={onHenry}>
                Recaudo de cartera Henry{motivoHenry && <span className="solo-lector"> ({motivoHenry})</span>}
              </button>
            )}
            {onAgregar && <button type="button" className="primario boton-44" onClick={onAgregar}>Agregar movimiento</button>}
          </div>
        )}
      </div>
      <div className="caja-panel-cuerpo" role="tabpanel" id={`caja-panel-${pestana}`} aria-labelledby={`caja-pestana-${pestana}`}>
        {pestana === 'movimientos'
          ? <ListaMovimientos movimientos={movimientos} recaudos={recaudos} abonos={abonos} abonosTotales={abonosTotales} movimientosEmpleado={movimientosEmpleado} totales={r.totales_movimientos} onAnular={onAnular} onAnularRecaudo={onAnularRecaudo} onAnularAbono={onAnularAbono} />
          : <ResumenPorCuenta resumen={r} />}
      </div>
    </section>
  )
}
