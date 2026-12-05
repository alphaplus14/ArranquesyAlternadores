import { useId, type ReactNode } from 'react'
import { type ResumenCaja } from '../../../api/tipos'
import { calcularVentas } from './calculoVentas'
import { pesos } from '../../../componentes/numeros'

function Plegable({ titulo, subtitulo, children }: { titulo: string; subtitulo?: string; children: ReactNode }) {
  const id = useId()
  return (
    <details className="cuadre-plegable" id={id}>
      <summary>{titulo}{subtitulo && <small className="cuadre-plegable-sub">{subtitulo}</small>}</summary>
      <div className="cuadre-plegable-cuerpo">{children}</div>
    </details>
  )
}

/** Resultado destacado y las dos secciones plegadas («Cómo se calcula» y «Para revisar»), solo informativas. */
export function CuadreVentas({ resumen: r, contado, ventasAbiertas }: { resumen: ResumenCaja; contado: number | null; ventasAbiertas?: number }) {
  const c = r.cuadre_dia
  if (!r.cuadre_por_registro || !c) return null
  const v = calcularVentas(r, contado)
  const abonosEmpleados = Number(c.abonos_empleados_efectivo ?? 0)
  const prestamosEmpleados = Number(c.prestamos_empleados_efectivo ?? 0)
  const aparte = r.aparte
  // S-164: con la meta sin recaudos los textos de «incluye recaudos» ya no aplican y «Cómo se calcula» resta los recaudos.
  const sinRecaudos = r.meta_sin_recaudos === true
  const abiertas = ventasAbiertas ?? r.ventas_abiertas_con_items ?? 0
  // El comparativo usa las ventas reales calculadas con el contado; sin contado, no hay con qué comparar.
  const escaneadas = r.comparativo_ventas ? Number(r.comparativo_ventas.ventas_escaneadas) : null
  return (
    <>
      <div className="cuadre-resultado" role="group" aria-label="Ventas en efectivo del día (calculado)">
        <span className="cuadre-resultado-etiqueta">Ventas en efectivo del día (calculado)</span>
        <strong className="cuadre-resultado-valor">{v ? pesos(v.efectivo) : '—'}</strong>
        {!sinRecaudos && <small className="cuadre-resultado-nota">Incluye recaudos en efectivo.</small>}
      </div>

      {/* Zona central con scroll propio: el resultado (arriba) y «Agregar observación» / «Cerrar día» (abajo) no se mueven. */}
      <div className="cuadre-zona-scroll">
      <Plegable titulo="Cómo se calcula">
        {!sinRecaudos && <p className="ayuda">Las ventas en efectivo incluyen los recaudos en efectivo; los recaudos por cuenta van en «Ventas por bancos y otras cuentas».</p>}
        <dl className="desglose-efectivo">
          <div><dt>Contado</dt><dd>{v ? pesos(v.contado) : '—'}</dd></div>
          <div><dt>− Base fija</dt><dd>{pesos(c.base)}</dd></div>
          {sinRecaudos ? (
            <>
              {/* S-164: solo las líneas de ajuste con valor; Contado, Base fija y los resultados siempre. */}
              {Number(c.recaudos_efectivo ?? 0) !== 0 && <div><dt>− Recaudos (efectivo)</dt><dd>{pesos(c.recaudos_efectivo ?? 0)}</dd></div>}
              {Number(c.ingresos_externos) !== 0 && <div><dt>− Caja General</dt><dd>{pesos(c.ingresos_externos)}</dd></div>}
              {abonosEmpleados !== 0 && <div><dt>− Abonos de empleados</dt><dd>{pesos(abonosEmpleados)}</dd></div>}
              {Number(c.gastos) !== 0 && <div><dt>+ Gastos en efectivo</dt><dd>{pesos(c.gastos)}</dd></div>}
              {prestamosEmpleados !== 0 && <div><dt>+ Préstamos a empleados</dt><dd>{pesos(prestamosEmpleados)}</dd></div>}
            </>
          ) : (
            <>
              {/* S-162: solo las líneas con movimientos; Contado, Base fija y los resultados siempre. */}
              {Number(c.ingresos_externos) !== 0 && <div><dt>− Efectivo externo (Caja General)</dt><dd>{pesos(c.ingresos_externos)}</dd></div>}
              {abonosEmpleados !== 0 && <div><dt>− Abonos de empleados en efectivo</dt><dd>{pesos(abonosEmpleados)}</dd></div>}
              {Number(c.gastos) !== 0 && <div><dt>+ Gastos en efectivo</dt><dd>{pesos(c.gastos)}</dd></div>}
              {prestamosEmpleados !== 0 && <div><dt>+ Préstamos a empleados en efectivo</dt><dd>{pesos(prestamosEmpleados)}</dd></div>}
            </>
          )}
          <div className="subtotal"><dt>= Ventas en efectivo</dt><dd>{v ? pesos(v.efectivo) : '—'}</dd></div>
          <div><dt>+ Ventas por bancos y otras cuentas</dt><dd>{pesos(c.ventas_reales.otras_cuentas.total)}</dd></div>
          <div><dt>+ Ventas a crédito</dt><dd>{pesos(c.ventas_reales.credito)}</dd></div>
          <div className="total"><dt>{sinRecaudos ? '= Ventas reales (meta)' : '= Ventas reales'}</dt><dd>{v ? pesos(v.reales) : '—'}</dd></div>
        </dl>
      </Plegable>

      <Plegable titulo="Para revisar" subtitulo="No afecta el cierre">
        <h4>Ventas del sistema vs. reales</h4>
        <dl className="desglose-efectivo">
          <div><dt>Ventas descargadas en el sistema (contado + crédito)</dt><dd>{escaneadas !== null ? pesos(escaneadas) : '—'}</dd></div>
          <div><dt>Ventas reales</dt><dd>{v ? pesos(v.reales) : '—'}</dd></div>
          <div className="subtotal"><dt>Diferencia (descargadas − reales)</dt><dd>{v && escaneadas !== null ? pesos(escaneadas - v.reales) : '—'}</dd></div>
        </dl>
        <p className="ayuda">Puede diferir por precios, crédito, SAS/Henry o ítems aún sin descargar. No bloquea el cierre.</p>
        {aparte && (
          <div role="group" aria-label="Cobros y pagos del día">
            <h4>Cobros y pagos del día</h4>
            <dl className="desglose-efectivo">
              <div><dt>Recaudos de cartera</dt><dd>{pesos(aparte.recaudos_cartera.total)}</dd></div>
              <div className="caja-aparte-detalle"><dt>· en efectivo / otras cuentas</dt><dd>{pesos(aparte.recaudos_cartera.efectivo)} / {pesos(aparte.recaudos_cartera.otras_cuentas)}</dd></div>
            </dl>
            <p className="ayuda">{sinRecaudos ? 'No son ventas: no suman a la meta.' : 'Ya están incluidos en las ventas del día y en la meta.'}</p>
            <dl className="desglose-efectivo">
              <div><dt>Pagos a proveedores</dt><dd>{pesos(aparte.pagos_proveedores.total)}</dd></div>
              <div className="caja-aparte-detalle"><dt>· en efectivo / otras cuentas</dt><dd>{pesos(aparte.pagos_proveedores.efectivo)} / {pesos(aparte.pagos_proveedores.otras_cuentas)}</dd></div>
            </dl>
          </div>
        )}
        {abiertas > 0 && (
          <p className="aviso atencion" role="status">
            Hay {abiertas} {abiertas === 1 ? 'venta abierta con ítems' : 'ventas abiertas con ítems'} sin cerrar. No impide cerrar la caja, pero todavía no cuenta en las ventas descargadas.
          </p>
        )}
      </Plegable>
      </div>
    </>
  )
}
