import logoClaro from '../assets/logo-claro.png'
import logoOscuro from '../assets/logo-oscuro.png'
import { useTema } from '../tema/tema'

/**
 * S-151: logo del local. Muestra la versión clara en el tema claro y la oscura (logo horizontal con su propia placa azul
 * (1280×280, fondo transparente alrededor; sin placa ni contenedor en el CSS) en el tema oscuro. Se renderizan las dos y se alterna con CSS
 * según `html[data-tema]` (sin parpadeo al cargar: el script de index.html ya puso el atributo); la que no se ve lleva
 * `alt=""` y `aria-hidden`, y la visible la alternativa accesible. `width`/`height` de cada una (claro 776×506, oscuro 1280×280: proporciones
 * distintas) evitan el salto de layout; el CSS fija solo la altura de cada variante (`.logo-empresa`) y el ancho sale solo.
 */
export default function Logo({ className = '' }: { className?: string }) {
  const { efectivo } = useTema()
  const oscuro = efectivo === 'oscuro'
  return (
    <>
      <img width={776} height={506} decoding="async" className={`logo-claro ${className}`.trim()} loading={oscuro ? 'lazy' : 'eager'} src={logoClaro} alt={oscuro ? '' : 'Arranques y Alternadores la 8va'} aria-hidden={oscuro || undefined} />
      <img width={1280} height={280} decoding="async" className={`logo-oscuro ${className}`.trim()} loading={oscuro ? 'eager' : 'lazy'} src={logoOscuro} alt={oscuro ? 'Arranques y Alternadores la 8va' : ''} aria-hidden={!oscuro || undefined} />
    </>
  )
}
