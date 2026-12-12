import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { AvisoPagina } from '../../../componentes/AvisoPagina'
import { Alerta } from '../../../componentes/CentroAlertas'
import Icono from '../../../componentes/Icono'

/**
 * S-119: marco de un ajuste de Configuración. Solo presentación: cada ajuste conserva su consulta, su mutación y sus
 * validaciones y le pasa aquí lo que hay que dibujar.
 * - Cabeza: título, qué hace (una línea), qué afecta y el valor actual, bien visible; con un cambio válido, el valor
 *   que quedará al guardar.
 * - Pie: «Guardar» (activo solo con un cambio válido), «Deshacer» y el estado (guardando / guardado / no se guardó).
 *   El motivo de un error y el «Guardado» completo van al centro de alertas (S-158), no a la tarjeta.
 */
export default function TarjetaAjuste({
  id,
  titulo,
  efecto,
  afecta,
  actual,
  vacio = false,
  detalle,
  nuevo,
  cargando,
  errorCarga,
  marcas,
  nota,
  children,
  onEnviar,
  deshabilitado,
  pendiente,
  hayCambio,
  onDeshacer,
  guardado,
  errorGuardar,
  mensajeGuardado,
}: {
  /** Ancla de la tarjeta (hay enlaces desde otras pantallas). */
  id: string
  titulo: string
  /** Qué hace el ajuste, en una línea. */
  efecto: string
  /** Dónde se nota el cambio. */
  afecta: string
  /** Valor guardado, ya escrito para leer (sin datos aún: no se muestra). */
  actual: ReactNode
  /** El valor actual es «nada» (sin mínimo, desactivado): se escribe más pequeño y en gris. */
  vacio?: boolean
  /** Pastilla bajo el valor actual (programado, ya rige…). */
  detalle?: ReactNode
  /** Valor que quedará al guardar (solo con un cambio válido). */
  nuevo?: ReactNode
  cargando: boolean
  errorCarga: string | null
  /** Pastillas junto al título (pide confirmación, provisional…). */
  marcas?: ReactNode
  /** Texto largo antes del campo (lo que cambia y lo que no). */
  nota?: ReactNode
  /** El campo, su etiqueta y su ayuda. */
  children: ReactNode
  onEnviar: () => void
  deshabilitado: boolean
  pendiente: boolean
  hayCambio: boolean
  onDeshacer: () => void
  guardado: boolean
  errorGuardar: string | null
  mensajeGuardado: string
}) {
  const tituloId = `${id}-titulo`
  const valor = cargando ? 'Cargando…' : errorCarga ? 'Sin dato' : actual
  const atenuado = cargando || errorCarga !== null || vacio

  return (
    <section id={id} className="tarjeta-pagina config-ajuste" aria-busy={cargando || undefined} tabIndex={-1}>
      <div className="config-ajuste-cabeza">
        <div className="config-ajuste-texto">
          <div className="config-ajuste-titulo">
            <h3 id={tituloId}>{titulo}</h3>
            {marcas}
          </div>
          <p className="config-ajuste-efecto">{efecto}</p>
          <p className="config-ajuste-afecta"><span>Afecta:</span> {afecta}</p>
        </div>
        <div className="config-valor">
          <span className="config-valor-rotulo">Valor actual</span>
          <strong className={atenuado ? 'config-valor-cifra atenuado' : 'config-valor-cifra'}>{valor}</strong>
          {!cargando && !errorCarga && detalle}
          {nuevo != null && (
            <span className="config-valor-nuevo">Al guardar: <strong>{nuevo}</strong></span>
          )}
        </div>
      </div>

      {nota}

      <form className="config-ajuste-form" onSubmit={(e) => { e.preventDefault(); onEnviar() }}>
        <div className="config-campo">{children}</div>
        {errorCarga && <Alerta tono="error">{errorCarga}</Alerta>}
        {errorGuardar && <AvisoPagina tono="error">{errorGuardar}</AvisoPagina>}
        {guardado && <AvisoPagina tono="ok">{mensajeGuardado}</AvisoPagina>}
        <div className="config-ajuste-pie">
          <div className="config-ajuste-acciones">
            <button className="primario boton-44" disabled={deshabilitado}>{pendiente ? 'Guardando…' : 'Guardar'}</button>
            {hayCambio && !pendiente && (
              <button type="button" className="secundario boton-44" onClick={onDeshacer}>Deshacer</button>
            )}
            {/* Lo mismo llega, con el motivo, al centro de alertas, que es quien lo anuncia: aquí solo se ve. */}
            {guardado && !hayCambio && (
              <span className="config-estado ok" aria-hidden="true"><Icono nombre="check" />Guardado</span>
            )}
            {errorGuardar && !pendiente && (
              <span className="config-estado error" aria-hidden="true"><Icono nombre="agotados" />No se guardó. Vea el motivo en Alertas (la campana).</span>
            )}
          </div>
          <Link className="config-historial" to="/admin/auditoria?tabla=configuraciones">
            <Icono nombre="historial" />
            Ver cambios anteriores
          </Link>
        </div>
      </form>
    </section>
  )
}
