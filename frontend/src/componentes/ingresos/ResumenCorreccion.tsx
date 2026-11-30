import type { Ingreso } from '../../api/tipos'
import type { TotalesCalculados } from '../../utilidades/totalesIngreso'
import { pesos } from '../numeros'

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
 * concepto que cambia respecto al documento original muestra, en pequeño y gris, el valor de antes y la
 * diferencia. Solo presentación: el cálculo es `calcularTotalesIngreso` (copia fiel del backend).
 */
export default function ResumenCorreccion({ nuevo, original }: { nuevo: TotalesCalculados; original?: Original | null }) {
  return (
    <div className="resumen-correccion" role="group" aria-label="Resumen de la corrección">
      {CONCEPTOS.map(({ clave, texto }) => {
        const valor = Number(nuevo[clave])
        const antes = original ? Number(original[clave]) : null
        const cambio = antes !== null && Math.round(valor) !== Math.round(antes)
        return (
          <div key={clave} className={clave === 'total' ? 'resumen-correccion-total' : undefined}>
            <span>{texto}</span>
            <strong>{pesos(valor)}</strong>
            {cambio && antes !== null && (
              <small className="resumen-correccion-antes">antes {pesos(antes)}, {diferencia(valor, antes)}</small>
            )}
          </div>
        )
      })}
    </div>
  )
}
