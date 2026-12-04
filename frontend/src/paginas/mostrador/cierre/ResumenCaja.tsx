import { useId, useState, type ReactNode } from 'react'
import { type ResumenCaja } from '../../../api/tipos'
import { useAuth } from '../../../auth/AuthProvider'
import Icono from '../../../componentes/Icono'
import { pesos } from '../../../componentes/numeros'
import TablaBilleteras from '../../../componentes/caja/TablaBilleteras'

const CAMPOS_CUENTA = ['ventas', 'recaudo', 'otros_ingresos', 'ingresos_mostrador', 'ingresos_externos', 'pagos_proveedores', 'egresos', 'devoluciones', 'neto'] as const

/**
 * Resumen por cuenta: por defecto solo las cuentas con algún valor distinto de 0. La aclaración de
 * qué cuenta para la meta va en un botón de información (popover accesible con teclado).
 */
export function ResumenPorCuenta({ resumen: r }: { resumen: ResumenCaja }) {
  // S-88: el dueño de las billeteras es del admin y del contable; el mostrador no lo ve.
  const { usuario } = useAuth()
  const verDueno = usuario?.rol === 'admin' || usuario?.rol === 'contable'
  const [todas, setTodas] = useState(false)
  const conValor = r.cuentas.filter((c) => CAMPOS_CUENTA.some((k) => Number(c[k] ?? 0) !== 0)
    || Number(c.abonos_empleados ?? 0) !== 0 || Number(c.prestamos_empleados ?? 0) !== 0)
  const filas = todas ? r.cuentas : conValor

  return (
    <div className="caja-por-cuenta">
      <div className="caja-por-cuenta-titulo">
        <h3>Resumen por cuenta</h3>
        <InfoCaja etiqueta="Qué cuenta para la meta">
          Ventas a crédito del día: <strong>{pesos(r.ventas_credito)}</strong> (cuentan para la meta, no entran a ninguna cuenta). El recaudo de cartera y los ingresos externos no cuentan para la meta.
        </InfoCaja>
        <span className="caja-credito">Crédito del día <strong>{pesos(r.ventas_credito)}</strong></span>
      </div>
      {filas.length === 0 ? <p className="vacio caja-vacio">Sin movimiento por cuenta</p> : (
        <table className="tabla-caja">
          <caption className="solo-lector">Movimiento del día por cuenta</caption>
          <thead>
            <tr>
              <th>Cuenta</th><th className="col-numero">Ventas</th><th className="col-numero">Recaudo cartera</th><th className="col-numero">Otros ingresos</th><th className="col-numero">Ingresos de mostrador</th>
              <th className="col-numero">Ingresos externos</th><th className="col-numero">Pagos a proveedores</th><th className="col-numero">Egresos</th>
              <th className="col-numero">Devoluciones</th><th className="col-numero">Neto</th>
            </tr>
          </thead>
          <tbody>
            {filas.map((c) => (
              <tr key={c.cuenta_pago_id ?? 'sin'}>
                <td>{c.nombre}{verDueno && c.propietario && <small className="bloque">{c.propietario}</small>}{c.ventas_sin_detalle && Number(c.ventas_sin_detalle) > 0 && <small className="bloque">Incluye {pesos(c.ventas_sin_detalle)} de ventas sin detalle de pago</small>}</td>
                <td className="col-numero">{pesos(c.ventas)}</td>
                <td className="col-numero">{pesos(c.recaudo)}</td>
                <td className="col-numero">{pesos(c.otros_ingresos)}</td>
                <td className="col-numero">{pesos(c.ingresos_mostrador ?? 0)}</td>
                <td className="col-numero">{pesos(c.ingresos_externos)}</td>
                <td className="col-numero">{pesos(c.pagos_proveedores)}</td>
                <td className="col-numero">{pesos(c.egresos)}</td>
                <td className="col-numero">{pesos(c.devoluciones)}</td>
                <td className="col-numero"><strong>{pesos(c.neto)}</strong></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {conValor.length < r.cuentas.length && (
        <button type="button" className="secundario boton-44 caja-ver-cuentas" onClick={() => setTodas((t) => !t)}>{todas ? 'Ver solo las cuentas con movimiento' : 'Ver todas las cuentas'}</button>
      )}
      {verDueno && <TablaBilleteras grupos={r.billeteras ?? []} etiquetaNeto="Movimiento del día" />}
    </div>
  )
}

/** Botón "i" con un popover de texto: se abre con clic o teclado y se cierra con Esc o al salir. */
function InfoCaja({ etiqueta, children }: { etiqueta: string; children: ReactNode }) {
  const [abierto, setAbierto] = useState(false)
  const id = useId()
  return (
    <span className="caja-info" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setAbierto(false) }}>
      <button
        type="button"
        className="caja-info-boton"
        aria-label={etiqueta}
        aria-expanded={abierto}
        aria-controls={id}
        onClick={() => setAbierto((a) => !a)}
        onKeyDown={(e) => { if (e.key === 'Escape' && abierto) { e.stopPropagation(); setAbierto(false) } }}
      >i</button>
      {abierto && <span id={id} role="note" className="caja-info-popover">{children}</span>}
    </span>
  )
}

/** Tres líneas visibles (neto, apertura, esperado) y el detalle del efectivo plegado. */
/** S-101: «Ver detalle» es un botón secundario con flecha que gira; el desglose se abre debajo. */
export function DesgloseEfectivo({ resumen: r }: { resumen: ResumenCaja }) {
  const [detalle, setDetalle] = useState(false)
  return (
    <>
      <dl className="desglose-efectivo caja-desglose">
        <div className="subtotal"><dt>Efectivo neto del día</dt><dd>{pesos(r.efectivo.neto)}</dd></div>
        <div><dt>+ Apertura de la caja (base)</dt><dd>{r.apertura ? pesos(r.apertura.valor) : '—'}</dd></div>
        <div className="total"><dt>Efectivo esperado (cuadre)</dt><dd>{r.efectivo_esperado !== null ? pesos(r.efectivo_esperado) : '—'}</dd></div>
        {/* S-143: la base ya está dentro de la apertura; en el cajón debe haber el esperado. */}
        <div className="caja-cajon"><dt>En el cajón debe haber</dt><dd>{r.efectivo_en_cajon_esperado !== null ? pesos(r.efectivo_en_cajon_esperado) : '—'}</dd></div>
      </dl>
      <button type="button" className="secundario boton-44 caja-ver-detalle" aria-expanded={detalle} aria-controls="caja-detalle-efectivo" onClick={() => setDetalle((v) => !v)}>
        <Icono nombre="chevron" />
        {detalle ? 'Ocultar detalle' : 'Ver detalle'}
      </button>
      {detalle && (
        <dl className="desglose-efectivo caja-desglose-detalle" id="caja-detalle-efectivo">
          <div><dt>Ventas en efectivo</dt><dd>{pesos(r.efectivo.ventas)}</dd></div>
          <div><dt>+ Recaudo de cartera en efectivo</dt><dd>{pesos(r.efectivo.recaudo)}</dd></div>
          <div><dt>+ Otros ingresos en efectivo</dt><dd>{pesos(r.efectivo.otros_ingresos)}</dd></div>
          {r.efectivo.ingresos_mostrador !== undefined && <div><dt>+ Ingresos de mostrador en efectivo</dt><dd>{pesos(r.efectivo.ingresos_mostrador)}</dd></div>}
          <div><dt>+ Ingresos externos</dt><dd>{pesos(r.efectivo.ingresos_externos)}</dd></div>
          {r.efectivo.abonos_empleados !== undefined && <div><dt>+ Abonos de empleados en efectivo</dt><dd>{pesos(r.efectivo.abonos_empleados)}</dd></div>}
          <div><dt>− Devoluciones de contado</dt><dd>{pesos(r.efectivo.devoluciones)}</dd></div>
          <div><dt>− Pagos a proveedores en efectivo</dt><dd>{pesos(r.efectivo.pagos_proveedores)}</dd></div>
          <div><dt>− Egresos (gastos, fijos y cuotas)</dt><dd>{pesos(r.efectivo.egresos)}</dd></div>
          {r.efectivo.prestamos_empleados !== undefined && <div><dt>− Préstamos a empleados</dt><dd>{pesos(r.efectivo.prestamos_empleados)}</dd></div>}
        </dl>
      )}
    </>
  const c = r.cuadre_dia
  // S-157: con el cuadre por registro no hay «efectivo esperado» ni «neto del día»: papelito + efectivo externo − gastos = saldo en caja.
  if (r.cuadre_por_registro && c) {
    return (
      <dl className="desglose-efectivo caja-desglose caja-saldo">
        <div><dt>Ventas en efectivo (papelito)</dt><dd>{pesos(c.papelito)}</dd></div>
        {Number(c.ingresos_mostrador_efectivo) !== 0 && <div><dt>+ Ingresos de mostrador en efectivo</dt><dd>{pesos(c.ingresos_mostrador_efectivo)}</dd></div>}
        <div><dt>+ Efectivo externo (Caja General)</dt><dd>{pesos(c.ingresos_externos)}</dd></div>
        <div><dt>− Gastos del día</dt><dd>{pesos(c.gastos)}</dd></div>
        {Number(c.empleados_neto) !== 0 && <div><dt>+/− Empleados (efectivo)</dt><dd>{pesos(c.empleados_neto)}</dd></div>}
        <div className="subtotal"><dt>= Saldo en caja</dt><dd>{pesos(c.saldo_en_caja)}</dd></div>
        <div className="caja-base"><dt>+ Base fija</dt><dd>{pesos(c.base)}</dd></div>
        <div className="total caja-cajon"><dt>En el cajón debe haber</dt><dd>{pesos(c.efectivo_esperado)}</dd></div>
      </dl>
    )
  }
  )
}
