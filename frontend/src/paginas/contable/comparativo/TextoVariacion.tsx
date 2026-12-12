import { pesos } from '../../../componentes/numeros'
import type { Variacion } from '../Comparativo'

export const SIN_DATOS = 'Sin datos'

const conSigno = (n: number) => `${n < 0 ? '−' : '+'}${pesos(Math.abs(n))}`

/**
 * S-147: pastilla de variación: flecha, signo y texto (no solo color); neutra, sin juzgar si subir es bueno o malo.
 * La reexporta `Comparativo.tsx` con la misma firma (la usa también la pantalla Devoluciones).
 */
export function TextoVariacion({ v }: { v: Variacion }) {
  if (v.estado === 'sin_datos') return <span className="variacion neutra">{SIN_DATOS}</span>
  if (v.estado === 'nuevo') return <span className="variacion neutra"><span aria-hidden="true">↑ </span>Nuevo · {conSigno(Number(v.absoluta ?? 0))}</span>
  if (v.estado === 'sin_base' || v.porcentaje === null) return <span className="variacion neutra">—</span>
  const sube = v.porcentaje > 0
  const igual = v.porcentaje === 0
  const pct = `${sube ? '+' : v.porcentaje < 0 ? '−' : ''}${Math.abs(v.porcentaje).toLocaleString('es-CO', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} %`
  return (
    <span className="variacion neutra">
      <span aria-hidden="true">{igual ? '→ ' : sube ? '↑ ' : '↓ '}</span>
      {pct} <span className="variacion-dif">({conSigno(Number(v.absoluta ?? 0))})</span>
      <span className="solo-lector">{igual ? ' sin cambio' : sube ? ' más que el período de comparación' : ' menos que el período de comparación'}</span>
    </span>
  )
}
