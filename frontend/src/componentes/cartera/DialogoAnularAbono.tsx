import { useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { api, erroresCampo, mensajeError } from '../../api/cliente'
import { NOMBRE_MEDIO, type MedioPago, type ResumenCartera } from '../../api/tipos'
import DialogoApilado from '../DialogoApilado'
import { pesos } from '../numeros'
import { fechaCorta } from '../fechas'
import { Alerta } from '../CentroAlertas'

/**
 * RF-15 (S-14, S-30): anular un abono. S-104: el admin cualquiera; el mostrador, los de hoy (lo decide
 * el servidor). Exige motivo (3 a 500) y muestra el abono y el saldo que vuelve a tener el cliente. El
 * abono no se borra: queda visible, tachado, con el motivo y quién lo anuló. Resta en la caja de hoy.
 */
export default function DialogoAnularAbono({ abono, reciboId, cliente, saldoActual, onAnulado, onCerrar }: {
  /** S-140: con `reciboId` se anula el recibo COMPLETO (todas sus aplicaciones y su saldo a favor). */
  reciboId?: number
  abono: { id: number; fecha: string; valor: string; medio: MedioPago; referencia?: string | null; aplicadoA?: string | null }
  /** Nombre del cliente, para el resumen. */
  cliente?: string
  /** Saldo actual del cliente: tras anular vuelve a ser saldo + valor. */
  saldoActual?: string
  onAnulado: (resumen: ResumenCartera) => void
  onCerrar: () => void
}) {
  const [motivo, setMotivo] = useState('')
  const anular = useMutation({
    mutationFn: async () => (await api.post<{ resumen: ResumenCartera }>(reciboId ? `/recibos/${reciboId}/anulaciones` : `/abonos/${abono.id}/anulaciones`, { motivo: motivo.trim() })).data,
    onSuccess: (d) => onAnulado(d.resumen),
  })
  const errores = anular.isError ? erroresCampo(anular.error) : {}
  const listo = motivo.trim().length >= 3 && !anular.isPending

  return (
    <DialogoApilado
      titulo={reciboId ? 'Anular recibo' : 'Anular abono'}
      nota={(
        <p className="nota-obligatorio">
          {reciboId ? 'Recibo' : 'Abono'} de {pesos(abono.valor)}{reciboId ? ' (se anula completo, con todas sus aplicaciones y su saldo a favor)' : ''}{!reciboId && abono.aplicadoA ? ` a ${abono.aplicadoA === 'General' ? 'las ventas más antiguas' : abono.aplicadoA}` : ''}{cliente ? ` de ${cliente}` : ''}.
          {saldoActual !== undefined && <> El saldo del cliente vuelve a ser {pesos(Number(saldoActual) + Number(abono.valor))}.</>}
        </p>
      )}
      onCerrar={onCerrar}
      onEnviar={() => { if (listo) anular.mutate() }}
      pie={(
        <>
          <button type="button" className="secundario" onClick={onCerrar}>Cancelar</button>
          <button type="submit" className="peligro" disabled={!listo}>{anular.isPending ? 'Anulando…' : reciboId ? 'Anular recibo' : 'Anular abono'}</button>
        </>
      )}
    >
      <dl className="datos-fijos datos-abono">
        <div><dt>Valor</dt><dd>{pesos(abono.valor)}</dd></div>
        <div><dt>Fecha</dt><dd>{fechaCorta(abono.fecha)}</dd></div>
        <div><dt>Medio</dt><dd>{NOMBRE_MEDIO[abono.medio]}{abono.referencia ? ` · ${abono.referencia}` : ''}</dd></div>
      </dl>
      <label>
        <span className="etiqueta-campo">
          Motivo<span className="obligatorio" aria-hidden="true">*</span>
          <span className="contador-motivo" aria-hidden="true">{motivo.trim().length}/500</span>
        </span>
        <textarea required autoFocus minLength={3} maxLength={500} rows={3} value={motivo} aria-invalid={!!errores.motivo} aria-describedby="anular-abono-ayuda" onChange={(e) => { setMotivo(e.target.value); anular.reset() }} />
        <small id="anular-abono-ayuda" className={errores.motivo ? 'ayuda error' : 'ayuda'}>{errores.motivo ?? 'Mínimo 3 caracteres.'}</small>
      </label>
      <div className="aviso atencion" role="note">La anulación resta de la caja de hoy.</div>
      {anular.isError && !errores.motivo && <Alerta tono="error">{mensajeError(anular.error)}</Alerta>}
    </DialogoApilado>
  )
}
