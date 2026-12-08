import { createContext, useContext } from 'react'

/**
 * S-168: lo que la actividad del admin (`ActividadCampana`, montada por el Layout) necesita del centro de alertas. Lo
 * provee `CentroAlertasProvider`; sin él (pruebas aisladas, otros roles sin Layout de admin) es null.
 */
export interface CentroActividad {
  /** Nodo dentro de la pestaña «Actividad»: la lista se dibuja ahí con un portal. */
  contenedor: HTMLDivElement
  /** El panel está abierto. */
  abierto: boolean
  /** El panel está abierto y la pestaña «Actividad» a la vista. */
  visible: boolean
  /** Anuncia la actividad con su número de novedades sin ver; `null` la retira (vuelve la campana sin pestañas). */
  informar: (sinVer: number | null) => void
  /** Cierra el panel (al seguir el enlace de un evento). */
  cerrarPanel: () => void
}

export const ContextoActividad = createContext<CentroActividad | null>(null)

export function useCentroActividad() {
  return useContext(ContextoActividad)
}
