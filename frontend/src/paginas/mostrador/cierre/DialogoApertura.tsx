import { useRef, useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { AvisoPagina } from '../../../componentes/AvisoPagina'
import { AxiosError } from 'axios'
import { api, erroresCampo, mensajeError } from '../../../api/cliente'
import { type AperturaCaja } from '../../../api/tipos'
import Dialogo, { DialogoSeccion } from '../../../componentes/Dialogo'
import CampoMoneda from '../../../componentes/CampoMoneda'
import { formatoNumero, leerNumero, pesos } from '../../../componentes/numeros'
import { formatearFecha, formatearFechaHora } from '../../../utilidades/fechas'
import BotonCancelar from '../../../componentes/BotonCancelar'

/**
 * S-84: "Apertura $ 650.000 · del cierre del 25/11" (arrastre) o "· cambiada a mano" (con el motivo
 * y lo que dejó el cierre anterior en un desplegable accesible por teclado). Cerrado: solo el valor.
 */
export function TextoApertura({ apertura: a, cerrado }: { apertura: AperturaCaja; cerrado: boolean }) {
  const manual = cerrado ? a.origen_usado === 'manual' : a.origen === 'manual'
  return (
    <span className="caja-apertura-texto">
      <span>Apertura <strong>{pesos(a.valor)}</strong></span>
      {!cerrado && a.origen === 'arrastre' && a.desde_cierre && <span className="caja-apertura-origen">· del cierre del {formatearFecha(a.desde_cierre).slice(0, 5)}</span>}
      {!cerrado && manual && (
        // S-100: una línea; el texto completo (y lo que dejó el cierre anterior) en el title.
        <small
          className="caja-apertura-cambio"
          title={[
            `Cambiada por ${a.fijado_por?.name ?? '—'}${a.fijado_at ? `, ${formatearFechaHora(a.fijado_at)}` : ''}: ${a.motivo ?? 'sin motivo'}`,
            a.cierre_anterior_valor !== null ? `El cierre anterior dejó ${pesos(a.cierre_anterior_valor)}.` : '',
          ].filter(Boolean).join(' ')}
        >
          Cambiada por {a.fijado_por?.name ?? '—'}: {a.motivo ?? 'sin motivo'}
        </small>
      )}
    </span>
  )
}

/**
 * S-84: "Cambiar apertura" (o "Abrir caja" el primer día). El valor se precarga con la apertura
 * actual; "Usar la del cierre anterior" pone lo que dejó el último cierre.
 * S-100: el motivo (3 a 200) es obligatorio si el valor difiere de eso o si se modifica un cambio
 * manual ya guardado (también para volver al arrastre); el primer día sin cierres es opcional. Lo
 * decide y valida el servidor; aquí solo se anticipa.
 */
export function DialogoApertura({ fecha, apertura, base = '0', onCerrar, onGuardada }: {
  fecha: string
  apertura: AperturaCaja | null
  /** S-98: la base fija no se incluye en la apertura. */
  base?: string
  onCerrar: () => void
  onGuardada: (a: AperturaCaja | null) => void
}) {
  const arrastre = apertura?.cierre_anterior_valor ?? null
  const inicial = apertura ? formatoNumero(apertura.valor) : ''
  const [valor, setValor] = useState(inicial)
  const [motivo, setMotivo] = useState(apertura?.origen === 'manual' ? apertura.motivo ?? '' : '')
  const n = leerNumero(valor)
  const valido = n !== null && !Number.isNaN(n) && n >= 0 && Math.round(n * 100) === n * 100
  const difiere = arrastre !== null && valido && Math.abs((n ?? 0) - Number(arrastre)) >= 0.005
  const primerDia = !apertura
  // S-100: un cambio manual vigente que se modifica (cualquier valor distinto del vigente).
  const manualVigente = apertura?.origen === 'manual'
  const cambiaManual = manualVigente && valido && Math.abs((n ?? 0) - Number(apertura?.valor ?? 0)) >= 0.005
  const motivoObligatorio = arrastre !== null && (difiere || cambiaManual)
  const motivoFalta = motivoObligatorio && motivo.trim().length < 3
  // Igual al arrastre sin cambio previo: no hay nada que guardar.
  const nadaQueCambiar = arrastre !== null && valido && !difiere && !manualVigente
  const campoMotivo = useRef<HTMLInputElement>(null)

  const guardar = useMutation({
    mutationFn: async () => (await api.put<{ apertura: AperturaCaja | null }>(`/caja/dias/${fecha}/apertura`, { valor: n, motivo: motivo.trim() || null })).data,
    onSuccess: (d) => onGuardada(d.apertura),
  })
  const errores: Record<string, string> = guardar.isError ? erroresCampo(guardar.error) : {}
  if (guardar.isError && guardar.error instanceof AxiosError) {
    const datos = guardar.error.response?.data as { campo?: string; message?: string } | undefined
    if (datos?.campo && datos.message) errores[datos.campo] = datos.message
  }
  const general = guardar.isError && Object.keys(errores).length === 0 ? mensajeError(guardar.error) : null
  const enviar = () => {
    // S-100: obligatorio y vacío → el foco va al motivo.
    if (motivoFalta) { campoMotivo.current?.focus(); return }
    if (valido && !nadaQueCambiar && !guardar.isPending) guardar.mutate()
  }
  const razon = !valido ? null : nadaQueCambiar ? null : motivoFalta ? 'Falta el motivo' : null

  return (
    <Dialogo
      titulo={primerDia ? 'Abrir la caja' : 'Cambiar la apertura'}
      descripcion={`Caja del ${formatearFecha(fecha)}`}
      modificado={valor !== inicial || motivo.trim() !== (apertura?.origen === 'manual' ? apertura.motivo ?? '' : '')}
      pendiente={guardar.isPending}
      onCerrar={onCerrar}
      onEnviar={enviar}
      pie={(
        <>
          {razon && <small className="ayuda apertura-razon" role="status">{razon}</small>}
          <BotonCancelar />
          <button type="submit" className="primario" disabled={!valido || motivoFalta || nadaQueCambiar || guardar.isPending}>{guardar.isPending ? 'Guardando…' : 'Guardar apertura'}</button>
        </>
      )}
    >
      <DialogoSeccion>
        <label htmlFor="apertura-valor">
          <span className="etiqueta-campo">Efectivo de apertura (sin la base)<span className="obligatorio" aria-hidden="true">*</span></span>
        </label>
        <CampoMoneda
          id="apertura-valor"
          autoFocus
          placeholder="Ej: 200.000"
          value={valor}
          aria-invalid={(valor.trim() !== '' && !valido) || !!errores.valor}
          aria-describedby="apertura-ayuda"
          onChange={(e) => { setValor(e.target.value); guardar.reset() }}
        />
        <small id="apertura-ayuda" className={(valor.trim() !== '' && !valido) || errores.valor ? 'ayuda error' : 'ayuda'}>
          {errores.valor ?? (valor.trim() !== '' && !valido
            ? 'Escriba un valor en pesos, 0 o mayor, con máximo 2 decimales.'
            : `La base de ${pesos(base)} no se incluye. Solo el efectivo para el cuadre que ya está en la caja al empezar (puede ser 0). Lo que llegue durante el día desde la Caja General se registra como ingreso externo.`)}
        </small>
        {arrastre !== null && (
          <button type="button" className="secundario boton-44 apertura-usar-cierre" onClick={() => { setValor(formatoNumero(arrastre)); guardar.reset() }}>
            Usar la del cierre anterior ({pesos(arrastre)})
          </button>
        )}
        <label htmlFor="apertura-motivo">
          <span className="etiqueta-campo">
            Motivo{motivoObligatorio && <span className="obligatorio" aria-hidden="true">*</span>}
            {motivoObligatorio && <span className="contador-motivo" aria-hidden="true">{motivo.trim().length}/200</span>}
          </span>
        </label>
        <input
          ref={campoMotivo}
          id="apertura-motivo"
          required={motivoObligatorio}
          maxLength={200}
          value={motivo}
          aria-invalid={(motivoFalta && motivo !== '') || !!errores.motivo}
          aria-describedby="apertura-motivo-ayuda"
          onChange={(e) => { setMotivo(e.target.value); guardar.reset() }}
        />
        <small id="apertura-motivo-ayuda" className={errores.motivo ? 'ayuda error' : 'ayuda'}>
          {errores.motivo ?? (motivoObligatorio ? 'Explique por qué cambia la apertura (mín. 3 caracteres).' : 'Opcional.')}
        </small>
        {nadaQueCambiar && <p className="ayuda" role="status">Es la misma apertura del cierre anterior; no hay nada que cambiar.</p>}
        {(general || errores.fecha) && <AvisoPagina tono="error">{general ?? errores.fecha}</AvisoPagina>}
      </DialogoSeccion>
    </Dialogo>
  )
}
