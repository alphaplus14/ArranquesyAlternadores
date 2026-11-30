import { useCallback, useState, type ReactNode } from 'react'
import { duracionAviso, type TonoAlerta } from '../hooks/useAutoCierre'
import { Alerta } from './CentroAlertas'

interface Props {
  tono: Exclude<TonoAlerta, 'info'>
  /** Texto del aviso. Un texto nuevo lo vuelve a mostrar y reinicia la cuenta. */
  children: string
  className?: string
  /** ms hasta cerrarse solo; sin valor lo da el tono y el largo del texto. */
  espera?: number
  extra?: ReactNode
}

/**
 * Alerta temporal (resultado de guardar, error de un envío) que se va sola; la recibe el centro de alertas.
 * Pausa con el mouse o el foco encima y se puede cerrar a mano. Para estados que deben seguir a
 * la vista (caja cerrada, sin precio) se usa `<Alerta>` sin `alCerrar`, no este.
 */
export function AvisoPagina({ tono, children, className = '', espera, extra }: Props) {
  const [cerrado, setCerrado] = useState<string | null>(null)
  const cerrar = useCallback(() => setCerrado(children), [children])
  if (cerrado === children) return null
  return (
    <Alerta tono={tono} className={className} espera={espera ?? duracionAviso(tono, children)} alCerrar={cerrar} claveCuenta={children}>
      {children}{extra}
    </Alerta>
  )
}
