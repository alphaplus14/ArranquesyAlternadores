import { Link } from 'react-router-dom'
import Icono from '../../componentes/Icono'
import { RUTA_INFORMACION_LEGAL } from '../../rutas'

/**
 * S-187: el escudo lleva a la página única de información legal. En el menú lateral es chiquito y suave,
 * abajo a la izquierda, sin raya que lo separe. En el inicio de sesión se ve debajo del formulario.
 */
export default function MenuLegal({ esquina = false }: { esquina?: boolean }) {
  return (
    <div className={esquina ? 'menu-legal menu-legal-esquina' : 'menu-legal'}>
      <Link to={RUTA_INFORMACION_LEGAL} className="menu-legal-boton" aria-label="Información legal" title="Información legal">
        <Icono nombre="privacidad" />
      </Link>
    </div>
  )
}
