import { RUTA_COOKIES, RUTA_POLITICA_DATOS, RUTA_TERMINOS } from '../../rutas'

/**
 * S-159: los tres textos legales públicos (título y ruta). Lo usan los enlaces del Login y del menú, que así no
 * descargan el contenido: el Markdown está en textos.ts y solo lo importa PaginaLegal (carga diferida).
 */
export type DocumentoLegal = 'datos' | 'terminos' | 'cookies'

export const ORDEN_LEGAL: DocumentoLegal[] = ['datos', 'terminos', 'cookies']

export const DOCUMENTOS_LEGALES: Record<DocumentoLegal, { titulo: string; ruta: string }> = {
  datos: { titulo: 'Política de datos', ruta: RUTA_POLITICA_DATOS },
  terminos: { titulo: 'Términos y condiciones', ruta: RUTA_TERMINOS },
  cookies: { titulo: 'Política de cookies', ruta: RUTA_COOKIES },
}
