import { leerNumero } from '../../../componentes/numeros'

/** Validación en vivo. El backend vuelve a exigir precio > 0 (S-18). */
export function errorPrecio(texto: string): string | null {
  const n = leerNumero(texto)
  if (n === null) return 'Escriba el precio.'
  if (Number.isNaN(n)) return 'Use solo números; los centavos van después de la coma (máximo 2).'
  if (n <= 0) return 'El precio debe ser mayor que 0.'
  return null
}
