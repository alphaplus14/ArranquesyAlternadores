/**
 * S-108 / S-123 (RF-01, RF-04, RF-20; S-85): la descripción de una referencia NUEVA la completa el SERVIDOR con el
 * «nombre del producto» de su categoría (en singular: «Regulador»); quien la crea solo escribe el vehículo o el
 * detalle. Una categoría sin nombre del producto no lleva prefijo. Esto calcula el prefijo, la vista previa
 * («Se guardará como: …») y el reparto prefijo/detalle de una descripción ya guardada, con la misma regla del
 * servidor (`App\Support\DescripcionReferencia`).
 */

export const MENSAJE_SIN_DETALLE = 'Agregue el vehículo o el detalle (p. ej. RENAULT 9)'
export const AYUDA_SIN_CATEGORIA = 'Elija la categoría y escriba el vehículo o el detalle'
export const AYUDA_NOMBRE_PRODUCTO = 'Es el inicio de la descripción: Regulador → REGULADOR MAZDA 3'

/** Nombre del producto tal como lo guarda el servidor: mayúscula, recortado y sin espacios repetidos. */
export function normalizarNombreProducto(texto: string | null | undefined): string {
  return (texto ?? '').replace(/\s+/g, ' ').trim().toUpperCase()
}

/** Prefijo de una categoría: su nombre del producto en mayúscula; '' si no tiene (la descripción no lleva prefijo). */
export function prefijoDeCategoria(categoria: { nombre_producto?: string | null } | undefined): string {
  return normalizarNombreProducto(categoria?.nombre_producto)
}

/**
 * Sugerencia del nombre del producto a partir del nombre de la categoría (plural → singular): «Reguladores» →
 * «Regulador», «Arranques» → «Arranque», «Bobinas» → «Bobina». Solo una ayuda: el campo es editable.
 */
export function sugerirNombreProducto(nombreCategoria: string): string {
  // «Automáticos / solenoides» → se sugiere sobre la primera parte.
  const texto = (nombreCategoria.split('/')[0] ?? '').replace(/\s+/g, ' ').trim()
  // «…ores», «…ares», «…eres»: la «r» es de la palabra, se quita «es»; en los demás casos, solo la «s».
  if (/[aeiouáéíóú]res$/i.test(texto)) return texto.slice(0, -2)
  return /s$/i.test(texto) && texto.length > 3 ? texto.slice(0, -1) : texto
}

/** `PREFIJO + ' ' + lo escrito`; si lo escrito ya empieza por el prefijo (palabra completa) no se repite. Sin prefijo, lo escrito. */
export function descripcionFinal(prefijo: string, escrita: string): string {
  const texto = escrita.trim().toUpperCase()
  if (prefijo === '') return texto
  if (texto === '') return prefijo
  return texto === prefijo || texto.startsWith(`${prefijo} `) ? texto : `${prefijo} ${texto}`
}

/**
 * Al EDITAR: reparte una descripción guardada en prefijo y detalle. Si empieza por el prefijo (palabra completa) el
 * prefijo va como chip y el input trae solo el detalle; si no (datos viejos, o categoría sin nombre del producto) el
 * input trae el texto completo y no hay prefijo, para no dañar descripciones existentes.
 */
export function repartirDescripcion(prefijo: string, descripcion: string): { conPrefijo: boolean; detalle: string } {
  const texto = descripcion.trim()
  const mayus = texto.toUpperCase()
  if (prefijo !== '' && (mayus === prefijo || mayus.startsWith(`${prefijo} `))) {
    return { conPrefijo: true, detalle: texto.slice(prefijo.length).trim() }
  }
  return { conPrefijo: false, detalle: texto }
}

/**
 * Qué decir bajo el campo Descripción al CREAR: la vista previa, o por qué todavía no hay una. `null` = nada que mostrar
 * (categoría elegida sin nombre del producto: el campo se comporta como siempre). `error` = lo escrito dejó solo el
 * prefijo (el servidor también lo rechaza).
 */
export function vistaPreviaDescripcion(prefijo: string, escrita: string, hayCategoria = true): { texto: string; error: boolean } | null {
  if (!hayCategoria) return { texto: AYUDA_SIN_CATEGORIA, error: false }
  if (prefijo === '') return null
  if (escrita.trim() === '') return { texto: AYUDA_SIN_CATEGORIA, error: false }
  const final = descripcionFinal(prefijo, escrita)
  if (final === prefijo) return { texto: MENSAJE_SIN_DETALLE, error: true }
  return { texto: `Se guardará como: ${final}`, error: false }
}
