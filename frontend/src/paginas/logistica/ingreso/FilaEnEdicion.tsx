import { useEffect, useRef, type KeyboardEvent } from 'react'
import type { IngresoItem } from '../../../api/tipos'
import { formatoNumero, pesos } from '../../../componentes/numeros'
import CampoMoneda from '../../../componentes/CampoMoneda'
import BotonReferencia from '../../../componentes/ingresos/BotonReferencia'
import { AYUDA_DESCUENTO_LINEA, CAMPOS, IVAS, REGLAS, erroresDe, type Campo, type Fila } from '../lineaIngreso'

/**
 * Una línea del ingreso en edición: Cant., Costo, Desc. % e IVA % a la vez. Tab recorre los
 * campos sin guardar; Enter guarda la fila completa; Esc la cancela. Salir de la fila (clic en
 * otra o fuera) guarda si es válida y cambió, o la descarta. El error del backend queda en la fila.
 */
export function FilaEnEdicion({ it, fila, onCambiar, onGuardar, onCancelar, onSalir, onVerReferencia }: {
  it: IngresoItem
  fila: Fila
  onCambiar: (campo: Campo, valor: string) => void
  onGuardar: () => void
  onCancelar: () => void
  onSalir: () => void
  /** RF-09: abre la ventana de la referencia (movimientos o edición). */
  onVerReferencia: (referenciaId: number) => void
}) {
  const filaRef = useRef<HTMLTableRowElement>(null)
  const campos = useRef<Partial<Record<Campo, HTMLInputElement | HTMLSelectElement | null>>>({})
  const errores = erroresDe(fila)
  const base = `linea-${it.id}`
  const ivas = IVAS.includes(Number(fila.originales.iva_porcentaje)) ? IVAS : [...IVAS, Number(fila.originales.iva_porcentaje)]

  // El foco empieza en el valor que se tocó, con el texto seleccionado.
  useEffect(() => {
    const el = campos.current[fila.foco]
    el?.focus()
    if (el instanceof HTMLInputElement) el.select()
  }, [fila.foco])

  // Tras un error (de validación o del backend), el foco vuelve al primer campo con problema.
  useEffect(() => {
    if (!fila.intentado || fila.guardando) return
    const primero = CAMPOS.find((c) => errores[c]) ?? (fila.errorServidor ? fila.foco : undefined)
    if (primero) campos.current[primero]?.focus()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fila.intentado, fila.errorServidor, fila.guardando])

  const mostrar = (c: Campo) => (fila.intentado || fila.valores[c] !== fila.originales[c] ? errores[c] : null)

  const alPulsar = (e: KeyboardEvent<HTMLTableRowElement>) => {
    if (e.key === 'Enter' && !(e.target instanceof HTMLButtonElement)) { e.preventDefault(); onGuardar() }
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onCancelar() }
  }

  // Salir de la fila: el foco no quedó dentro (otra fila, fuera de la tabla, otro control).
  const alSalirDelFoco = () => setTimeout(() => {
    if (!document.hasFocus()) return // cambiar de ventana no cuenta como salir
    if (filaRef.current?.contains(document.activeElement)) return
    onSalir()
  }, 0)

  const numero = (c: Campo, modo: 'numeric' | 'decimal') => {
    const error = mostrar(c)
    const comunes = {
      ref: (el: HTMLInputElement | null) => { campos.current[c] = el },
      'aria-label': `${REGLAS[c].etiqueta} de ${fila.codigo}`,
      'aria-invalid': error !== null,
      'aria-describedby': error ? `${base}-${c}-error` : undefined,
      value: fila.valores[c],
      disabled: fila.guardando,
      onFocus: (e: { target: HTMLInputElement }) => e.target.select(),
      onChange: (e: { target: { value: string } }) => onCambiar(c, e.target.value),
    }
    return (
      <div className="campo-linea">
        {/* S-67: el costo se escribe con separador de miles. */}
        {c === 'costo_unitario' ? <CampoMoneda {...comunes} /> : <input inputMode={modo} autoComplete="off" {...comunes} />}
        {error && <small id={`${base}-${c}-error`} className="ayuda error">{error}</small>}
      </div>
    )
  }

  return (
    <>
      <tr ref={filaRef} data-item-id={it.id} className="fila-edicion" onKeyDown={alPulsar} onBlur={alSalirDelFoco}>
        <td data-label="Referencia" className="celda-referencia">
          <BotonReferencia codigo={fila.codigo} descripcion={it.referencia?.descripcion} onAbrir={() => onVerReferencia(it.referencia_id)} />
        </td>
        <td data-label="Cant.">{numero('cantidad', 'numeric')}</td>
        <td data-label="Costo">{numero('costo_unitario', 'decimal')}</td>
        <td data-label="Desc. %">
          {fila.descuentoBloqueado
            ? <span className="celda-bloqueada" title={AYUDA_DESCUENTO_LINEA}>{formatoNumero(fila.originales.descuento_porcentaje)} %</span>
            : numero('descuento_porcentaje', 'decimal')}
        </td>
        <td data-label="IVA %">
          <div className="campo-linea">
            <select
              ref={(el) => { campos.current.iva_porcentaje = el }}
              aria-label={`IVA % de ${fila.codigo}`}
              value={fila.valores.iva_porcentaje}
              disabled={fila.guardando}
              onChange={(e) => onCambiar('iva_porcentaje', e.target.value)}
            >
              {ivas.map((v) => <option key={v} value={String(v)}>{v === 0 ? '0 % · sin IVA' : `${formatoNumero(String(v))} %`}</option>)}
            </select>
          </div>
        </td>
        <td data-label="Neto">{it.neto === null ? '—' : pesos(it.neto)}</td>
        <td data-label="IVA">{it.iva === null ? '—' : pesos(it.iva)}</td>
        <td data-label="" className="acciones-linea">
          <button type="button" className="primario" disabled={fila.guardando} onClick={onGuardar}>{fila.guardando ? 'Guardando…' : 'Guardar'}</button>
          <button type="button" className="secundario" disabled={fila.guardando} onClick={onCancelar}>Cancelar</button>
        </td>
      </tr>
      {fila.errorServidor && (
        <tr className="fila-error">
          <td colSpan={8} role="alert">{fila.errorServidor}</td>
        </tr>
      )}
    </>
  )
}
