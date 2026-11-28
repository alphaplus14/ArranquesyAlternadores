import { useMemo, useState } from 'react'
import { type MovimientoCaja, type MovimientoEmpleadoDia, type RecaudoDocumento, type ResumenCaja } from '../../../api/tipos'
import BotonFila from '../../../componentes/BotonFila'
import ControlSegmentado from '../../../componentes/ControlSegmentado'
import { pesos } from '../../../componentes/numeros'
import { formatearFechaHora } from '../../../utilidades/fechas'

type FiltroMovimientos = 'todos' | 'gastos' | 'ingresos' | 'recaudos' | 'empleados'

/** S-76: una fila de la lista: movimiento de caja, recaudo de documento o (RF-27) préstamo o abono de empleado, en orden de registro. */
type FilaMovimiento = { clase: 'movimiento'; m: MovimientoCaja } | { clase: 'recaudo'; r: RecaudoDocumento } | { clase: 'empleado'; e: MovimientoEmpleadoDia }

const creadaEn = (f: FilaMovimiento) => (f.clase === 'movimiento' ? f.m.created_at : f.clase === 'recaudo' ? f.r.created_at : f.e.created_at)

const esIngreso = (m: MovimientoCaja) => m.grupo === 'otro_ingreso' || m.grupo === 'ingreso_externo'

