/**
 * S-108 (RF-04, RF-20; S-85; reemplaza el prellenado de S-106): la descripción de una referencia NUEVA la completa
 * el SERVIDOR con el prefijo de su categoría; quien la crea solo escribe el vehículo o el detalle. Esto solo calcula
 * el prefijo y la vista previa («Se guardará como: …») con la misma regla del servidor (`DescripcionReferencia`).
 */

export const MENSAJE_SIN_DETALLE = 'Agregue el vehículo o el detalle (p. ej. RENAULT 9)'
export const AYUDA_SIN_DETALLE = 'Escriba el vehículo o el detalle (p. ej. RENAULT 9)'
export const AYUDA_SIN_CATEGORIA = 'Elija la categoría y escriba el vehículo o el detalle'

/** Prefijo de una categoría: su «prefijo de descripción» o, si no tiene, su nombre; en mayúscula. */
export function prefijoDeCategoria(categoria: { nombre: string; prefijo_descripcion?: string | null } | undefined): string {
  if (!categoria) return ''
  const propio = (categoria.prefijo_descripcion ?? '').trim()
  return (propio !== '' ? propio : categoria.nombre.trim()).toUpperCase()
}

/** `PREFIJO + ' ' + lo escrito`; si lo escrito ya empieza por el prefijo (palabra completa) no se repite. Sin prefijo, lo escrito. */
export function descripcionFinal(prefijo: string, escrita: string): string {
  const texto = escrita.trim().toUpperCase()
  if (prefijo === '') return texto
  if (texto === '') return prefijo
  return texto === prefijo || texto.startsWith(`${prefijo} `) ? texto : `${prefijo} ${texto}`
}

/**
 * Qué decir bajo el campo Descripción: la vista previa, o por qué todavía no hay una.
 * `error` = lo escrito dejó solo el prefijo (el servidor también lo rechaza).
 */
export function vistaPreviaDescripcion(prefijo: string, escrita: string): { texto: string; error: boolean } {
  if (prefijo === '') return { texto: AYUDA_SIN_CATEGORIA, error: false }
  if (escrita.trim() === '') return { texto: AYUDA_SIN_DETALLE, error: false }
  const final = descripcionFinal(prefijo, escrita)
  if (final === prefijo) return { texto: MENSAJE_SIN_DETALLE, error: true }
  return { texto: `Se guardará como: ${final}`, error: false }
}
