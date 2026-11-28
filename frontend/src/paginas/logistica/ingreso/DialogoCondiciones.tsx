import { useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { api, erroresCampo, mensajeError } from '../../../api/cliente'
import { useAvisoTexto } from '../../../componentes/Avisos'
import Dialogo, { DialogoSeccion } from '../../../componentes/Dialogo'
import type { FormaPago, Ingreso } from '../../../api/tipos'
import { sumarDias } from '../../../componentes/fechas'
import CampoDescuento, { type ModoDescuento } from '../../../componentes/CampoDescuento'
import TarjetaDescuento from '../../../componentes/ingresos/TarjetaDescuento'
import { formatoNumero, leerNumero } from '../../../componentes/numeros'
import BotonCancelar from '../../../componentes/BotonCancelar'
import { AYUDA_DESCUENTO_DOCUMENTO } from '../lineaIngreso'

/**
 * RF-16 / RF-09: forma de pago, vencimiento y descuento del documento de un borrador.
 * A crédito, el vencimiento se prellena con fecha + plazo del proveedor y se corrige con el que
 * trae el documento. Las reglas (obligatorio, no antes de la fecha, descuento ≤ subtotal) las
 * valida el backend; sus mensajes salen junto a cada campo.
 */
export function DialogoCondiciones({ ingreso, descuentoBloqueado, onGuardado, onCerrar }: {
  ingreso: Ingreso
  /** Hay líneas con descuento: el campo del documento no aparece (S-86, S-95). */
  descuentoBloqueado: boolean
  onGuardado: (ingreso: Ingreso) => void
  onCerrar: () => void
}) {
  const plazo = ingreso.proveedor?.plazo_dias ?? null
  const [forma, setForma] = useState<FormaPago>(ingreso.forma_pago)
  const [vence, setVence] = useState(ingreso.vence_el ?? '')
  const porcentaje = ingreso.descuento_documento_porcentaje
  const [modo, setModo] = useState<ModoDescuento>(porcentaje !== null ? '%' : '$')
  // S-67: en pesos se escribe con separador de miles; en % queda como número simple.
  const [descuento, setDescuento] = useState(porcentaje !== null ? String(Number(porcentaje)) : formatoNumero(ingreso.descuento_documento))
  const cambiarModo = (nuevo: ModoDescuento) => {
    if (nuevo === modo) return
    const n = nuevo === '%' ? leerNumero(descuento) : (descuento.trim() === '' ? null : Number(descuento))
    setModo(nuevo)
    setDescuento(n === null || Number.isNaN(n) ? '' : nuevo === '%' ? String(n) : formatoNumero(n))
  }

  const cambiarForma = (nueva: FormaPago) => {
    setForma(nueva)
    // Prellenado: solo sugiere; el usuario lo corrige con la fecha del documento.
    if (nueva === 'credito' && vence === '' && plazo !== null) setVence(sumarDias(ingreso.fecha, plazo))
  }

  const guardar = useMutation({
    mutationFn: async () => (await api.patch<Ingreso>(`/ingresos/${ingreso.id}`, {
      forma_pago: forma,
      vence_el: forma === 'credito' ? vence || null : null,
      // S-22: uno u otro, nunca los dos.
      [modo === '%' ? 'descuento_documento_porcentaje' : 'descuento_documento']: descuento === '' ? 0 : modo === '$' ? leerNumero(descuento) : descuento,
    })).data,
    onSuccess: onGuardado,
  })
  const errores = guardar.isError ? erroresCampo(guardar.error) : {}
  const general = guardar.isError && Object.keys(errores).length === 0 ? mensajeError(guardar.error) : null
  useAvisoTexto(general)

  return (
    <Dialogo
      titulo="Condiciones del documento"
      onCerrar={onCerrar}
      pendiente={guardar.isPending}
      onEnviar={() => guardar.mutate()}
      pie={(
        <>
          <BotonCancelar />
          <button type="submit" className="primario" disabled={guardar.isPending}>{guardar.isPending ? 'Guardando…' : 'Guardar'}</button>
        </>
      )}
    >
      <DialogoSeccion titulo="Pago">
        <label>Forma de pago
          <select autoFocus value={forma} onChange={(e) => cambiarForma(e.target.value as FormaPago)}>
            <option value="contado">Contado</option>
            <option value="credito">Crédito</option>
          </select>
        </label>
        {forma === 'credito' && (
          <label>Vence el
            <input type="date" aria-invalid={!!errores.vence_el} aria-describedby="vence-ayuda" value={vence} onChange={(e) => setVence(e.target.value)} />
            <small id="vence-ayuda" className={errores.vence_el ? 'ayuda error' : 'ayuda'}>
              {errores.vence_el ?? (plazo !== null
                ? `Sugerido: fecha del documento + ${plazo} días del proveedor. Corríjalo con el que trae el documento.`
                : 'Escriba el vencimiento que trae el documento.')}
            </small>
          </label>
        )}
      </DialogoSeccion>
      <DialogoSeccion>
        {/* S-95: la misma tarjeta de la corrección, en solo lectura de condición (la lógica S-86 del borrador no cambia). */}
        <TarjetaDescuento
          id="condiciones-descuento"
          soloLectura
          condicion={descuentoBloqueado ? 'producto' : (Number(modo === '%' ? descuento || 0 : leerNumero(descuento) ?? 0) > 0 ? 'documento' : 'ninguno')}
          contenido={descuentoBloqueado ? (
            <p className="ayuda">{AYUDA_DESCUENTO_DOCUMENTO}.</p>
          ) : (
            <>
              <CampoDescuento
                id="descuento-condiciones"
                etiqueta="Valor del descuento"
                modo={modo}
                valor={descuento}
                error={errores.descuento_documento ?? errores.descuento_documento_porcentaje}
                onModo={cambiarModo}
                onValor={setDescuento}
              />
              <small className="ayuda">Se reparte entre todos los ítems antes del IVA. Si todavía no hay ítems, se guarda y se aplica cuando los agregue.</small>
            </>
          )}
        />
      </DialogoSeccion>
    </Dialogo>
  )
}

