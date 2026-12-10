import { useState, type ReactNode } from 'react'
import Icono from './Icono'

/**
 * Las tarjetas de resumen ocupan el alto que necesita el trabajo de la página.
 * Cerrado, queda una línea con los mismos datos. La elección se recuerda en este navegador.
 */
export default function Resumen({ clave, compacto, children, inicio, linea = false, bajo = false }: {
  clave: string
  compacto: ReactNode
  /** Detalle desplegable; sin él, la franja es solo la línea (nada que abrir). */
  children?: ReactNode
  /** S-146: botón «Regresar» a la izquierda de la franja, en su misma línea (sin fila propia). */
  inicio?: ReactNode
  /** S-124 (cartera y cuentas): una línea baja, sin el título «Resumen»; los datos siguen a la vista con el detalle abierto. */
  linea?: boolean
  /** S-124 (detalle de cliente): el detalle abierto ocupa la mitad de alto, con los mismos elementos. */
  bajo?: boolean
}) {
  const [abierto, setAbierto] = useState(() => {
    try {
      return localStorage.getItem(clave) === '1'
    } catch {
      return false
    }
  })

  const clases = ['resumen', linea && 'resumen-linea', bajo && 'resumen-bajo', abierto && 'abierto'].filter(Boolean).join(' ')
  const franja = !children ? (
    <div className={clases}>
      <div className="resumen-barra sin-detalle" role="group" aria-label="Resumen">
        <span className="resumen-datos">{compacto}</span>
      </div>
    </div>
  ) : (
    <div className={clases}>
      <button
        type="button"
        className="resumen-barra"
        aria-expanded={abierto}
        aria-controls={clave}
        onClick={() => setAbierto((actual) => {
          const siguiente = !actual
          try { localStorage.setItem(clave, siguiente ? '1' : '0') } catch { /* el navegador puede bloquear el almacenamiento */ }
          return siguiente
        })}
      >
        {linea
          ? <span className="solo-lector">{abierto ? 'Ocultar el detalle del resumen. ' : 'Resumen. '}</span>
          : <span className="resumen-titulo">{abierto ? 'Ocultar resumen' : 'Resumen'}</span>}
        {(linea || !abierto) && <span className="resumen-datos">{compacto}</span>}
        <span className="resumen-chevron" aria-hidden><Icono nombre="chevron" /></span>
      </button>
      {abierto && (
        <section className="medidas" id={clave}>
          {children}
        </section>
      )}
    </div>
  )
  return inicio ? <div className="resumen-fila">{inicio}{franja}</div> : franja
}
