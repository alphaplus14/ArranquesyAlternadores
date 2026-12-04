import type { ReactNode } from 'react'

export type VarianteInsignia = 'lejana' | 'por-vencer' | 'vencida' | 'al-dia'

/**
 * RF-29 / RF-30: insignia de estado por urgencia (píldora con punto). Compartida por «Facturas con saldo» y Vencimientos.
 * Los colores salen de las variables --badge-<variante>-bg/-fg/-dot del tema; el texto siempre se muestra (el color no es la única señal).
 */
export default function InsigniaEstado({ variante, children }: { variante: VarianteInsignia; children: ReactNode }) {
  return (
    <span className={`chip insignia ${variante}`}>
      <span className="insignia-punto" aria-hidden="true" />
      {children}
    </span>
  )
}
