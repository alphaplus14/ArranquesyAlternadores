import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useMutation } from '@tanstack/react-query'
import { AvisoPagina } from '../../../componentes/AvisoPagina'
import { api, mensajeError } from '../../../api/cliente'
import { type CierreCaja } from '../../../api/tipos'
import Confirmar from '../../../componentes/Confirmar'
import Icono from '../../../componentes/Icono'
import CampoMoneda from '../../../componentes/CampoMoneda'
import { formatoNumero, leerNumero, pesos } from '../../../componentes/numeros'
import { formatearFecha } from '../../../utilidades/fechas'

/** `porRegistro` (S-157): solo el efectivo contado y la observación; no hay «esperado» ni diferencia de arqueo. */
export function CierreGuardado({ cierre, porRegistro = false }: { cierre: CierreCaja; porRegistro?: boolean }) {
  const dif = Number(cierre.diferencia)
  if (porRegistro) {
    return (
      <dl className="desglose-efectivo cierre-guardado">
        <div><dt>Efectivo contado en caja</dt><dd>{pesos(cierre.efectivo_contado)}</dd></div>
        {cierre.observacion && <div><dt>Observación</dt><dd>{cierre.observacion}</dd></div>}
      </dl>
    )
  }
  return (
    <dl className="desglose-efectivo cierre-guardado">
      {cierre.apertura !== null && <div><dt>Apertura</dt><dd>{pesos(cierre.apertura)}</dd></div>}
      <div><dt>Efectivo contado (todo el cajón)</dt><dd>{pesos(cierre.efectivo_contado)}</dd></div>
      {/* Solo los cierres de S-98 guardaron la base aparte (S-143: los nuevos la traen en la apertura y guardan 0). */}
      {Number(cierre.base) > 0 && (
        <>
          <div className="caja-base"><dt>− Base de caja</dt><dd>{pesos(cierre.base)}</dd></div>
          <div><dt>Efectivo para el cuadre</dt><dd>{pesos(cierre.efectivo_para_cuadre)}</dd></div>
        </>
      )}
      <div><dt>Efectivo esperado</dt><dd>{pesos(cierre.efectivo_esperado)}</dd></div>
      <div className={dif === 0 ? 'total' : 'total diferencia'}><dt>Diferencia</dt><dd>{dif > 0 ? '+' : ''}{pesos(cierre.diferencia)}</dd></div>
      {cierre.observacion && <div><dt>Observación</dt><dd>{cierre.observacion}</dd></div>}
    </dl>
  )
}

/**
 * Efectivo contado con diferencia en vivo, observación opcional (plegada tras "+ Agregar
 * observación") y "Cerrar día" con confirmación. Va al pie de la tarjeta: siempre visible.
 */
