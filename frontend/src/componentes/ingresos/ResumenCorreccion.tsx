import type { Ingreso } from '../../api/tipos'
import type { TotalesCalculados } from '../../utilidades/totalesIngreso'
import { pesos } from '../numeros'
import ResumenTotales, { type ConceptoResumen } from './ResumenTotales'

type Original = NonNullable<Ingreso['totales']>

const CONCEPTOS: { clave: 'subtotal_bruto' | 'descuento_lineas' | 'descuento_documento' | 'base_gravada' | 'base_sin_iva' | 'iva' | 'total'; texto: string }[] = [
  { clave: 'subtotal_bruto', texto: 'Subtotal' },
  { clave: 'descuento_lineas', texto: 'Descuento de ítems' },
  { clave: 'descuento_documento', texto: 'Descuento del documento' },
  { clave: 'base_gravada', texto: 'Base gravada' },
  { clave: 'base_sin_iva', texto: 'Base sin IVA' },
  { clave: 'iva', texto: 'IVA' },
  { clave: 'total', texto: 'Total' },
]

/** «−$ 23.800» / «+$ 5.000»: el signo con el menos tipográfico, sin decimales como el resto de la pantalla. */
const diferencia = (nuevo: number, antes: number) => `${nuevo < antes ? '−' : '+'}${pesos(Math.abs(nuevo - antes))}`

/**
 * RF-28: los mismos conceptos del documento confirmado, recalculados con lo que se está editando. Cada
 * concepto que cambia respecto al documento original muestra, en pequeño, el valor de antes (gris) y la diferencia
 * con su signo (verde si baja, ámbar si sube); en todas las columnas se reserva esa línea, así quedan a la misma
 * altura. Solo presentación: el cálculo es `calcularTotalesIngreso` (copia fiel del backend) y la cuadrícula es la
 * misma del borrador (`ResumenTotales`).
 */
export default function ResumenCorreccion({ nuevo, original }: { nuevo: TotalesCalculados; original?: Original | null }) {
  const concepto = ({ clave, texto }: (typeof CONCEPTOS)[number]): ConceptoResumen => {
    const valor = Number(nuevo[clave])
    const antes = original ? Number(original[clave]) : null
    const cambio = antes !== null && Math.round(valor) !== Math.round(antes)
    return {
      clave,
      etiqueta: texto,
      valor: pesos(valor),
      numero: Math.round(valor),
      antes: cambio && antes !== null ? `antes ${pesos(antes)},` : null,
      diferencia: cambio && antes !== null ? diferencia(valor, antes) : null,
      sentido: cambio && antes !== null ? (valor < antes ? 'baja' : 'sube') : null,
    }
  }
  return (
    <ResumenTotales
      grupo
      conAntes
      etiqueta="Resumen de la corrección"
      conceptos={CONCEPTOS.slice(0, -1).map(concepto)}
      total={concepto(CONCEPTOS[CONCEPTOS.length - 1])}
    />
  )
}
