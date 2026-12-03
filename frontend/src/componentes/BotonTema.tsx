import { useTema } from '../tema/tema'
import Icono from './Icono'

/**
 * S-151: botón de la cabecera y del login que alterna entre claro y oscuro con un clic (el menú del usuario conserva
 * Claro / Oscuro / Sistema). Muestra el icono del tema al que se pasa y guarda la elección en el dispositivo.
 */
export default function BotonTema({ className = '' }: { className?: string }) {
  const { efectivo, elegir } = useTema()
  const aOscuro = efectivo === 'claro'
  const texto = aOscuro ? 'Cambiar a tema oscuro' : 'Cambiar a tema claro'
  return (
    <button type="button" className={`icono-boton boton-tema ${className}`.trim()} aria-label={texto} title={texto} onClick={() => elegir(aOscuro ? 'oscuro' : 'claro')}>
      <Icono nombre={aOscuro ? 'luna' : 'sol'} />
    </button>
  )
}
