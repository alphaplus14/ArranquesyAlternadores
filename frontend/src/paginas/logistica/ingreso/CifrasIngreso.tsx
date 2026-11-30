import type { Ingreso } from '../../../api/tipos'
import { pesos } from '../../../componentes/numeros'

/**
 * Cifras del backend (`TotalesIngreso`): aquí no se recalcula nada. Las dos pantallas (borrador y confirmado) usan
 * este mismo componente, y el borrador lo muestra siempre, fijo sobre el lector (RF-09).
 */
export function CifrasIngreso({ ingreso: i, borrador }: { ingreso: Ingreso; borrador: boolean }) {
  const t = i.totales
  if (!t) return null
  const pendiente = Number(t.descuento_pendiente)

  return (
    <div className="totales compacto" aria-label="Totales del documento">
      <div><span>Subtotal</span><strong>{pesos(t.subtotal_bruto)}</strong></div>
      <div><span>Descuento de ítems</span><strong>{pesos(t.descuento_lineas)}</strong></div>
      <div><span>Descuento del documento</span><strong>{pesos(borrador ? t.descuento_aplicado : t.descuento_documento)}</strong></div>
      {borrador && pendiente > 0 && <div><span>Descuento por aplicar</span><strong>{pesos(t.descuento_pendiente)}</strong></div>}
      <div><span>Base gravada</span><strong>{pesos(t.base_gravada)}</strong></div>
      <div><span>Base sin IVA</span><strong>{pesos(t.base_sin_iva)}</strong></div>
      <div><span>IVA</span><strong>{pesos(t.iva)}</strong></div>
      <div><span>Ítems sin IVA</span><strong>{t.lineas_sin_iva}</strong></div>
      <div className="totales-total"><span>Total</span><strong>{pesos(borrador ? t.total_visible : t.total)}</strong></div>
    </div>
  )
}
