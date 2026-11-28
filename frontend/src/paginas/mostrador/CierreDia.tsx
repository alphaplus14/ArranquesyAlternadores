import { useState, type KeyboardEvent } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Navigate, useSearchParams } from 'react-router-dom'
import { api, mensajeError } from '../../api/cliente'
import { type Abono, type AperturaCaja, type CierreCaja, type DiaCaja, type MovimientoCaja, type MovimientoEmpleadoDia, type RecaudoDocumento, type ResumenCaja } from '../../api/tipos'
import { useAuth } from '../../auth/AuthProvider'
import { useAviso } from '../../componentes/Avisos'
import BotonFila from '../../componentes/BotonFila'
import { DialogoAnular } from '../../componentes/Cartera'
import Medida from '../../componentes/Medida'
import { pesos } from '../../componentes/numeros'
import { hoyEnBogota } from '../../utilidades/periodos'
import { formatearFecha, formatearFechaHora } from '../../utilidades/fechas'
import { RUTA_CAJA_ADMIN } from '../../rutas'
import { ResumenPorCuenta, DesgloseEfectivo } from './cierre/ResumenCaja'
import { DialogoApertura, TextoApertura } from './cierre/DialogoApertura'
import { ListaMovimientos, textoDocumentoAbono } from './cierre/ListaMovimientos'
import DialogoRecaudoHenry from '../../componentes/caja/DialogoRecaudoHenry'
import DialogoAnularAbono from '../../componentes/cartera/DialogoAnularAbono'
import { CierreGuardado, FormularioCierre } from './cierre/FormularioCierre'
import { DialogoRecaudo } from './cierre/DialogoRecaudo'
import { DialogoMovimiento } from './cierre/DialogoMovimiento'
import { DialogoEmpleados } from './cierre/DialogoEmpleados'

// Los demás módulos y las pruebas siguen importando estas piezas desde CierreDia.
export { DesgloseEfectivo, DialogoApertura, FormularioCierre }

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
 * tres tarjetas; zona de trabajo en dos columnas (Movimientos | Por cuenta a la izquierda; efectivo
 * esperado y cierre a la derecha). Con `pantalla` (mostrador) la vista ocupa el alto útil de la
 * ventana y cada columna desplaza su propio contenido: en escritorio no hay scroll de página.
 */
