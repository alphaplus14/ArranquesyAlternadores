import logoClaro from '../assets/logo-claro.png'
import logoOscuro from '../assets/logo-oscuro.png'
import { useTema } from '../tema/tema'

/**
 * S-151: logo del local. Muestra la versión clara en el tema claro y la oscura (colores originales con un contorno
 * claro, estilo «sticker», generada por `scripts/generar_logo_oscuro.py`) en el tema oscuro. Se renderizan las dos y se alterna con CSS
 * según `html[data-tema]` (sin parpadeo al cargar: el script de index.html ya puso el atributo); la que no se ve lleva
 * `alt=""` y `aria-hidden`, y la visible la alternativa accesible. `width`/`height` (776×506, la misma proporción en ambas) evitan el
 * salto de layout; el tamaño visible lo fija el CSS de quien lo usa (`className`).
 */
export default function Logo({ className = '' }: { className?: string }) {
  const { efectivo } = useTema()
  const oscuro = efectivo === 'oscuro'
  const comunes = { width: 776, height: 506, decoding: 'async' as const }
  return (
    <>
      <img {...comunes} className={`logo-claro ${className}`.trim()} loading={oscuro ? 'lazy' : 'eager'} src={logoClaro} alt={oscuro ? '' : 'Arranques y Alternadores la 8va'} aria-hidden={oscuro || undefined} />
      <img {...comunes} className={`logo-oscuro ${className}`.trim()} loading={oscuro ? 'eager' : 'lazy'} src={logoOscuro} alt={oscuro ? 'Arranques y Alternadores la 8va' : ''} aria-hidden={!oscuro || undefined} />
    </>
  )
}
