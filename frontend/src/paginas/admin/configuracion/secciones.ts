import type { IconoNombre } from '../../../componentes/Icono'

export interface AjusteIndice {
  /** Ancla de la tarjeta. */
  id: string
  titulo: string
}

export interface GrupoAjustes {
  id: string
  titulo: string
  descripcion: string
  icono: IconoNombre
  tono: 'amarillo' | 'azul' | 'rojo'
  ajustes: AjusteIndice[]
}

/**
 * S-119: grupos y ajustes de Configuración, en el orden de la pantalla. Alimentan el índice y los encabezados.
 * Las anclas #panel-gestion, #meta-venta, #base-caja y #cuadre-por-registro tienen enlaces desde otras pantallas
 * (p. ej. «Cambiar valor por defecto» del panel): no se renombran.
 */
export const GRUPOS: GrupoAjustes[] = [
  {
    id: 'grupo-inventario',
    titulo: 'Inventario',
    descripcion: 'Cuándo un producto se considera bajo de existencia.',
    icono: 'inventario',
    tono: 'amarillo',
    ajustes: [{ id: 'stock-minimo', titulo: 'Stock mínimo general' }],
  },
  {
    id: 'grupo-panel',
    titulo: 'Panel de gestión',
    descripcion: 'Cómo el panel reconoce lo que lleva tiempo quieto.',
    icono: 'panel',
    tono: 'azul',
    ajustes: [{ id: 'panel-gestion', titulo: 'Días sin movimiento' }],
  },
  {
    id: 'grupo-caja',
    titulo: 'Caja',
    descripcion: 'Con cuánto abre la caja, cuánto se espera vender y cómo se cuadra cada día.',
    icono: 'caja-diaria',
    tono: 'rojo',
    ajustes: [
      { id: 'meta-venta', titulo: 'Meta de venta diaria' },
      { id: 'base-caja', titulo: 'Base de caja' },
      { id: 'cuadre-por-registro', titulo: 'Cuadre de caja por registro' },
    ],
  },
]

export const IDS_AJUSTES = GRUPOS.flatMap((g) => g.ajustes.map((a) => a.id))

/** El primer ajuste de un grupo (el índice marca el ajuste, no el grupo). */
export const ajusteDe = (id: string) => GRUPOS.find((g) => g.id === id)?.ajustes[0]?.id ?? id
