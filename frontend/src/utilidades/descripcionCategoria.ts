/** S-106: prefijo automático de la descripción de una referencia nueva = nombre de la categoría en mayúscula + espacio (S-85). */
export const prefijoCategoria = (nombre: string | undefined) => (nombre ? `${nombre.toUpperCase()} ` : '')

/** Al cambiar de categoría: se reemplaza el prefijo solo si la descripción está vacía o sigue siendo exactamente el prefijo anterior. */
export function descripcionAlElegirCategoria(descripcion: string, nombreAnterior: string | undefined, nombreNuevo: string | undefined) {
  const actual = descripcion.trim()
  return actual === '' || actual === prefijoCategoria(nombreAnterior).trim() ? prefijoCategoria(nombreNuevo) : descripcion
}
