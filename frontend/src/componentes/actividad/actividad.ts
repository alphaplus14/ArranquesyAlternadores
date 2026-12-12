import type { EventoActividad, TipoActividad } from '../../api/tipos'
import { RUTA_AJUSTES, RUTA_CAJA_ADMIN, RUTA_CORRECCIONES, RUTA_RECAUDOS_SAS } from '../../rutas'
import { aInstante, diaEnColombia, formatearFechaHora, formatearHora } from '../../utilidades/fechas'

/**
 * S-180: presentación de un evento de actividad. El backend no conoce rutas del frontend: manda `tipo`, `tabla` y
 * `registro_id`, y aquí se decide a qué pantalla lleva cada uno. Sin pantalla clara, el evento no es clicable.
 */

export const ROTULO_TIPO: Record<TipoActividad, string> = {
  venta: 'Venta',
  devolucion: 'Devolución',
  cartera: 'Cartera',
  proveedores: 'Proveedores',
  compras: 'Compras',
  inventario: 'Inventario',
  caja: 'Caja',
  empleados: 'Empleados',
  catalogo: 'Catálogo',
  usuarios: 'Usuarios',
  configuracion: 'Configuración',
}

export const TIPOS_ACTIVIDAD = Object.keys(ROTULO_TIPO) as TipoActividad[]

/** «Sistema» cuando nadie lo hizo a mano (p. ej. ventas vacías que se descartan solas). */
export const nombreDe = (e: EventoActividad) => e.usuario?.nombre ?? 'Sistema'

/** Iniciales para el círculo: «Ana María Ruiz» → «AR»; «Sistema» → «S». */
export function iniciales(nombre: string): string {
  const partes = nombre.trim().split(/\s+/).filter(Boolean)
  if (partes.length === 0) return '?'
  const primera = partes[0][0]
  const ultima = partes.length > 1 ? partes[partes.length - 1][0] : ''
  return (primera + ultima).toLocaleUpperCase('es')
}

/** Pantalla del evento, o null si no hay una clara. S-185: el contable solo recibe recaudos SAS y va al informe de recaudos de ese día. */
export function rutaDe(e: EventoActividad, rol?: string): string | null {
  const id = e.registro_id
  const dia = diaEnColombia(e.creado_en)
  if (rol === 'contable') return e.tabla === 'recaudos_documento' ? `${RUTA_RECAUDOS_SAS}?desde=${dia}&hasta=${dia}` : null
  switch (e.tabla) {
    case 'ingresos': return id ? `/logistica/ingresos/${id}` : '/logistica/ingresos'
    case 'ingreso_correcciones': return RUTA_CORRECCIONES
    case 'referencias': return '/productos'
    case 'codigos_universales': return id ? `/productos?universal=${id}` : '/productos'
    case 'ajustes_inventario': return RUTA_AJUSTES
    case 'clientes': return e.tipo === 'cartera' && id ? `/cartera/${id}` : '/admin/clientes'
    case 'proveedores': return e.tipo === 'proveedores' && id ? `/contable/proveedores/${id}` : '/admin/catalogos'
    case 'categorias': return '/admin/catalogos'
    case 'users': return '/admin/usuarios'
    case 'configuraciones': return '/admin/configuracion'
    case 'movimientos_caja':
    case 'recaudos_documento':
    case 'cierres_caja':
      return `${RUTA_CAJA_ADMIN}?fecha=${dia}`
    case 'cuentas_pago':
    case 'propietarios':
    case 'categorias_caja':
      return `${RUTA_CAJA_ADMIN}?vista=catalogos`
    case 'empleados': return `${RUTA_CAJA_ADMIN}?vista=empleados`
    default: return null
  }
}

const MINUTO = 60_000
const HORA = 60 * MINUTO

/** «ahora», «hace 5 min», «hace 3 h» (hoy), «ayer 3:40 p. m.», «07/12/2026 9:33 a. m.». `ahora` para pruebas. */
export function horaRelativa(iso: string, ahora: Date = new Date()): string {
  const instante = aInstante(iso)
  const ms = ahora.getTime() - instante.getTime()
  if (Number.isNaN(ms)) return '—'
  if (ms < MINUTO) return 'ahora'
  const hoy = diaEnColombia(ahora)
  const dia = diaEnColombia(instante)
  if (dia === hoy && ms < HORA) return `hace ${Math.floor(ms / MINUTO)} min`
  if (dia === hoy) return `hace ${Math.floor(ms / HORA)} h`
  const ayer = diaEnColombia(new Date(ahora.getTime() - 24 * HORA))
  if (dia === ayer) return `ayer ${formatearHora(instante).replace(/[ \u202f]/g, '\u00a0')}`
  return formatearFechaHora(instante)
}
