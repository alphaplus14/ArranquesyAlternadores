import { useRef, useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { AvisoPagina } from '../../../componentes/AvisoPagina'
import { api, mensajeError } from '../../../api/cliente'
import { type CierreCaja } from '../../../api/tipos'
import Confirmar from '../../../componentes/Confirmar'
import Icono from '../../../componentes/Icono'
import CampoMoneda from '../../../componentes/CampoMoneda'
import { formatoNumero, leerNumero, pesos } from '../../../componentes/numeros'
import { formatearFecha } from '../../../utilidades/fechas'

export function CierreGuardado({ cierre }: { cierre: CierreCaja }) {
  const dif = Number(cierre.diferencia)
  return (
    <dl className="desglose-efectivo cierre-guardado">
      {cierre.apertura !== null && <div><dt>Apertura</dt><dd>{pesos(cierre.apertura)}</dd></div>}
      <div><dt>Efectivo contado (todo el cajón)</dt><dd>{pesos(cierre.efectivo_contado)}</dd></div>
      {/* S-98: en los cierres anteriores la base es 0 y se ven igual que antes. */}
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
export function FormularioCierre({ fecha, esperado, base = '0', bloqueado, onCerrado }: { fecha: string; esperado: string; base?: string; bloqueado: boolean; onCerrado: () => void }) {
  const [contado, setContado] = useState('')
  const [observacion, setObservacion] = useState('')
  const [conObservacion, setConObservacion] = useState(false)
  const [confirmando, setConfirmando] = useState(false)
  const n = leerNumero(contado)
  const valido = n !== null && !Number.isNaN(n) && n >= 0
  // S-98: se cuenta todo el cajón; la base no cuenta para el cuadre.
  const nBase = Number(base)
  const enCajon = Number(esperado) + nBase
  const paraCuadre = valido ? Math.round((n - nBase) * 100) / 100 : null
  const diferencia = paraCuadre !== null ? Math.round((paraCuadre - Number(esperado)) * 100) / 100 : null
  // Supuesto S-98: faltar la base solo avisa, pero la observación se vuelve obligatoria.
  const faltaBase = valido && nBase > 0 && n < nBase
  const faltaObservacion = faltaBase && observacion.trim() === ''
  // S-101: la observación se ve si se abrió, si es obligatoria o si ya tiene texto (subir el contado no la esconde).
  const verObservacion = conObservacion || faltaBase || observacion !== ''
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
    <form className="caja-form-cierre" onSubmit={(e) => { e.preventDefault(); if (e.target !== e.currentTarget) return; if (valido && !bloqueado && !faltaObservacion && !cerrar.isPending) setConfirmando(true) }}>
      <label htmlFor="caja-contado" className="etiqueta-campo">Efectivo contado (todo el cajón, base incluida)<span className="obligatorio" aria-hidden="true">*</span></label>
      <CampoMoneda
        id="caja-contado"
        placeholder={`Ej: ${formatoNumero(enCajon)}`}
        value={contado}
        aria-invalid={contado.trim() !== '' && !valido}
        aria-describedby="cierre-diferencia"
        onChange={(e) => { setContado(e.target.value); cerrar.reset() }}
      />
      <small id="cierre-diferencia" className={diferencia !== null && diferencia !== 0 ? 'ayuda error' : 'ayuda'} role="status">
        {contado.trim() !== '' && !valido ? 'Escriba un valor en pesos, 0 o mayor.'
          : diferencia === null ? `Esperado ${pesos(esperado)} · en el cajón ${pesos(enCajon)}`
            : `Base ${pesos(base)} → efectivo para el cuadre ${pesos(paraCuadre ?? 0)}. ${diferencia === 0 ? 'Cuadra con el efectivo esperado.' : `${diferencia > 0 ? 'Sobran' : 'Faltan'} ${pesos(Math.abs(diferencia))}.`}`}
      </small>
      {faltaBase && <div className="aviso error" role="alert">Falta la base: el cajón debe tener al menos {pesos(base)}. Escriba la observación.</div>}
      {verObservacion ? (
        <div className="caja-observacion">
          <label htmlFor="caja-observacion" className="etiqueta-campo">Observación {faltaBase ? <span className="obligatorio" aria-hidden="true">*</span> : '(opcional)'}</label>
          <div className="caja-observacion-fila">
            <input
              id="caja-observacion"
              autoFocus={conObservacion}
              required={faltaBase}
              aria-invalid={faltaObservacion}
              aria-describedby={faltaBase ? 'caja-observacion-obligatoria' : undefined}
              maxLength={255}
              value={observacion}
              onChange={(e) => setObservacion(e.target.value)}
              onKeyDown={(e) => {
                // S-101: Escape quita la observación (con o sin texto), salvo si es obligatoria.
                if (e.key === 'Escape' && !faltaBase) { e.preventDefault(); e.stopPropagation(); quitarObservacion() }
              }}
            />
            {!faltaBase && (
              <button type="button" className="secundario boton-44 caja-quitar-observacion" aria-label="Quitar la observación" title="Quitar la observación" onClick={quitarObservacion}>
                <Icono nombre="quitar" />
                <span>Quitar</span>
              </button>
            )}
          </div>
          {faltaBase && <small id="caja-observacion-obligatoria" className="ayuda">Obligatoria: falta la base de caja</small>}
        </div>
      ) : (
        <button ref={botonObservacion} type="button" className="secundario boton-44 caja-agregar-observacion" onClick={() => setConObservacion(true)}>
          <Icono nombre="mas" />
          Agregar observación
        </button>
      )}
      {cerrar.isError && !confirmando && <AvisoPagina tono="error">{mensajeError(cerrar.error)}</AvisoPagina>}
      <button type="submit" className="primario boton-44 caja-boton-cerrar" disabled={!valido || bloqueado || faltaObservacion || cerrar.isPending}>Cerrar día</button>
    </form>
      {confirmando && (
        <Confirmar
          titulo={`Cerrar la caja del ${formatearFecha(fecha)}`}
          texto={`Efectivo contado ${pesos(n ?? 0)}; base ${pesos(base)}; para el cuadre ${pesos(paraCuadre ?? 0)}; esperado ${pesos(esperado)}; diferencia ${pesos(diferencia ?? 0)}. La base queda en el cajón. Después de cerrar, el día queda en solo lectura (solo el administrador lo reabre).`}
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
