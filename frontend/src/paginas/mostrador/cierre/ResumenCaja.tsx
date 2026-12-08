import { useId, useState, type ReactNode } from 'react'
import { type FilaCuentaCaja, type Pagina, type ResumenCaja } from '../../../api/tipos'
import { useAuth } from '../../../auth/AuthProvider'
import Icono from '../../../componentes/Icono'
import Paginacion from '../../../componentes/Paginacion'
import { pesos } from '../../../componentes/numeros'
import TablaBilleteras from '../../../componentes/caja/TablaBilleteras'

const POR_PAGINA_CUENTAS = 5

const CAMPOS_CUENTA = ['ventas', 'ventas_papelito', 'recaudo', 'otros_ingresos', 'ingresos_mostrador', 'ingresos_externos', 'pagos_proveedores', 'egresos', 'devoluciones', 'neto'] as const

/**
 * Resumen por cuenta: por defecto solo las cuentas con algún valor distinto de 0. La aclaración de
 * qué cuenta para la meta va en un botón de información (popover accesible con teclado).
 */
export function ResumenPorCuenta({ resumen: r }: { resumen: ResumenCaja }) {
  // S-88: el dueño de las billeteras es del admin y del contable; el mostrador no lo ve.
  const { usuario } = useAuth()
  const verDueno = usuario?.rol === 'admin' || usuario?.rol === 'contable'
  const [todas, setTodas] = useState(false)
  const [pagina, setPagina] = useState(1)
  const conValor = r.cuentas.filter((c) => CAMPOS_CUENTA.some((k) => Number(c[k] ?? 0) !== 0)
    || Number(c.abonos_empleados ?? 0) !== 0 || Number(c.prestamos_empleados ?? 0) !== 0)
  const filas = todas ? r.cuentas : conValor
  const total = filas.length
  const ultima = Math.max(1, Math.ceil(total / POR_PAGINA_CUENTAS))
  const actual = Math.min(Math.max(1, pagina), ultima)
  const corte = filas.slice((actual - 1) * POR_PAGINA_CUENTAS, actual * POR_PAGINA_CUENTAS)
  const paginaLista: Pagina<ResumenCaja['cuentas'][number]> = { data: corte, current_page: actual, last_page: ultima, total }

  return (
    <div className="caja-por-cuenta">
      <div className="caja-por-cuenta-titulo">
        <h3>Resumen por cuenta</h3>
        <InfoCaja etiqueta="Qué cuenta para la meta">
          {r.cuadre_por_registro
            ? <>La meta cuenta lo que se recibe: el efectivo del día (con los recaudos en efectivo) y lo recibido por cuentas. Las ventas descargadas, las ventas a crédito (<strong>{pesos(r.ventas_credito)}</strong> hoy), los ingresos externos, los movimientos de empleados y los gastos no cuentan.</>
            : <>Ventas a crédito del día: <strong>{pesos(r.ventas_credito)}</strong> (cuentan para la meta, no entran a ninguna cuenta). El recaudo de cartera y los ingresos externos no cuentan para la meta.</>}
        </InfoCaja>
        <span className="caja-credito">Crédito del día <strong>{pesos(r.ventas_credito)}</strong></span>
      </div>
      {filas.length === 0 ? <p className="vacio caja-vacio">Sin movimiento por cuenta</p> : (
        <div className="tabla-desplazable caja-tabla-marco">
        <table className="tabla-caja tabla-por-cuenta">
          <caption className="solo-lector">Movimiento del día por cuenta</caption>
          <colgroup><col className="col-cuenta" /><col className="col-valor" /><col className="col-valor" /><col className="col-valor" /></colgroup>
          <thead>
            <tr><th scope="col">Cuenta</th><th scope="col" className="col-numero">Entradas</th><th scope="col" className="col-numero">Salidas</th><th scope="col" className="col-numero">Neto</th></tr>
          </thead>
          {corte.map((c) => <FilaCuenta key={c.cuenta_pago_id ?? 'sin'} c={c} verDueno={verDueno} />)}
        </table>
        </div>
      )}
      {ultima > 1 && <Paginacion pagina={paginaLista} onCambiar={setPagina} />}
      {conValor.length < r.cuentas.length && (
        <button type="button" className="secundario boton-44 caja-ver-cuentas" onClick={() => { setTodas((t) => !t); setPagina(1) }}>{todas ? 'Ver solo las cuentas con movimiento' : 'Ver todas las cuentas'}</button>
      )}
      {verDueno && <TablaBilleteras grupos={r.billeteras ?? []} etiquetaNeto="Movimiento del día" />}
    </div>
  )
}

