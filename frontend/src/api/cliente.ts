import axios, { AxiosError } from 'axios'

/** Cliente HTTP con cookies de sesión y token XSRF de Sanctum (modo SPA). */
export const api = axios.create({
  baseURL: '/api',
  withCredentials: true,
  withXSRFToken: true,
  headers: { Accept: 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
})

export async function pedirCsrf(): Promise<void> {
  await axios.get('/sanctum/csrf-cookie', { withCredentials: true })
}

/** Errores de validación por campo (422), para mostrarlos junto a cada campo. */
export function erroresCampo(error: unknown): Record<string, string> {
  if (!(error instanceof AxiosError)) return {}
  const errores = (error.response?.data as { errors?: Record<string, string[]> } | undefined)?.errors ?? {}
  return Object.fromEntries(Object.entries(errores).map(([campo, mensajes]) => [campo, mensajeParaPantalla(mensajes[0])]))
}

const NOMBRE_MODELO: Record<string, string> = {
  Ingreso: 'el ingreso',
  IngresoItem: 'el ítem del ingreso',
  Referencia: 'la referencia',
  Unidad: 'la unidad',
  Venta: 'la venta',
  VentaItem: 'el ítem de la venta',
  Cliente: 'el cliente',
  Proveedor: 'el proveedor',
  User: 'el usuario',
  CodigoUniversal: 'el código universal',
  Categoria: 'la categoría',
  Reverso: 'el reverso',
  ReversoItem: 'el reverso',
  MovimientoInventario: 'el movimiento',
  Auditoria: 'el registro de auditoría',
  AbonoCliente: 'el abono',
  ReciboAbono: 'el recibo',
  PagoProveedor: 'el pago',
  CuentaPago: 'la cuenta',
  Empleado: 'el empleado',
  MovimientoCaja: 'el movimiento de caja',
  CierreCaja: 'el cierre de caja',
  RecaudoDocumento: 'el recaudo',
  AjusteInventario: 'el ajuste',
}

const TECNICO = /could not be found|is not supported for route|SQLSTATE|App\\|Illuminate\\|Symfony\\|vendor[\\/]|Stack trace|Unauthenticated\.?$|^Too Many Attempts\.?$|^Server Error\.?$|Target class |^Request failed with status code \d+$/

/** S-160: textos en inglés de Laravel, Symfony o axios (sesión, permisos, estados HTTP, red, validación sin traducir). */
const INGLES = /CSRF token mismatch|This action is unauthorized|Invalid signature|^The given data was invalid|^(Unauthorized|Forbidden|Not Found|Method Not Allowed|Page Expired|Too Many Requests|Service Unavailable|Bad Request|Gone|Payload Too Large|Request Entity Too Large|Network Error)\.?$|^timeout of \d+ms exceeded$|^The [\w .]+ (field|must|has|is|may|does)\b/

const INTENTE = 'Intente de nuevo y, si sigue, avise al administrador.'
/** S-94: sesión vencida (419: token de la sesión; 401: sin sesión). */
const SESION_VENCIDA = 'Su sesión venció. Inicie sesión de nuevo.'

/**
 * Ningún aviso de pantalla nombra una ruta, una clase o una consulta, ni sale en inglés (S-160).
 * Los textos de reserva dicen qué hacer y llevan el código HTTP al final cuando ayuda a soporte.
 */
function mensajeParaPantalla(recibido: string | undefined, estado?: number): string {
  const texto = recibido ?? ''
  // Un error del sistema (5xx) nunca es una regla de negocio (esas responden 4xx): no se muestra su texto técnico.
  if (estado !== undefined && estado >= 500) {
    return estado === 503
      ? 'El sistema está en mantenimiento. Intente de nuevo en unos minutos. (error 503)'
      : `Ocurrió un problema en el sistema. ${INTENTE} (error ${estado})`
  }
  const modelo = texto.match(/No query results for model \[App\\Models\\(\w+)\]/)
  if (modelo) return `No se encontró ${NOMBRE_MODELO[modelo[1]] ?? 'el registro'}.`
  if (texto.trim() !== '' && !TECNICO.test(texto) && !INGLES.test(texto)) return texto
  if (estado === 401 || estado === 419) return SESION_VENCIDA
  if (estado === 403) return 'No tiene permiso para hacer esto. Si lo necesita, pídaselo al administrador. (error 403)'
  if (estado === 404) return 'No se encontró lo que buscaba. Puede que ya no exista. (error 404)'
  if (estado === 405) return 'Esa acción no está disponible. (error 405)'
  if (estado === 429) return 'Demasiados intentos. Espere un momento e intente de nuevo. (error 429)'
  return `No se pudo completar la operación. ${INTENTE}`
}

/** Mensaje legible de un error de la API (validación, regla de negocio o red). */
export function mensajeError(error: unknown): string {
  if (error instanceof AxiosError) {
    // Sin respuesta (sistema caído, red): la petición salió y no volvió nada. Una cancelada no cuenta.
    if (!error.response && error.request && error.code !== AxiosError.ERR_CANCELED) {
      return 'No hay conexión con el sistema. Revise la red del equipo e intente de nuevo; si sigue, avise al administrador.'
    }
    // S-94: sesión vencida (419: token CSRF; 401: sin sesión): nunca un texto técnico ni vacío.
    if (error.response?.status === 419 || error.response?.status === 401) return SESION_VENCIDA
    const datos = error.response?.data as { message?: string; errors?: Record<string, string[]> } | undefined
    const primero = datos?.errors && Object.values(datos.errors)[0]?.[0]
    return mensajeParaPantalla(primero ?? datos?.message ?? error.message, error.response?.status)
  }
  return error instanceof Error ? mensajeParaPantalla(error.message) : `Ocurrió un error inesperado. ${INTENTE}`
}
