import { memo } from 'react'
import type { IngresoItem } from '../../../api/tipos'
import { formatoNumero, pesos } from '../../../componentes/numeros'
import Icono from '../../../componentes/Icono'
import BotonReferencia from '../../../componentes/ingresos/BotonReferencia'
import { AYUDA_DESCUENTO_LINEA, REGLAS, type Campo, type LineaEditable } from '../lineaIngreso'

export interface AccionesLinea {
  abrir: (it: LineaEditable, campo: Campo) => void
  pedirQuitar: (it: IngresoItem) => void
  cancelarQuitar: () => void
  quitar: (itemId: number) => void
  /** RF-09: abre la ventana de la referencia (movimientos o edición). */
  verReferencia: (referenciaId: number) => void
}

/**
 * Una línea del borrador (o del ingreso confirmado, solo lectura). Memoizada: editar otra fila o
 * escanear no vuelve a pintar las demás (mismo `it` y acciones estables).
 */
export const FilaLinea = memo(function FilaLinea({ it, borrador, descuentoBloqueado, confirmandoQuitar, quitandoPendiente, acciones }: {
  it: IngresoItem
  borrador: boolean
  descuentoBloqueado: boolean
  confirmandoQuitar: boolean
  quitandoPendiente: boolean
  acciones: AccionesLinea
}) {
  const exenta = Number(it.iva_porcentaje) === 0
  const codigo = it.referencia?.codigo_referencia ?? ''
  const numero = borrador ? undefined : 'col-numero'

  /** Valor de una línea en borrador: se ve como celda editable; clic abre la fila completa. */
  const valor = (campo: Campo, texto: string) => {
    if (!borrador) return texto
    if (campo === 'descuento_porcentaje' && descuentoBloqueado) {
      return <span className="celda-bloqueada" title={AYUDA_DESCUENTO_LINEA}>{texto}</span>
    }
    if (campo === 'costo_unitario' && Number(it.costo_unitario) <= 0) {
      return (
        <button type="button" className="celda-editable pendiente" title="Clic para editar" aria-label={`Falta el costo de ${codigo}. Editar el ítem`} onClick={() => acciones.abrir(it, campo)}>
          <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.25" strokeLinecap="round" aria-hidden><path d="M12 7v6M12 17h.01" /><circle cx="12" cy="12" r="9" /></svg>
          Costo
        </button>
      )
    }
    return (
      <button type="button" className="celda-editable" title="Clic para editar" aria-label={`${REGLAS[campo].etiqueta} de ${codigo}: ${texto}. Editar el ítem`} onClick={() => acciones.abrir(it, campo)}>
        {texto}
      </button>
    )
  }

  return (
    // RF-28: en confirmado, una línea quitada queda en cantidad 0 (solo se atenúa y tacha).
    <tr data-item-id={it.id} className={!borrador && Number(it.cantidad) === 0 ? 'linea-quitada' : undefined}>
      <td data-label="Referencia" className="celda-referencia">
        <BotonReferencia codigo={codigo} descripcion={it.referencia?.descripcion} descripcionPrimero={!borrador} onAbrir={() => acciones.verReferencia(it.referencia_id)} />
      </td>
      <td data-label="Cant." className={numero}>{valor('cantidad', String(it.cantidad))}</td>
      <td data-label="Costo" className={numero}>
        {!borrador && Number(it.costo_unitario) <= 0 ? <span className="agotado">Sin costo</span> : valor('costo_unitario', pesos(it.costo_unitario))}
      </td>
      <td data-label="Desc. %" className={!borrador && Number(it.descuento_porcentaje) === 0 ? 'col-numero es-cero' : numero}>{valor('descuento_porcentaje', `${formatoNumero(it.descuento_porcentaje)} %`)}</td>
      <td data-label="IVA %" className={numero}>
        <span>
          {/* Confirmado: el chip va antes para que el porcentaje quede alineado a la derecha con los demás. */}
          {exenta && !borrador && <><span className="chip">sin IVA</span> </>}
          {valor('iva_porcentaje', `${formatoNumero(it.iva_porcentaje)} %`)}
          {exenta && borrador && <> <span className="chip">sin IVA</span></>}
        </span>
      </td>
      <td data-label="Neto" className={borrador ? undefined : 'col-numero col-neto'}>{it.neto === null ? '—' : pesos(it.neto)}</td>
      <td data-label="IVA" className={numero}>{it.iva === null ? '—' : pesos(it.iva)}</td>
      {borrador && <td data-label="" className="acciones-linea">
        {confirmandoQuitar ? (
          <span className="confirmar-quitar" role="group" aria-label={`Quitar ${codigo}`} onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); acciones.cancelarQuitar() } }}>
            ¿Quitar?
            <button type="button" className="peligro" disabled={quitandoPendiente} onClick={() => acciones.quitar(it.id)}>Sí</button>
            <button type="button" className="secundario" autoFocus onClick={() => acciones.cancelarQuitar()}>No</button>
          </span>
        ) : (
          <>
            <button type="button" className="icono-accion" title="Editar" aria-label={`Editar el ítem ${codigo}`} onClick={() => acciones.abrir(it, 'cantidad')}>
              <Icono nombre="editar" />
            </button>
            <button type="button" className="icono-accion peligro" title="Quitar" aria-label={`Quitar el ítem ${codigo}`} disabled={quitandoPendiente} onClick={() => acciones.pedirQuitar(it)}>
              <Icono nombre="quitar" />
            </button>
          </>
        )}
      </td>}
    </tr>
  )
})
