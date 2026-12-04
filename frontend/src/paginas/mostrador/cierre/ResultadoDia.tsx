import { type ResumenCaja } from '../../../api/tipos'
import { pesos } from '../../../componentes/numeros'

/**
 * RF-25 (S-157, provisional): bloque de resultado del cuadre por registro, calculado por el servidor, con la estructura del Excel:
 * saldo en caja (papelito + efectivo externo − gastos), arqueo (contado − base − saldo), ventas reales, un comparativo SOLO
 * informativo frente a las ventas escaneadas y «Aparte» (recaudos y pagos a proveedores, que no entran al cuadre del cajón).
 */
export function ResultadoDia({ resumen: r, ventasAbiertas }: { resumen: ResumenCaja; ventasAbiertas?: number }) {
  const c = r.cuadre_dia
  const cmp = r.comparativo_ventas
  const aparte = r.aparte
  const abiertas = ventasAbiertas ?? r.ventas_abiertas_con_items ?? 0
  if (!r.cuadre_por_registro || !c) return null
  const diferencia = c.arqueo === null ? null : Number(c.arqueo)
  return (
    <section className="caja-resultado" aria-label="Resultado del día">
      <h3>Saldo en caja y arqueo</h3>
      <dl className="desglose-efectivo caja-resultado-detalle">
        <div><dt>Ventas en efectivo del día (papelito)</dt><dd>{pesos(c.papelito)}</dd></div>
        {Number(c.ingresos_mostrador_efectivo) !== 0 && <div><dt>+ Ingresos de mostrador en efectivo</dt><dd>{pesos(c.ingresos_mostrador_efectivo)}</dd></div>}
        <div><dt>+ Efectivo externo (Caja General)</dt><dd>{pesos(c.ingresos_externos)}</dd></div>
        <div><dt>− Gastos del día</dt><dd>{pesos(c.gastos)}</dd></div>
        {Number(c.empleados_neto) !== 0 && <div><dt>+/− Empleados (efectivo)</dt><dd>{pesos(c.empleados_neto)}</dd></div>}
        <div className="total"><dt>Saldo en caja</dt><dd>{pesos(c.saldo_en_caja)}</dd></div>
        <div><dt>+ Base de caja (se queda en el cajón)</dt><dd>{pesos(c.base)}</dd></div>
        <div className="subtotal"><dt>= Efectivo esperado en el cajón</dt><dd>{pesos(c.efectivo_esperado)}</dd></div>
        <div><dt>Efectivo contado (todo el cajón)</dt><dd>{c.efectivo_contado !== null ? pesos(c.efectivo_contado) : <span className="ayuda">se cuenta al cerrar</span>}</dd></div>
        <div className={`total caja-arqueo${diferencia === null ? '' : diferencia === 0 ? ' cuadra' : ' descuadra'}`}>
          <dt>Arqueo (contado − esperado)</dt>
          <dd>{c.arqueo !== null ? pesos(c.arqueo) : '—'}</dd>
        </div>
      </dl>

      <h3>Ventas reales</h3>
      <dl className="desglose-efectivo">
        <div><dt>Ventas en efectivo (papelito)</dt><dd>{pesos(c.ventas_reales.papelito)}</dd></div>
        {Number(c.ventas_reales.ingresos_mostrador_efectivo) !== 0 && <div><dt>+ Ingresos de mostrador en efectivo</dt><dd>{pesos(c.ventas_reales.ingresos_mostrador_efectivo)}</dd></div>}
        <div><dt>+ Ventas por bancos y otras cuentas</dt><dd>{pesos(c.ventas_reales.otras_cuentas.total)}</dd></div>
        <div><dt>+ Ventas a crédito</dt><dd>{pesos(c.ventas_reales.credito)}</dd></div>
        <div className="total"><dt>Ventas reales</dt><dd>{pesos(c.ventas_reales.total)}</dd></div>
      </dl>

      {cmp && (
        <div className="caja-comparativo" role="group" aria-label="Comparativo informativo">
          <h4>Comparativo (solo informativo)</h4>
          <dl className="desglose-efectivo">
            <div><dt>Ventas escaneadas en el sistema (contado + crédito)</dt><dd>{pesos(cmp.ventas_escaneadas)}</dd></div>
            <div><dt>Ventas reales</dt><dd>{pesos(cmp.ventas_reales)}</dd></div>
            <div className="subtotal"><dt>Diferencia (escaneadas − reales)</dt><dd>{pesos(cmp.diferencia)}</dd></div>
          </dl>
          <p className="ayuda">Puede diferir por precios, crédito, SAS/Henry o ítems aún sin descargar. No bloquea el cierre.</p>
        </div>
      )}

      {aparte && (
        <div className="caja-aparte" role="group" aria-label="Aparte (no entra al cuadre del cajón)">
          <h4>Aparte (no entra al cuadre del cajón)</h4>
          <dl className="desglose-efectivo">
            <div><dt>Recaudos de cartera</dt><dd>{pesos(aparte.recaudos_cartera.total)}</dd></div>
            <div className="caja-aparte-detalle"><dt>· en efectivo / otras cuentas</dt><dd>{pesos(aparte.recaudos_cartera.efectivo)} / {pesos(aparte.recaudos_cartera.otras_cuentas)}</dd></div>
            <div><dt>Pagos a proveedores</dt><dd>{pesos(aparte.pagos_proveedores.total)}</dd></div>
            <div className="caja-aparte-detalle"><dt>· en efectivo / otras cuentas</dt><dd>{pesos(aparte.pagos_proveedores.efectivo)} / {pesos(aparte.pagos_proveedores.otras_cuentas)}</dd></div>
          </dl>
        </div>
      )}

      {abiertas > 0 && (
        <p className="aviso atencion" role="status">
          Hay {abiertas} {abiertas === 1 ? 'venta abierta con ítems' : 'ventas abiertas con ítems'} sin cerrar. No impide cerrar la caja, pero esas ventas todavía no cuentan en las ventas escaneadas del día.
        </p>
      )}
    </section>
  )
}
