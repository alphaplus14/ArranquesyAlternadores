import type { ReactNode } from 'react'

export type IconoNombre =
  | 'menu'
  | 'caja'
  | 'venta'
  | 'ingreso'
  | 'etiqueta'
  | 'universal'
  | 'catalogo'
  | 'usuarios'
  | 'auditoria'
  | 'agotados'
  | 'buscar'
  | 'persona'
  | 'salir'
  | 'sol'
  | 'luna'
  | 'sistema'
  | 'ojo'
  | 'ojo-cerrado'
  | 'editar'
  | 'activar'
  | 'desactivar'
  | 'clave'
  | 'chevron'
  | 'tabla'
  | 'prohibido'
  | 'configuracion'
  | 'ajustes'
  | 'privacidad'
  | 'inventario'
  | 'reactivar'
  | 'billetera'
  | 'agrandar'
  | 'achicar'
  | 'panel'
  | 'caja-diaria'
  | 'abrir'
  | 'quitar'
  | 'menos'
  | 'papelera'
  | 'salida'
  | 'entrada'
  | 'devolucion'
  | 'historial'
  | 'producto'
  | 'mas'
  | 'edificio'
  | 'calendario'
  | 'filtro'
  | 'filtro-limpiar'
  | 'recibo'
  | 'objetivo'
  | 'check'
  | 'puntos'
  | 'candado'
  | 'info'

/** Trazos propios, trazo continuo al estilo de un tablero (sin fuente de iconos). */
export default function Icono({ nombre }: { nombre: IconoNombre }) {
  return (
    <svg data-icono={nombre} viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {trazos[nombre]}
    </svg>
  )
}

