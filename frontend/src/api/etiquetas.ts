import { AxiosError } from 'axios'
import { api } from './cliente'

/** Tamaños definidos en el backend (config/etiquetas.php, S-05). */
export interface TamanoEtiqueta { clave: string; nombre: string; ancho: number; alto: number }

export type CuerpoEtiquetas =
  | { ajuste_id: number; tamano: string }
  | { unidad_ids: number[]; tamano: string }

/**
 * Con `responseType: 'blob'` un error JSON (422: «más de 500 unidades») llega como Blob y se pierde
 * su mensaje. Lo lee y lo deja en `response.data` ya como objeto, para que `mensajeError` lo entienda.
 */
function leerTexto(b: Blob): Promise<string> {
  if (typeof b.text === 'function') return b.text()
  return new Promise((resolver, rechazar) => {
    const lector = new FileReader()
    lector.onload = () => resolver(String(lector.result))
    lector.onerror = () => rechazar(lector.error)
    lector.readAsText(b)
  })
}

export async function leerErrorBlob(error: unknown): Promise<unknown> {
  if (error instanceof AxiosError && error.response?.data instanceof Blob) {
    try {
      error.response.data = JSON.parse(await leerTexto(error.response.data))
    } catch { /* no era JSON: queda el mensaje genérico */ }
  }
  return error
}

/** Pide el PDF de etiquetas y devuelve una URL de objeto; el que la use debe liberarla (revokeObjectURL). */
export async function pedirPdfEtiquetas(cuerpo: CuerpoEtiquetas): Promise<string> {
  try {
    const r = await api.post('/etiquetas', cuerpo, { responseType: 'blob' })
    return URL.createObjectURL(r.data as Blob)
  } catch (e) {
    throw await leerErrorBlob(e)
  }
}
