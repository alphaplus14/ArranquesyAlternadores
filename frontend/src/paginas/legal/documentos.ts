import { RUTA_INFORMACION_LEGAL } from '../../rutas'

/**
 * S-159, S-187: las tres partes de la página única de información legal. El Markdown está en textos.ts
 * y solo lo importa PaginaLegal (carga diferida).
 */
export type DocumentoLegal = 'datos' | 'terminos' | 'cookies'

export const ORDEN_LEGAL: DocumentoLegal[] = ['datos', 'terminos', 'cookies']

export const DOCUMENTOS_LEGALES: Record<DocumentoLegal, { titulo: string; ancla: string }> = {
  datos: { titulo: 'Política de datos', ancla: 'politica-de-datos' },
  terminos: { titulo: 'Términos de uso', ancla: 'terminos-de-uso' },
  cookies: { titulo: 'Cookies', ancla: 'cookies' },
}

export const destinoLegal = (documento: DocumentoLegal) => `${RUTA_INFORMACION_LEGAL}#${DOCUMENTOS_LEGALES[documento].ancla}`
