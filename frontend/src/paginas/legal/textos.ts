/**
 * Único punto donde el frontend lee los textos legales: son los mismos Markdown de docs/legal/
 * (se editan allí; no hay segunda copia). Vite los incrusta como texto en el paquete.
 */
import politicaDatos from '../../../../docs/legal/politica-tratamiento-datos.md?raw'
import terminos from '../../../../docs/legal/terminos-y-condiciones.md?raw'
import cookies from '../../../../docs/legal/politica-cookies.md?raw'

export type DocumentoLegal = 'datos' | 'terminos' | 'cookies'

export const DOCUMENTOS_LEGALES: Record<DocumentoLegal, { titulo: string; ruta: string; texto: string }> = {
  datos: { titulo: 'Política de datos', ruta: '/politica-de-datos', texto: politicaDatos },
  terminos: { titulo: 'Términos y condiciones', ruta: '/terminos', texto: terminos },
  cookies: { titulo: 'Política de cookies', ruta: '/cookies', texto: cookies },
}
