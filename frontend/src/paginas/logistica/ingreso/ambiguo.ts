import { AxiosError } from 'axios'

export interface OpcionAmbigua { id: number; codigo_referencia: string; codigo_fabricante: string | null; descripcion: string }
export interface Ambiguo { codigo: string; opciones: OpcionAmbigua[] }

/** S-25: 422 del escaneo cuando el código coincide con varias referencias del mismo proveedor. */
export function codigoAmbiguo(error: unknown): Ambiguo | null {
  if (!(error instanceof AxiosError) || error.response?.status !== 422) return null
  const datos = error.response.data as { motivo?: string; codigo?: string; opciones?: OpcionAmbigua[] } | undefined
  return datos?.motivo === 'codigo_ambiguo' && datos.opciones ? { codigo: datos.codigo ?? '', opciones: datos.opciones } : null
}

/** Cuerpo del 404 del escaneo cuando el código no es una referencia del proveedor (RF-20). */
export function codigoInexistente(error: unknown): string | null {
  if (!(error instanceof AxiosError) || error.response?.status !== 404) return null
  const datos = error.response.data as { motivo?: string; codigo?: string } | undefined
  return datos?.motivo === 'referencia_inexistente' ? datos.codigo ?? null : null
}

