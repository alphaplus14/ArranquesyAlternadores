import { TituloOculto } from '../../componentes/TituloOculto'
import AjusteBaseCaja from './configuracion/AjusteBaseCaja'
import AjusteCuadrePorRegistro from './configuracion/AjusteCuadrePorRegistro'
import AjusteDiasSinMovimiento from './configuracion/AjusteDiasSinMovimiento'
import AjusteMetaVenta from './configuracion/AjusteMetaVenta'
import AjusteStockMinimo from './configuracion/AjusteStockMinimo'
import GrupoConfiguracion from './configuracion/GrupoConfiguracion'
import IndiceConfiguracion from './configuracion/IndiceConfiguracion'
import { GRUPOS } from './configuracion/secciones'
import { useIndiceConfiguracion } from './configuracion/useIndiceConfiguracion'
import './configuracion.css'

const [INVENTARIO, PANEL, CAJA] = GRUPOS

/**
 * RF-22 (S-28), S-45 y RF-25 (S-51): parámetros que fija el administrador. Cada cambio queda auditado.
 * S-119: agrupados por área, con un índice a la izquierda; cada ajuste muestra su valor actual y lo que afecta, y los
 * delicados (base de caja y cuadre por registro) piden confirmación antes de guardar.
 */
export default function Configuracion() {
  const { activo, ir } = useIndiceConfiguracion()
  return (
    <div className="pila pagina-configuracion">
      <header className="config-encabezado">
        <TituloOculto>Configuración</TituloOculto>
        <p>Valores que usan el inventario, el panel de gestión y la caja. Cada cambio queda registrado con la fecha y quién lo hizo.</p>
      </header>
      <div className="config-cuerpo">
        <IndiceConfiguracion activo={activo} onIr={ir} />
        <div className="config-grupos">
          <GrupoConfiguracion grupo={INVENTARIO}>
            <AjusteStockMinimo />
          </GrupoConfiguracion>
          <GrupoConfiguracion grupo={PANEL}>
            <AjusteDiasSinMovimiento />
          </GrupoConfiguracion>
          <GrupoConfiguracion grupo={CAJA}>
            <AjusteMetaVenta />
            <AjusteBaseCaja />
            <AjusteCuadrePorRegistro />
          </GrupoConfiguracion>
        </div>
      </div>
    </div>
  )
}
