import { type ResumenCaja } from '../../../api/tipos'
import { pesos } from '../../../componentes/numeros'
import { Alerta } from '../../../componentes/CentroAlertas'

/**
 * RF-25 (S-157, provisional): con el cuadre por registro, el cierre muestra el «Resultado del día» (réplica del Excel:
 * (efectivo contado − base) + recibido por cuentas que no son efectivo − gastos registrados), con cada componente aparte, y
 * un comparativo SOLO informativo entre las ventas del sistema y los ingresos de mostrador registrados. Lo calcula el servidor.
 */
export function ResultadoDia({ resumen: r, ventasAbiertas }: { resumen: ResumenCaja; ventasAbiertas?: number }) {
  const res = r.resultado_dia
  const cmp = r.comparativo_ventas
  const abiertas = ventasAbiertas ?? r.ventas_abiertas_con_items ?? 0
  if (!r.cuadre_por_registro || !res) return null
  return (
    <section className="caja-resultado" aria-label="Resultado del día">
      <h3>Resultado del día</h3>
      <dl className="desglose-efectivo caja-resultado-detalle">
        <div>
          <dt>Efectivo contado (todo el cajón)</dt>
          <dd>{res.efectivo_contado !== null ? pesos(res.efectivo_contado) : <span className="ayuda">se cuenta al cerrar</span>}</dd>
        </div>
        <div><dt>− Base de caja (se queda en el cajón)</dt><dd>{pesos(res.base)}</dd></div>
        <div className="subtotal"><dt>= Efectivo del día</dt><dd>{res.efectivo_menos_base !== null ? pesos(res.efectivo_menos_base) : '—'}</dd></div>
        <div><dt>+ Ingresos de mostrador por otras cuentas</dt><dd>{pesos(res.recibido_otras_cuentas.ingresos_mostrador)}</dd></div>
        <div><dt>+ Otros ingresos por otras cuentas</dt><dd>{pesos(res.recibido_otras_cuentas.otros_ingresos)}</dd></div>
        <div className="subtotal"><dt>= Recibido por cuentas que no son efectivo</dt><dd>{pesos(res.recibido_otras_cuentas.total)}</dd></div>
        <div><dt>− Gastos registrados del día</dt><dd>{pesos(res.gastos)}</dd></div>
        <div className="total"><dt>Resultado del día</dt><dd>{res.resultado !== null ? pesos(res.resultado) : '—'}</dd></div>
      </dl>
      {cmp && (
        <div className="caja-comparativo" role="group" aria-label="Comparativo informativo">
          <h4>Comparativo (solo informativo)</h4>
          <dl className="desglose-efectivo">
            <div><dt>Ventas del día en el sistema (contado + crédito)</dt><dd>{pesos(cmp.ventas_sistema)}</dd></div>
            <div><dt>Ingresos de mostrador registrados</dt><dd>{pesos(cmp.ingresos_mostrador)}</dd></div>
            <div className="subtotal"><dt>Diferencia (ventas − ingresos registrados)</dt><dd>{pesos(cmp.diferencia)}</dd></div>
          </dl>
          <p className="ayuda">Puede diferir por crédito, SAS/Henry o ítems aún sin descargar. No bloquea el cierre.</p>
        </div>
      )}
      {abiertas > 0 && (
        <Alerta tono="atencion">
          Hay {abiertas} {abiertas === 1 ? 'venta abierta con ítems' : 'ventas abiertas con ítems'} sin cerrar. No impide cerrar la caja, pero esas ventas todavía no cuentan en las ventas del día.
        </Alerta>
      )}
    </section>
  )
}