const trazos: Record<IconoNombre, ReactNode> = {
  info: <g><circle cx="12" cy="12" r="9" /><path d="M12 11v5M12 7.6h.01" /></g>, // S-47: aviso informativo
  menu: <path d="M4 7h16M4 12h16M4 17h16" />,
  caja: <path d="M3.5 7.5 12 3.5l8.5 4L12 11.5 3.5 7.5zM3.5 7.5V16L12 20.5 20.5 16V7.5M12 11.5V20.5" />,
  venta: <path d="M4 5h1.8l1.6 9.2a1 1 0 0 0 1 .8h8.8a1 1 0 0 0 1-.75L20 8H7.2M9 20.2a.8.8 0 1 0 0-1.6.8.8 0 0 0 0 1.6zM17 20.2a.8.8 0 1 0 0-1.6.8.8 0 0 0 0 1.6z" />,
  ingreso: <path d="M8 3.5h8a1 1 0 0 1 1 1V20l-5-2.4L7 20V4.5a1 1 0 0 1 1-1z" />,
  etiqueta: <path d="M3.5 12.2V4.5h7.6l9.2 9.2-7.6 7.6-9.2-9.1zM8.2 8.2h.01" />,
  universal: <path d="M9 8H6a3 3 0 0 0 0 6h3M15 8h3a3 3 0 0 1 0 6h-3M8 12h8" />,
  catalogo: <path d="M5 5.5A2.5 2.5 0 0 1 7.5 3H20v16H7.5A2.5 2.5 0 0 0 5 21.5zM5 5.5V21" />,
  usuarios: <path d="M16 19v-1.2A3.8 3.8 0 0 0 12.2 14H7.8A3.8 3.8 0 0 0 4 17.8V19M10 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM20 19v-1.2A3.8 3.8 0 0 0 17 14.2M16 5.1a3 3 0 0 1 0 5.8" />,
  auditoria: <path d="M8 6h11M8 12h11M8 18h11M4 6h.01M4 12h.01M4 18h.01" />,
  agotados: <path d="M12 4l8 14H4L12 4zM12 10v4M12 16.5h.01" />,
  panel: <path d="M4 19.5h16M7 16V10.5M12 16V6.5M17 16v-3.5" />, // RF-23
  'caja-diaria': <path d="M4 9.5h16v9a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-9zM3 9.5l2-4.5h14l2 4.5M9 14h2.2M15.2 14h.01M17.6 14h.01" />, // RF-25
  buscar: <path d="M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-3.5-3.5" />,
  persona: <path d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.5 20a7.5 7.5 0 0 1 15 0" />,
  sol: <path d="M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />, // S-151
  luna: <path d="M20 14.5A8 8 0 0 1 9.5 4 8.5 8.5 0 1 0 20 14.5z" />,
  sistema: <path d="M4 5h16a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zM8 21h8M12 17v4" />,
  salir: <path d="M15 4h3a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-3M10 16l-4-4 4-4M6 12h10" />,
  ojo: <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12zm10 3a3 3 0 1 0 0-6 3 3 0 0 0 0 6z" />,
  'ojo-cerrado': <path d="M3 3l18 18M10.6 6.1A10.4 10.4 0 0 1 12 5.8c6.6 0 10 6.2 10 6.2a17 17 0 0 1-3.1 3.6M6.3 6.4C3.9 8.2 2 12 2 12s3.4 6.2 10 6.2a10 10 0 0 0 3.8-.8" />,
  puntos: <path d="M5 12h.01M12 12h.01M19 12h.01" strokeWidth="3" />,
  editar: <path d="M11 4H4a1 1 0 0 0-1 1v15a1 1 0 0 0 1 1h15a1 1 0 0 0 1-1v-7M18.5 2.5a2.12 2.12 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />,
  activar: <path d="M5 12.5l5 5L19.5 7" />,
  desactivar: <path d="M12 20a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM7.2 7.2l9.6 9.6" />,
  clave: <g><circle cx="7.5" cy="15.5" r="3.5" /><path d="M10.6 13.4L21 3M16 8l2 2M19 5l2 2" /></g>,
  chevron: <path d="M6 9l6 6 6-6" />,
  candado: <path d="M7 11V8a5 5 0 0 1 10 0v3M6 11h12v9H6z" />,
  tabla: <g><rect x="4" y="5" width="16" height="14" rx="2" /><path d="M4 10h16M4 14.5h16M10 10v9" /></g>,
  configuracion: <path d="M4 7h10M18 7h2M4 17h4M12 17h8M16 5v4M10 15v4" />,
  ajustes: <g><path d="M12.2 2h-.4a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.4a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" /><circle cx="12" cy="12" r="3" /></g>,
  privacidad: <path d="M12 3.2 5.2 6.1v5.6c0 4.3 2.8 7.2 6.8 8.9 4-1.7 6.8-4.6 6.8-8.9V6.1z" />, // S-187: política de datos
  inventario: <path d="M9 3.5h6v3H9zM9 5H6a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V6a1 1 0 0 0-1-1h-3M8.5 12h7M8.5 16h4.5" />,
  prohibido: <g><circle cx="12" cy="12" r="9" /><path d="M5.6 5.6l12.8 12.8" /></g>,
  billetera: <path d="M3.5 8A2.5 2.5 0 0 1 6 5.5h12.5V8.5M3.5 8V17a2 2 0 0 0 2 2h14.5V8.5H6A2.5 2.5 0 0 1 3.5 8zM16.2 13.2h.01" />,
  reactivar: <path d="M4 12a8 8 0 0 1 13.7-5.6L20 8.7M20 4v4.7h-4.7M20 12a8 8 0 0 1-13.7 5.6L4 15.3M4 20v-4.7h4.7" />,
  agrandar: <path d="M15 3h6v6M21 3l-7 7M3 21l7-7M9 21H3v-6" />,
  achicar: <path d="M14 10l7-7M20 10h-6V4M4 20l7-7M10 14H4v6" />,
  abrir: <path d="M9 6l6 6-6 6" />, // S-78: abrir el registro
  quitar: <path d="M6 6l12 12M18 6L6 18" />,
  menos: <path d="M5 12h14" />, // S-154
  papelera: <path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3" />,
  mas: <path d="M12 5v14M5 12h14" />, // S-101: agregar
  edificio: <g><path d="M5 20V6a1 1 0 0 1 1-1h8a1 1 0 0 1 1 1v14M15 10h3a1 1 0 0 1 1 1v9M3.5 20h17" /><path d="M8.5 9h3M8.5 12.5h3M8.5 16h3" /></g>, // RF-16: proveedor
  calendario: <g><rect x="4" y="5.5" width="16" height="14.5" rx="2" /><path d="M4 10h16M8.5 3.5v4M15.5 3.5v4" /></g>, // RF-16: fecha
  filtro: <path d="M3 5h18L14 12.4V19l-4 2v-8.6L3 5z" />,
  'filtro-limpiar': <path d="M3 5h18L14 12.4V19l-4 2v-8.6L3 5zM3 21L21 3" />,
  salida: <g><path d="M9 6H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h4" /><path d="M13 8l4 4-4 4M8 12h9" /></g>,
  entrada: <g><path d="M15 6h4a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1h-4" /><path d="M11 8l-4 4 4 4M16 12H7" /></g>,
  devolucion: <g><path d="M9 14L4 9l5-5" /><path d="M4 9h10.5a5.5 5.5 0 1 1 0 11H12" /></g>,
  recibo: <g><path d="M6 3h12v18l-3-2-3 2-3-2-3 2V3z" /><path d="M9 8h6M9 12h6" /></g>, // RF-25: gastos del día
  objetivo: <g><circle cx="12" cy="12" r="8.5" /><circle cx="12" cy="12" r="4.5" /><circle cx="12" cy="12" r="0.8" /></g>, // RF-25: meta
  check: <path d="M5 12.5l4.5 4.5L19 7.5" />,
  historial: <g><circle cx="12" cy="12" r="8" /><path d="M12 8v4.5l2.5 1.5" /></g>,
  producto: <g><path d="M12 3.5 20 8v8l-8 4.5L4 16V8z" /><path d="M12 12.2 20 8M12 12.2V20.5M12 12.2 4 8" /></g>,
}
