import type { ReactNode } from 'react'
import './cartera.css'
import Icono, { type IconoNombre } from './Icono'

export type VarianteInsignia = 'lejana' | 'por-vencer' | 'vencida' | 'al-dia'

/**
 * RF-29 / RF-30: insignia de estado (píldora con punto). Compartida por «Facturas con saldo», Vencimientos y Compras;
 * trae sus estilos (cartera.css), así que sirve en cualquier pantalla.
 * `icono` reemplaza el punto (Agotados, S-47) y `titulo` da el texto completo al pasar el puntero.
 * Los colores salen de las variables --badge-<variante>-bg/-fg/-dot del tema; el texto siempre se muestra (el color no es la única señal).
 */
export default function InsigniaEstado({ variante, icono, titulo, children }: { variante: VarianteInsignia; icono?: IconoNombre; titulo?: string; children: ReactNode }) {
  return (
    <span className={`chip insignia ${variante}`} title={titulo}>
      {icono ? <Icono nombre={icono} /> : <span className="insignia-punto" aria-hidden="true" />}
      {children}
    </span>
  )
}