export function FormularioCierre({ fecha, esperado, bloqueado, onCerrado, porRegistro = false, intermedio, onContado }: { fecha: string; esperado: string; bloqueado: boolean; onCerrado: () => void; porRegistro?: boolean; /** Va entre el campo y la observación; recibe el contado digitado (null si está vacío o mal). */ intermedio?: (contado: number | null) => ReactNode; /** S-163: avisa el contado digitado (null si está vacío o mal) para recalcular las tarjetas. */ onContado?: (contado: number | null) => void }) {
  const [contado, setContado] = useState('')
  const [observacion, setObservacion] = useState('')
  const [conObservacion, setConObservacion] = useState(false)
  const [confirmando, setConfirmando] = useState(false)
  const n = leerNumero(contado)
  const valido = n !== null && !Number.isNaN(n) && n >= 0
  // S-163: el total del día y el faltante de la meta se recalculan en vivo con el contado que se escribe (solo en pantalla).
  useEffect(() => { onContado?.(valido ? n : null) }, [valido, n, onContado])
  // S-143: se cuenta todo el cajón y se compara con el esperado, que ya trae la base (la apertura).
  const diferencia = valido ? Math.round((n - Number(esperado)) * 100) / 100 : null
  // S-101: la observación se ve si se abrió o si ya tiene texto (subir el contado no la esconde).
  const verObservacion = conObservacion || observacion !== ''
  const botonObservacion = useRef<HTMLButtonElement>(null)
  /** Quita la observación (vacía y cierra) y devuelve el foco a «Agregar observación». No aplica si es obligatoria. */
  const quitarObservacion = () => {
    setObservacion('')
    setConObservacion(false)
    setTimeout(() => botonObservacion.current?.focus(), 0)
  }

  const cerrar = useMutation({
    mutationFn: async () => (await api.post('/caja/cierres', { fecha, efectivo_contado: n, observacion: observacion.trim() || null })).data,
    onSuccess: () => {
      setConfirmando(false)
      onCerrado()
    },
  })

  // S-94: la confirmación va FUERA del <form> (hermana, no hija) y el submit solo cuenta si viene de
  // este mismo formulario; antes, el submit del diálogo subía hasta aquí y lo reabría.
  return (
    <>
    <form className="caja-form-cierre" onSubmit={(e) => { e.preventDefault(); if (e.target !== e.currentTarget) return; if (valido && !bloqueado && !cerrar.isPending) setConfirmando(true) }}>
      <label htmlFor="caja-contado" className="etiqueta-campo">{porRegistro ? 'Efectivo contado en caja' : 'Efectivo contado (todo el cajón)'}<span className="obligatorio" aria-hidden="true">*</span></label>
      <CampoMoneda
        entero
        id="caja-contado"
        autoFocus={porRegistro}
        placeholder={porRegistro ? 'Ej: 1.250.000' : `Ej: ${formatoNumero(Number(esperado))}`}
        value={contado}
        aria-invalid={contado.trim() !== '' && !valido}
        aria-describedby={porRegistro ? undefined : 'cierre-diferencia'}
        onChange={(e) => { setContado(e.target.value); cerrar.reset() }}
      />
      {porRegistro && intermedio?.(valido ? n : null)}
      {!porRegistro && <small id="cierre-diferencia" className={`${diferencia !== null && diferencia !== 0 ? 'ayuda error' : 'ayuda'} caja-diferencia${diferencia === 0 ? ' cuadra' : diferencia !== null ? ' descuadra' : ''}`} role="status">
        {contado.trim() !== '' && !valido ? 'Escriba un valor en pesos, 0 o mayor.'
          : diferencia === null ? `En el cajón debe haber ${pesos(esperado)}`
            : diferencia === 0 ? 'Cuadra con el efectivo esperado.' : `${diferencia > 0 ? 'Sobran' : 'Faltan'} ${pesos(Math.abs(diferencia))}.`}
      </small>}
      {porRegistro && contado.trim() !== '' && !valido && <small className="ayuda error">Escriba un valor en pesos, 0 o mayor.</small>}
      {/* RF-25: «Agregar observación» y «Cerrar día» quedan fijos al pie de la tarjeta, fuera de la zona con scroll. */}
      <div className="caja-cierre-pie">
      {verObservacion ? (
        <div className="caja-observacion">
          <label htmlFor="caja-observacion" className="etiqueta-campo">Observación (opcional)</label>
          <div className="caja-observacion-fila">
            <input
              id="caja-observacion"
              autoFocus={conObservacion}
              maxLength={255}
              value={observacion}
              onChange={(e) => setObservacion(e.target.value)}
              onKeyDown={(e) => {
                // S-101: Escape quita la observación (con o sin texto).
                if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); quitarObservacion() }
              }}
            />
            <button type="button" className="secundario boton-44 caja-quitar-observacion" aria-label="Quitar la observación" title="Quitar la observación" onClick={quitarObservacion}>
              <Icono nombre="quitar" />
              <span>Quitar</span>
            </button>
          </div>
        </div>
      ) : (
        <button ref={botonObservacion} type="button" className="secundario boton-44 caja-agregar-observacion" onClick={() => setConObservacion(true)}>
          <Icono nombre="mas" />
          Agregar observación
        </button>
      )}
      {cerrar.isError && !confirmando && <AvisoPagina tono="error">{mensajeError(cerrar.error)}</AvisoPagina>}
      <button type="submit" className="primario boton-44 caja-boton-cerrar" disabled={!valido || bloqueado || cerrar.isPending}>Cerrar día</button>
      </div>
    </form>
      {confirmando && (
        <Confirmar
          titulo={`Cerrar la caja del ${formatearFecha(fecha)}`}
          texto={`Efectivo contado ${pesos(n ?? 0)}${porRegistro ? '' : `; esperado ${pesos(esperado)}; diferencia ${pesos(diferencia ?? 0)}`}. Después de cerrar, el día queda en solo lectura (solo el administrador lo reabre).`}
          accion="Cerrar día"
          pendiente={cerrar.isPending}
          error={cerrar.isError ? mensajeError(cerrar.error) : null}
          onConfirmar={() => { if (!cerrar.isPending) cerrar.mutate() }}
          onCancelar={() => { setConfirmando(false); cerrar.reset() }}
        />
      )}
    </>
  )
}