export function VistaDia({ soloConsulta, titulo, pantalla = false }: { soloConsulta: boolean; titulo?: string; pantalla?: boolean }) {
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
  /** S-84: diálogo "Cambiar apertura" / "Abrir caja". */
  const [cambiandoApertura, setCambiandoApertura] = useState(false)
  /** S-84: aviso de días sin cerrar descartado (estado local, por día). */
  const [avisoDescartado, setAvisoDescartado] = useState<string | null>(null)

  const dia = useQuery({
    queryKey: ['caja', 'dia', fecha],
    queryFn: async () => (await api.get<DiaCaja>(`/caja/dias/${fecha}`)).data,
  })
  const refrescar = () => qc.invalidateQueries({ queryKey: ['caja'] })
  const d = dia.data
  const r = d?.resumen
  const cerrado = !!d?.cierre
  const puedeEscribir = !soloConsulta && !!d && !cerrado
  // S-84: la apertura es automática (lo contado en el último cierre); el mostrador la cambia a mano
  // mientras el día no tenga cierre vigente. Sin ninguna (primer día), hay que abrir la caja.
  const puedeApertura = !soloConsulta && !!r?.apertura_editable
  const sinApertura = !!r && !r.apertura && puedeApertura
  const alGuardarApertura = (a: AperturaCaja | null) => {
    setCambiandoApertura(false)
    refrescar()
    if (a) avisos.mostrar('ok', `Apertura de la caja del ${formatearFecha(fecha)}: ${pesos(a.valor)}.`)
  }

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
              setCambiandoApertura(false)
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
        {r?.apertura && (
          <span className="caja-apertura">
            <TextoApertura apertura={r.apertura} cerrado={cerrado} />
            {puedeApertura && (
              <BotonFila
                variante="editar"
                etiqueta="Cambiar apertura"
                descripcion={`Cambiar la apertura de la caja del ${formatearFecha(fecha)}`}
                onClick={() => setCambiandoApertura(true)}
              />
            )}
          </span>
        )}
        {r && !r.apertura && !puedeApertura && <span className="chip">Sin apertura</span>}
      </header>

      {dia.isLoading && <p className="cargando">Cargando la caja…</p>}
      {dia.isError && <div className="aviso error">{mensajeError(dia.error)}</div>}

      {d && r && (
        <>
          {sinApertura && (
            <div className="aviso atencion caja-abrir" role="status">
              <span>No hay un cierre anterior del que tomar la apertura. Registre el efectivo con que abre la caja (puede ser 0).</span>
              <button type="button" className="primario boton-44" onClick={() => setCambiandoApertura(true)}>Abrir caja</button>
            </div>
          )}
          {r.apertura?.hay_dias_sin_cerrar && r.apertura.desde_cierre && avisoDescartado !== fecha && (
            <div className="aviso atencion caja-aviso-dias" role="status">
              <span>El último cierre fue el {formatearFecha(r.apertura.desde_cierre)}. Revise si faltan cierres de los días intermedios.</span>
              <button type="button" className="icono-boton" aria-label="Descartar el aviso" title="Descartar" onClick={() => setAvisoDescartado(fecha)}>
                <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden><path d="M6 6l12 12M18 6L6 18" /></svg>
              </button>
            </div>
          )}
          {d.ventas_abiertas.length > 0 && (
            <div className="aviso atencion" role="status">
              Hay ventas abiertas con ítems: {d.ventas_abiertas.map((v) => `#${v.id}${v.usuario ? ` (${v.usuario})` : ''}`).join(', ')}. Ciérrelas o anule sus ítems antes de cerrar el día.
            </div>
          )}

          <div className={sinApertura ? 'caja-trabajo caja-atenuada' : 'caja-trabajo'}>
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
                pie={r.apertura ? `Apertura ${pesos(r.apertura.valor)} + neto ${pesos(r.efectivo_neto_dia)}` : `Falta la apertura · neto ${pesos(r.efectivo_neto_dia)}`}
                tono="verde"
                icono="billetera"
              />
            </section>

            <div className="caja-zona">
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

              <section className="tarjeta-pagina caja-panel caja-panel-cierre" aria-labelledby="caja-titulo-cierre">
                <h2 id="caja-titulo-cierre">Efectivo esperado y cierre</h2>
                <div className="caja-panel-cuerpo">
                  <DesgloseEfectivo resumen={r} />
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
                </div>
                {!cerrado && !soloConsulta && !r.apertura && (
                  <p className="ayuda caja-sin-apertura">Registre la apertura para poder cerrar el día.</p>
                )}
                {!cerrado && !soloConsulta && (
                  <FormularioCierre
                    key={fecha}
                    fecha={fecha}
                    esperado={r.efectivo_esperado ?? '0'}
                    base={r.base_caja}
                    bloqueado={d.ventas_abiertas.length > 0 || !r.apertura}
                    onCerrado={() => { refrescar(); avisos.mostrar('ok', `Caja del ${formatearFecha(fecha)} cerrada.`, undefined, 5000) }}
                  />
                )}
              </section>
            </div>
          </div>
        </>
      )}

      {cambiandoApertura && r && (
        <DialogoApertura fecha={fecha} apertura={r.apertura} base={r.base_caja} onCerrar={() => setCambiandoApertura(false)} onGuardada={alGuardarApertura} />
      )}
      {agregando && (
        <DialogoMovimiento
          fecha={fecha}
          esperado={r?.efectivo_esperado ?? null}
          base={r?.base_caja ?? '0'}
          onCerrar={() => setAgregando(false)}
          onGuardado={(avisoBase) => { setAgregando(false); refrescar(); if (avisoBase) avisos.mostrar('atencion', `El movimiento usó la base de caja (${pesos(r?.base_caja ?? '0')}).`) }}
        />
      )}
      {recaudando && <DialogoRecaudo fecha={fecha} onCerrar={() => setRecaudando(false)} onGuardado={() => { setRecaudando(false); refrescar() }} />}
      {conEmpleados && (
        <DialogoEmpleados
          esperado={fecha === d?.hoy ? (r?.efectivo_esperado ?? null) : null}
          base={r?.base_caja ?? '0'}
          onCerrar={() => setConEmpleados(false)}
          onGuardado={(aviso, avisoBase) => {
            setConEmpleados(false); refrescar(); qc.invalidateQueries({ queryKey: ['empleados'] })
            if (avisoBase) avisos.mostrar('atencion', `${aviso} Usó la base de caja.`)
            else avisos.mostrar('ok', aviso, undefined, 5000)
          }}
        />
      )}
      {abonandoHenry && (
        <DialogoRecaudoHenry
          onCerrar={() => setAbonandoHenry(false)}
          onGuardado={(abono, resumen) => {
            setAbonandoHenry(false)
            // El saldo, el historial del cliente y la caja del día se actualizan.
            refrescar()
            qc.invalidateQueries({ queryKey: ['cartera'] })
            qc.invalidateQueries({ queryKey: ['cartera-cliente', abono.cliente_id] })
            avisos.mostrar('ok', `Abono de ${pesos(abono.valor)} registrado a ${textoDocumentoAbono(abono)} de ${resumen.cliente?.nombre ?? 'el cliente'}.`, undefined, 5000)
          }}
        />
      )}
      {anulandoAbono && (
        <DialogoAnularAbono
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
          ayuda="El recaudo seguirá visible como anulado y el saldo del documento vuelve a subir."
          onHecho={() => { setAnulandoRecaudo(null); refrescar() }}
          onCerrar={() => setAnulandoRecaudo(null)}
        />
      )}
      {anulando && (
        <DialogoAnular
          titulo="Anular movimiento"
          descripcion={`${anulando.grupo_nombre} · ${anulando.categoria.nombre} · ${pesos(anulando.valor)}. Queda visible como anulado.`}
          ruta={`/caja/movimientos/${anulando.id}/anulaciones`}
          ayuda={(anulando.grupo === 'otro_ingreso' || anulando.grupo === 'ingreso_externo')
            ? 'El movimiento seguirá visible como anulado y el efectivo del día baja.'
            : 'El movimiento seguirá visible como anulado y el efectivo del día vuelve a subir.'}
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
