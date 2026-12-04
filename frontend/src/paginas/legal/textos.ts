/**
 * Único punto donde el frontend lee los textos legales: son los mismos Markdown de docs/legal/ (se editan allí; no hay
 * segunda copia). `vite build` los incrusta como texto en el paquete de PaginaLegal, que App.tsx carga aparte: el
 * Login y el menú no los descargan. En desarrollo, `server.fs.allow` de vite.config.ts deja leer docs/legal/.
 */
import politicaDatos from '../../../../docs/legal/politica-tratamiento-datos.md?raw'
import terminos from '../../../../docs/legal/terminos-y-condiciones.md?raw'
import cookies from '../../../../docs/legal/politica-cookies.md?raw'
import type { DocumentoLegal } from './documentos'

export const TEXTOS_LEGALES: Record<DocumentoLegal, string> = {
  datos: politicaDatos,
  terminos,
  cookies,
}