/** "−$ 20.000" / "+$ 200.000"; en cero, sin signo. */
const conSigno = (signo: '−' | '+', valor: string) => (Number(valor) === 0 ? pesos(valor) : `${signo}${pesos(valor)}`)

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
export function ListaMovimientos({ movimientos, recaudos, movimientosEmpleado, totales, onAnular, onAnularRecaudo }: {
  movimientos: MovimientoCaja[]
  recaudos: RecaudoDocumento[]
  movimientosEmpleado: MovimientoEmpleadoDia[]
  totales?: ResumenCaja['totales_movimientos']
  onAnular?: (m: MovimientoCaja) => void
  onAnularRecaudo?: (r: RecaudoDocumento) => void
}) {
  const [filtro, setFiltro] = useState<FiltroMovimientos>('todos')
  const gastos = totales?.gastos ?? { cantidad: 0, total: '0' }
  const ingresos = totales?.ingresos ?? { cantidad: 0, total: '0' }
  const totalRecaudos = totales?.recaudos ?? { cantidad: 0, total: '0' }
  // RF-27: préstamos y abonos de empleados (sin anulados); ni gasto ni ingreso.
  const cero = { cantidad: 0, total: '0' }
  const emp = totales?.empleados ?? { prestamos: cero, abonos_caja: cero, abonos_nomina: cero }
  const cantidadEmpleados = emp.prestamos.cantidad + emp.abonos_caja.cantidad + emp.abonos_nomina.cantidad
  // S-76: movimientos, recaudos y movimientos de empleados en una sola lista, por hora de registro.
  const filas = useMemo<FilaMovimiento[]>(() => [
    ...movimientos.map((m) => ({ clase: 'movimiento' as const, m })),
    ...recaudos.map((r) => ({ clase: 'recaudo' as const, r })),
    ...movimientosEmpleado.map((e) => ({ clase: 'empleado' as const, e })),
  ].sort((a, b) => {
    const x = creadaEn(a)
    const y = creadaEn(b)
    return x < y ? -1 : x > y ? 1 : 0
  }), [movimientos, recaudos, movimientosEmpleado])
  const visibles = filtro === 'todos' ? filas : filas.filter((f) => (
    filtro === 'recaudos' ? f.clase === 'recaudo'
      : filtro === 'empleados' ? f.clase === 'empleado'
        : f.clase === 'movimiento' && esIngreso(f.m) === (filtro === 'ingresos')
  ))
  const columnas = onAnular || onAnularRecaudo ? 5 : 4
  const filaTotal = (tipo: 'gastos' | 'ingresos' | 'recaudos') => (
    <tr key={tipo} className={`caja-total caja-total-${tipo}`}>
      <th scope="row" colSpan={3}>{tipo === 'gastos' ? 'Total gastos' : tipo === 'ingresos' ? 'Total ingresos' : 'Total recaudos'}</th>
      <td className="col-numero">{tipo === 'gastos' ? conSigno('−', gastos.total) : conSigno('+', (tipo === 'ingresos' ? ingresos : totalRecaudos).total)}</td>
      {columnas === 5 && <td />}
    </tr>
  )

  return (
    <div className="caja-movimientos">
      <div className="caja-filtro">
        <ControlSegmentado<FiltroMovimientos>
          id="caja-filtro-movimientos"
          etiqueta="Mostrar"
          valor={filtro}
          onCambio={setFiltro}
          opciones={[
            { valor: 'todos', texto: `Todos (${gastos.cantidad + ingresos.cantidad + totalRecaudos.cantidad + cantidadEmpleados})` },
            { valor: 'gastos', texto: <>Gastos ({gastos.cantidad}) · <span className="caja-gasto">{conSigno('−', gastos.total)}</span></> },
            { valor: 'ingresos', texto: <>Ingresos ({ingresos.cantidad}) · <span className="caja-ingreso">{conSigno('+', ingresos.total)}</span></> },
            { valor: 'recaudos', texto: <>Recaudos ({totalRecaudos.cantidad}) · <span className="caja-ingreso">{conSigno('+', totalRecaudos.total)}</span></> },
            { valor: 'empleados', texto: `Empleados (${cantidadEmpleados})` },
          ]}
        />
      </div>
      {visibles.length === 0 ? <p className="vacio caja-vacio">{VACIO_POR_FILTRO[filtro]}</p> : (
    <table className="tabla-caja caja-tabla-movimientos">
      <caption className="solo-lector">Movimientos de caja del día</caption>
      <thead><tr><th>Tipo</th><th>Concepto</th><th>Cuenta</th><th className="col-numero">Valor</th>{columnas === 5 && <th><span className="solo-lector">Acción</span></th>}</tr></thead>
      <tbody>
        {visibles.map((f) => f.clase === 'recaudo' ? (
          <FilaRecaudo key={`r-${f.r.id}`} r={f.r} conAccion={columnas === 5} onAnular={onAnularRecaudo} />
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
      )}
    </div>
  )
}

function FilaMovimientoCaja({ m, conAccion, onAnular }: { m: MovimientoCaja; conAccion: boolean; onAnular?: (m: MovimientoCaja) => void }) {
  return (
    <tr className={m.anulacion ? 'reversado' : undefined}>
      <td>{m.grupo_nombre}<small className="bloque">{m.categoria.nombre}</small></td>
      <td>
        {m.concepto}{m.referencia && <small className="bloque">Ref. {m.referencia}</small>}
        <small className="bloque">{m.usuario.name} · {formatearFechaHora(m.created_at)}</small>
        {m.anulacion && <small className="bloque">Anulado por {m.anulacion.usuario?.name ?? '—'}: «{m.anulacion.motivo}»</small>}
      </td>
      <td>{m.cuenta.nombre}</td>
      <td className="col-numero">{esIngreso(m) ? '+' : '−'}{pesos(m.valor)}</td>
      {conAccion && <td>{onAnular && !m.anulacion && <BotonFila variante="anular" compacto descripcion={`Anular ${m.concepto}`} onClick={() => onAnular(m)} />}</td>}
    </tr>
  )
}

/** S-76: recaudo de documento en la lista del día: documento y observación debajo, en pequeño. */
function FilaRecaudo({ r, conAccion, onAnular }: { r: RecaudoDocumento; conAccion: boolean; onAnular?: (r: RecaudoDocumento) => void }) {
  return (
    <tr className={r.anulacion ? 'reversado recaudo-fila' : 'recaudo-fila'}>
      <td>Recaudo de cartera<small className="bloque">{r.documento}</small></td>
      <td>
        {r.observacion && <span className="recaudo-observacion">{r.observacion}</span>}
        <small className="bloque">{r.usuario.name} · {formatearFechaHora(r.created_at)}</small>
        {r.anulacion && <small className="bloque">Anulado por {r.anulacion.usuario?.name ?? '—'}: «{r.anulacion.motivo}»</small>}
      </td>
      <td>{r.cuenta.nombre}</td>
      <td className="col-numero">+{pesos(r.valor)}</td>
      {conAccion && <td>{onAnular && !r.anulacion && <BotonFila variante="anular" compacto descripcion={`Anular el recaudo ${r.documento}`} onClick={() => onAnular(r)} />}</td>}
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
      <td>
        {prestamo ? 'Préstamo a empleado' : 'Abono de empleado'}
        {nomina && <small className="bloque"><span className="chip empleado-nomina">Nómina</span></small>}
      </td>
      <td>
        {e.empleado.nombre}
        {e.nota && <small className="bloque">{e.nota}</small>}
        <small className="bloque">{e.usuario.name} · {formatearFechaHora(e.created_at)}</small>
        {e.anulacion && <small className="bloque">Anulado por {e.anulacion.usuario?.name ?? '—'}: «{e.anulacion.motivo}»</small>}
      </td>
      <td>{e.cuenta?.nombre ?? '—'}</td>
      <td className={nomina ? 'col-numero empleado-valor-nomina' : 'col-numero'}>{prestamo ? '−' : '+'}{pesos(e.valor)}</td>
      {conAccion && <td />}
    </tr>
  )
}