/** Tipos de movimiento de una cuenta, con su signo: los que no tienen valor no se muestran en el desglose. */
const ENTRADAS: Array<[keyof FilaCuentaCaja, string]> = [
  ['ventas', 'Ventas'], ['ventas_papelito', 'Ventas en efectivo (total diario)'], ['ingresos_mostrador', 'Ingresos de mostrador'], ['otros_ingresos', 'Otros ingresos'],
  ['ingresos_externos', 'Ingresos externos'], ['recaudo', 'Recaudo de cartera'], ['abonos_empleados', 'Abonos de empleados'],
]
const SALIDAS: Array<[keyof FilaCuentaCaja, string]> = [
  ['egresos', 'Gastos'], ['pagos_proveedores', 'Pagos a proveedores'], ['devoluciones', 'Devoluciones'], ['prestamos_empleados', 'Préstamos a empleados'],
]
const valorDe = (c: FilaCuentaCaja, k: keyof FilaCuentaCaja) => Number(c[k] ?? 0)

/**
 * RF-26: una cuenta = una fila con Entradas, Salidas y Neto; el chevron despliega, debajo, el desglose por tipo de movimiento
 * (solo los que tienen valor). Tabla de ancho fijo: sin scroll horizontal; los nombres largos llevan «…» y title.
 */
function FilaCuenta({ c, verDueno }: { c: FilaCuentaCaja; verDueno: boolean }) {
  const [abierta, setAbierta] = useState(false)
  const id = useId()
  const entradas = ENTRADAS.reduce((t, [k]) => t + valorDe(c, k), 0)
  const salidas = SALIDAS.reduce((t, [k]) => t + valorDe(c, k), 0)
  const detalle = [...ENTRADAS.map(([k, n]) => ({ k, n, signo: '+' })), ...SALIDAS.map(([k, n]) => ({ k, n, signo: '−' }))].filter((f) => valorDe(c, f.k) !== 0)
  return (
    <tbody>
      <tr>
        <th scope="row" className="celda-cuenta">
          <button type="button" className="boton-despliegue" aria-expanded={abierta} aria-controls={id} aria-label={`${abierta ? 'Ocultar' : 'Ver'} el desglose de ${c.nombre}`} disabled={detalle.length === 0} onClick={() => setAbierta((v) => !v)}>
            <Icono nombre="chevron" />
          </button>
          <span className="texto-cuenta" title={c.nombre}>{c.nombre}</span>
          {verDueno && c.propietario && <small className="bloque texto-cuenta" title={c.propietario}>{c.propietario}</small>}
          {c.ventas_sin_detalle && Number(c.ventas_sin_detalle) > 0 && <small className="bloque">Incluye {pesos(c.ventas_sin_detalle)} de ventas sin detalle de pago</small>}
        </th>
        <td className="col-numero">{pesos(entradas)}</td>
        <td className="col-numero">{pesos(salidas)}</td>
        <td className="col-numero"><strong>{pesos(c.neto)}</strong></td>
      </tr>
      {abierta && detalle.map((f, i) => (
        <tr key={f.k} className="fila-desglose" id={i === 0 ? id : undefined}>
          <td className="texto-cuenta" title={f.n}>{f.n}</td>
          <td className="col-numero">{f.signo === '+' ? pesos(valorDe(c, f.k)) : ''}</td>
          <td className="col-numero">{f.signo === '−' ? pesos(valorDe(c, f.k)) : ''}</td>
          <td />
        </tr>
      ))}
    </tbody>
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
  )
}
