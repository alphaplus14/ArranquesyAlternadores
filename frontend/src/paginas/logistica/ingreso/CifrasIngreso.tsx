import type { Ingreso } from '../../../api/tipos'
import ResumenTotales, { type ConceptoResumen } from '../../../componentes/ingresos/ResumenTotales'
import { pesos } from '../../../componentes/numeros'

/**
 * Cifras del backend (`TotalesIngreso`): aquí no se recalcula nada. Las pantallas del borrador y del confirmado usan
 * este mismo componente (el borrador lo muestra siempre, fijo sobre el lector, RF-09) y comparten la cuadrícula
 * `ResumenTotales` con el resumen de la corrección, para que se alineen igual. Son siempre siete columnas: lo que antes
 * eran columnas aparte («Ítems sin IVA», «Descuento por aplicar») van como nota bajo su concepto, solo cuando hay algo.
 */
export function CifrasIngreso({ ingreso: i, borrador }: { ingreso: Ingreso; borrador: boolean }) {
  const t = i.totales
  if (!t) return null
  const pendiente = Number(t.descuento_pendiente)
  const sinIva = Number(t.lineas_sin_iva)
  const descuentoDocumento = borrador ? t.descuento_aplicado : t.descuento_documento
  const total = borrador ? t.total_visible : t.total
  const conceptos: ConceptoResumen[] = [
    { clave: 'subtotal_bruto', etiqueta: 'Subtotal', valor: pesos(t.subtotal_bruto), numero: Number(t.subtotal_bruto) },
    { clave: 'descuento_lineas', etiqueta: 'Descuento de ítems', valor: pesos(t.descuento_lineas), numero: Number(t.descuento_lineas) },
    {
      clave: 'descuento_documento', etiqueta: 'Descuento del documento', valor: pesos(descuentoDocumento), numero: Number(descuentoDocumento),
      nota: borrador && pendiente > 0 ? `por aplicar ${pesos(t.descuento_pendiente)}` : null,
    },
    { clave: 'base_gravada', etiqueta: 'Base gravada', valor: pesos(t.base_gravada), numero: Number(t.base_gravada) },
    {
      clave: 'base_sin_iva', etiqueta: 'Base sin IVA', valor: pesos(t.base_sin_iva), numero: Number(t.base_sin_iva),
      nota: sinIva > 0 ? `${sinIva} ${sinIva === 1 ? 'ítem' : 'ítems'} sin IVA` : null,
    },
    { clave: 'iva', etiqueta: 'IVA', valor: pesos(t.iva), numero: Number(t.iva) },
  ]
  return (
    <ResumenTotales
      etiqueta="Totales del documento"
      clase={borrador ? undefined : 'totales-confirmado'}
      conceptos={conceptos}
      total={{ clave: 'total', etiqueta: 'Total', valor: pesos(total), numero: Number(total) }}
    />
  )
}
