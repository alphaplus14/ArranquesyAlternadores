import { useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { type Abono, type MovimientoCaja, type MovimientoEmpleadoDia, type RecaudoDocumento, type ResumenCaja } from '../../../api/tipos'
import { type Pagina } from '../../../api/tipos'
import BotonFila from '../../../componentes/BotonFila'
import ControlSegmentado from '../../../componentes/ControlSegmentado'
import Paginacion from '../../../componentes/Paginacion'
import Icono from '../../../componentes/Icono'
import { pesos } from '../../../componentes/numeros'
import { diaEnColombia, formatearFechaHora, formatearHora } from '../../../utilidades/fechas'

type FiltroMovimientos = 'todos' | 'gastos' | 'ingresos' | 'recaudos' | 'empleados'

/** S-76: una fila de la lista: movimiento de caja, recaudo de documento o (RF-27) préstamo o abono de empleado, en orden de registro. */
type FilaMovimiento =
  | { clase: 'movimiento'; m: MovimientoCaja }
  | { clase: 'recaudo'; r: RecaudoDocumento }
  | { clase: 'abono'; a: Abono }
  | { clase: 'empleado'; e: MovimientoEmpleadoDia }

const creadaEn = (f: FilaMovimiento) => (f.clase === 'movimiento' ? f.m.created_at : f.clase === 'recaudo' ? f.r.created_at : f.clase === 'abono' ? f.a.created_at : f.e.created_at)

/**
 * Documento de un abono tal como lo informa el servidor en `aplicado_a`; no se deduce lo que no llega. El tipo y el número del
 * documento de un recibo (S-140) y el tipo de un abono antiguo no vienen en la respuesta de la caja: quedan como «Documento».
 */
export function documentosDelAbono(a: Pick<Abono, 'aplicado_a'>): string {
  const recibo = /^Recibo #\d+ · (\d+) documentos?( \+ saldo a favor)?$/.exec(a.aplicado_a)
  if (recibo) {
    const n = Number(recibo[1])
    if (n === 0) return 'Saldo a favor'
    return `${n > 1 ? `${n} documentos` : 'Documento'}${recibo[2] ?? ''}`
  }
  if (a.aplicado_a === 'General') return 'Documentos más antiguos' // antiguo, leído FIFO: el servidor no dice cuántos
  const numero = a.aplicado_a.split(' · ')[1]
  return numero ? `Documento ${numero}` : a.aplicado_a
}

/** Hora si el movimiento es del día que se está viendo; con otra fecha, fecha y hora. */
const cuando = (instante: string, dia?: string) => (dia && diaEnColombia(instante) === dia ? formatearHora(instante) : formatearFechaHora(instante))

/** Celda «Concepto»: línea principal y línea secundaria tenue (dos líneas, con elipsis); todo el texto va en `title`. */
function Concepto({ principal, secundaria, anulacion }: {
  principal: string
  secundaria: Array<string | null | undefined | false>
  anulacion?: { motivo: string; usuario?: { name: string } | null } | null
}) {
  const detalle = secundaria.filter(Boolean).join(' · ')
  const anulado = anulacion ? `Anulado por ${anulacion.usuario?.name ?? '—'}: «${anulacion.motivo}»` : null
  return (
    <td className="mov-concepto" title={[principal, detalle, anulado].filter(Boolean).join(' — ')}>
      <span className="mov-principal">{principal}</span>
      <small className="mov-secundaria">{anulado ?? detalle}</small>
    </td>
  )
}

/** Suma de dos valores en pesos (con 2 decimales) sin arrastrar errores de punto flotante. */
const sumar = (a: string, b: string) => ((Math.round(Number(a) * 100) + Math.round(Number(b) * 100)) / 100).toFixed(2)

const esIngreso = (m: MovimientoCaja) => m.grupo === 'otro_ingreso' || m.grupo === 'ingreso_externo' || m.grupo === 'ingreso_mostrador' || m.grupo === 'ventas_efectivo_dia'

/** "−$ 20.000" / "+$ 200.000"; en cero, sin signo. */
const conSigno = (signo: '−' | '+', valor: string) => (Number(valor) === 0 ? pesos(valor) : `${signo}${pesos(valor)}`)

// Filas por página: más que antes (8) porque las filas son más bajas y la lista se desplaza dentro de su marco.
const POR_PAGINA = 15

const VACIO_POR_FILTRO: Record<FiltroMovimientos, string> = {
  todos: 'No hay movimientos este día.',
  gastos: 'No hay gastos este día.',
  ingresos: 'No hay ingresos este día.',
  recaudos: 'No hay recaudos este día.',
  empleados: 'No hay movimientos este día.',
}

/**
 * S-75: filtro Todos / Gastos / Ingresos con cantidad y total (del servidor, sin anulados) y pie de
 * totales siempre visible. El filtro es en el cliente: la lista ya viene en la misma respuesta.
 */
export function ListaMovimientos({ ranuraFiltro, dia, movimientos, recaudos, abonos, abonosTotales, movimientosEmpleado, totales, onAnular, onAnularRecaudo, onAnularAbono }: {
  /** Si se da, el filtro Todos / Gastos / … se dibuja ahí (en la línea de las pestañas) y no encima de la tabla. */
  ranuraFiltro?: HTMLElement | null
  /** Día que se está viendo (AAAA-MM-DD): los recaudos de ese día muestran solo la hora. */
  dia?: string
  movimientos: MovimientoCaja[]
  recaudos: RecaudoDocumento[]
  abonos: Abono[]
  abonosTotales?: { cantidad: number; total: string }
  movimientosEmpleado: MovimientoEmpleadoDia[]
  totales?: ResumenCaja['totales_movimientos']
  onAnular?: (m: MovimientoCaja) => void
  onAnularRecaudo?: (r: RecaudoDocumento) => void
  onAnularAbono?: (a: Abono) => void
}) {
  const [filtro, setFiltro] = useState<FiltroMovimientos>('todos')
  const [pagina, setPagina] = useState(1)
  const gastos = totales?.gastos ?? { cantidad: 0, total: '0' }
  const ingresos = totales?.ingresos ?? { cantidad: 0, total: '0' }
  // «Recaudos» = recaudos de documento (SAS, S-76) + abonos de clientes (Henry, S-105). Solo se muestran juntos:
  // el cuadre ya cuenta ambos en `recaudo` y no se toca.
  const recaudosSas = totales?.recaudos ?? { cantidad: 0, total: '0' }
  const totalRecaudos = { cantidad: recaudosSas.cantidad + (abonosTotales?.cantidad ?? 0), total: sumar(recaudosSas.total, abonosTotales?.total ?? '0') }
  // RF-27: préstamos y abonos de empleados (sin anulados); ni gasto ni ingreso.
  const cero = { cantidad: 0, total: '0' }
  const emp = totales?.empleados ?? { prestamos: cero, abonos_caja: cero, abonos_nomina: cero }
  const cantidadEmpleados = emp.prestamos.cantidad + emp.abonos_caja.cantidad + emp.abonos_nomina.cantidad
  // S-76: movimientos, recaudos y movimientos de empleados en una sola lista, por hora de registro.
  const filas = useMemo<FilaMovimiento[]>(() => [
    ...movimientos.map((m) => ({ clase: 'movimiento' as const, m })),
    ...recaudos.map((r) => ({ clase: 'recaudo' as const, r })),
    ...abonos.map((a) => ({ clase: 'abono' as const, a })),
    ...movimientosEmpleado.map((e) => ({ clase: 'empleado' as const, e })),
  ].sort((a, b) => {
    const x = creadaEn(a)
    const y = creadaEn(b)
    return x < y ? -1 : x > y ? 1 : 0
  }), [movimientos, recaudos, abonos, movimientosEmpleado])
  const visibles = filtro === 'todos' ? filas : filas.filter((f) => (
    filtro === 'recaudos' ? f.clase === 'recaudo' || f.clase === 'abono'
      : filtro === 'empleados' ? f.clase === 'empleado'
        : f.clase === 'movimiento' && esIngreso(f.m) === (filtro === 'ingresos')
  ))
  const columnas = onAnular || onAnularRecaudo || onAnularAbono ? 5 : 4
  const total = visibles.length
  const ultima = Math.max(1, Math.ceil(total / POR_PAGINA))
  const actual = Math.min(Math.max(1, pagina), ultima)
  const corte = visibles.slice((actual - 1) * POR_PAGINA, actual * POR_PAGINA)
  const paginaLista: Pagina<FilaMovimiento> = { data: corte, current_page: actual, last_page: ultima, total }
  const filaTotal = (tipo: 'gastos' | 'ingresos' | 'recaudos') => (
    <tr key={tipo} className={`caja-total caja-total-${tipo}`}>
      <th scope="row" colSpan={3}>{tipo === 'gastos' ? 'Total gastos' : tipo === 'ingresos' ? 'Total ingresos' : 'Total recaudos'}</th>
      <td className="col-numero">{tipo === 'gastos' ? conSigno('−', gastos.total) : conSigno('+', (tipo === 'ingresos' ? ingresos : totalRecaudos).total)}</td>
      {columnas === 5 && <td />}
    </tr>
  )

  return (
    <div className="caja-movimientos">
      {(() => {
        const filtroUi = (
      <div className="caja-filtro">
        <ControlSegmentado<FiltroMovimientos>
          id="caja-filtro-movimientos"
          etiqueta="Mostrar"
          valor={filtro}
          onCambio={(valor) => { setFiltro(valor); setPagina(1) }}
          opciones={[
            { valor: 'todos', texto: <span className="caja-filtro-conteo">{`Todos (${gastos.cantidad + ingresos.cantidad + totalRecaudos.cantidad + cantidadEmpleados})`}</span> },
            { valor: 'gastos', texto: <><span className="caja-filtro-conteo">Gastos ({gastos.cantidad})</span><span className="caja-filtro-monto caja-gasto">{conSigno('−', gastos.total)}</span></> },
            { valor: 'ingresos', texto: <><span className="caja-filtro-conteo">Ingresos ({ingresos.cantidad})</span><span className="caja-filtro-monto caja-ingreso">{conSigno('+', ingresos.total)}</span></> },
            { valor: 'recaudos', texto: <><span className="caja-filtro-conteo">Recaudos ({totalRecaudos.cantidad})</span><span className="caja-filtro-monto caja-ingreso">{conSigno('+', totalRecaudos.total)}</span></> },
            { valor: 'empleados', texto: <span className="caja-filtro-conteo">{`Empleados (${cantidadEmpleados})`}</span> },
          ]}
        />
      </div>
        )
        return ranuraFiltro ? createPortal(filtroUi, ranuraFiltro) : filtroUi
      })()}
      {visibles.length === 0 ? <p className="vacio caja-vacio">{VACIO_POR_FILTRO[filtro]}</p> : (
    <div className="caja-lista-scroll" role="region" aria-label="Movimientos del día (desplazable)" tabIndex={0}>
    <table className="tabla-caja caja-tabla-movimientos">
      <caption className="solo-lector">Movimientos de caja del día</caption>
      <thead><tr><th>Tipo</th><th>Concepto</th><th>Cuenta</th><th className="col-numero">Valor</th>{columnas === 5 && <th><span className="solo-lector">Acción</span></th>}</tr></thead>
      <tbody>
        {corte.map((f) => f.clase === 'recaudo' ? (
          <FilaRecaudo key={`r-${f.r.id}`} r={f.r} dia={dia} conAccion={columnas === 5} onAnular={onAnularRecaudo} />
        ) : f.clase === 'abono' ? (
          <FilaAbonoCaja key={`a-${f.a.id}`} a={f.a} dia={dia} conAccion={columnas === 5} onAnular={onAnularAbono} />
        ) : f.clase === 'empleado' ? (
          <FilaEmpleado key={`e-${f.e.id}`} e={f.e} conAccion={columnas === 5} />
        ) : (
          <FilaMovimientoCaja key={`m-${f.m.id}`} m={f.m} conAccion={columnas === 5} onAnular={onAnular} />
        ))}
      </tbody>
      <tfoot>
        {(filtro === 'todos' || filtro === 'gastos') && filaTotal('gastos')}
        {(filtro === 'todos' || filtro === 'ingresos') && filaTotal('ingresos')}
        {(filtro === 'todos' || filtro === 'recaudos') && filaTotal('recaudos')}
        {filtro === 'empleados' && (
          <>
            <tr className="caja-total empleado-total-prestamos">
              <th scope="row" colSpan={3}>Total préstamos</th>
              <td className="col-numero">{conSigno('−', emp.prestamos.total)}</td>
              {columnas === 5 && <td />}
            </tr>
            <tr className="caja-total empleado-total-abonos">
              <th scope="row" colSpan={3}>
                Total abonos
                {emp.abonos_nomina.cantidad > 0 && <small className="bloque empleado-total-nomina"><span className="chip empleado-nomina">Nómina</span> {pesos(emp.abonos_nomina.total)}</small>}
              </th>
              <td className="col-numero">{conSigno('+', emp.abonos_caja.total)}</td>
              {columnas === 5 && <td />}
            </tr>
          </>
        )}
      </tfoot>
    </table>
    </div>
      )}
      {ultima > 1 && <Paginacion pagina={paginaLista} onCambiar={setPagina} />}
    </div>
  )
}

function FilaMovimientoCaja({ m, conAccion, onAnular }: { m: MovimientoCaja; conAccion: boolean; onAnular?: (m: MovimientoCaja) => void }) {
  return (
    <tr className={m.anulacion ? 'reversado' : undefined}>
      <td className="mov-tipo" title={`${m.grupo_nombre} · ${m.categoria.nombre}`}><span className="mov-principal">{m.grupo_nombre}</span><span className="mov-etiquetas"><small>{m.categoria.nombre}</small>{m.anulacion && <Anulado />}</span></td>
      <Concepto principal={m.concepto} secundaria={[m.referencia && `Ref. ${m.referencia}`, m.usuario.name, formatearFechaHora(m.created_at)]} anulacion={m.anulacion} />
      <td title={m.cuenta.nombre}>{m.cuenta.nombre}</td>
      <td className="col-numero">{esIngreso(m) ? '+' : '−'}{pesos(m.valor)}</td>
      {conAccion && <td>{onAnular && !m.anulacion && <BotonFila variante="anular" soloIcono descripcion={`Anular ${m.concepto}`} onClick={() => onAnular(m)} />}</td>}
    </tr>
  )
}

/** S-76: recaudo de documento en la lista del día: documento y observación debajo, en pequeño. */
function FilaRecaudo({ r, dia, conAccion, onAnular }: { r: RecaudoDocumento; dia?: string; conAccion: boolean; onAnular?: (r: RecaudoDocumento) => void }) {
  return (
    <tr className={r.anulacion ? 'reversado recaudo-fila' : 'recaudo-fila'}>
      <td className="mov-tipo"><span className="mov-principal" title="Recaudo de cartera">Recaudo de cartera</span><span className="mov-etiquetas"><span className="chip chip-origen" title="Factura de Contapyme: solo se anota el cobro">SAS</span>{r.anulacion && <Anulado />}</span></td>
      {/* El recaudo SAS no guarda cliente ni número de recibo: la línea principal es su observación. */}
      <Concepto
        principal={r.observacion || 'Cobro anotado'}
        secundaria={[r.numero_documento && `${r.tipo_documento === 'remision' ? 'Remisión' : 'Factura'} ${r.numero_documento}`, r.usuario.name, cuando(r.created_at, dia)]}
        anulacion={r.anulacion}
      />
      <td title={r.cuenta.nombre}>{r.cuenta.nombre}</td>
      <td className="col-numero">+{pesos(r.valor)}</td>
      {conAccion && <td>{onAnular && !r.anulacion && <BotonFila variante="anular" soloIcono descripcion={`Anular el recaudo ${r.documento}`} onClick={() => onAnular(r)} />}</td>}
    </tr>
  )
}

const Anulado = () => <span className="chip chip-anulado">Anulado</span>

/** La columna de acciones nunca lleva texto largo: el motivo por el que no se puede anular va en el tooltip del candado. */
function Candado({ motivo }: { motivo: string }) {
  return <span className="mov-candado" role="img" aria-label={motivo} title={motivo}><Icono nombre="candado" /></span>
}

/**
 * S-105: abono de un cliente con cartera en el sistema («Henry») en la lista del día. Es un abono real
 * (ya cuenta en el recaudo del cuadre); «Anular» sigue la regla de S-104 que informa `puede_anular`: el
 * mostrador anula los de hoy y, de días anteriores, solo el administrador.
 */
function FilaAbonoCaja({ a, dia, conAccion, onAnular }: { a: Abono; dia?: string; conAccion: boolean; onAnular?: (a: Abono) => void }) {
  const anulado = a.anulado === true
  return (
    <tr className={anulado ? 'reversado recaudo-fila' : 'recaudo-fila'}>
      <td className="mov-tipo"><span className="mov-principal" title="Recaudo de cartera">Recaudo de cartera</span><span className="mov-etiquetas"><span className="chip chip-origen" title="Abono de un cliente con cartera en el sistema">Henry</span>{anulado && <Anulado />}</span></td>
      <Concepto
        principal={[a.cliente?.nombre ?? 'Cliente', a.recibo_id ? `Recibo #${a.recibo_id}` : null].filter(Boolean).join(' · ')}
        secundaria={[documentosDelAbono(a), a.referencia && `Ref. ${a.referencia}`, a.usuario?.name ?? '—', cuando(a.created_at, dia)]}
        anulacion={a.anulacion}
      />
      <td title={a.cuenta?.nombre ?? undefined}>{a.cuenta?.nombre ?? '—'}</td>
      <td className="col-numero">+{pesos(a.valor)}</td>
      {conAccion && (
        <td>
          {!anulado && onAnular && (a.puede_anular
            ? <BotonFila variante="anular" soloIcono descripcion={`Anular el abono de ${pesos(a.valor)} de ${a.cliente?.nombre ?? 'el cliente'}`} onClick={() => onAnular(a)} />
            : <Candado motivo="Solo el administrador puede anularlo" />)}
        </td>
      )}
    </tr>
  )
}

/**
 * RF-27: préstamo (−) o abono (+) de empleado en la lista del día. El abono por nómina lleva la marca
 * "Nómina": no suma al efectivo. Sin "Anular": solo el admin anula, desde la cuenta de empleados.
 */
function FilaEmpleado({ e, conAccion }: { e: MovimientoEmpleadoDia; conAccion: boolean }) {
  const prestamo = e.tipo === 'prestamo'
  const nomina = e.forma === 'nomina'
  return (
    <tr className={e.anulacion ? 'reversado empleado-fila' : 'empleado-fila'}>
      <td className="mov-tipo">
        <span className="mov-principal" title={prestamo ? 'Préstamo a empleado' : 'Abono de empleado'}>{prestamo ? 'Préstamo a empleado' : 'Abono de empleado'}</span>
        {(nomina || e.anulacion) && <span className="mov-etiquetas">{nomina && <span className="chip empleado-nomina">Nómina</span>}{e.anulacion && <Anulado />}</span>}
      </td>
      <Concepto principal={e.empleado.nombre} secundaria={[e.nota, e.usuario.name, formatearFechaHora(e.created_at)]} anulacion={e.anulacion} />
      <td>{e.cuenta?.nombre ?? '—'}</td>
      <td className={nomina ? 'col-numero empleado-valor-nomina' : 'col-numero'}>{prestamo ? '−' : '+'}{pesos(e.valor)}</td>
      {conAccion && <td />}
    </tr>
  )
}
