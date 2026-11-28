import { useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { AvisoPagina } from '../../../componentes/AvisoPagina'
import { api, erroresCampo, mensajeError } from '../../../api/cliente'
import { etiquetaCuenta, type TipoDocumentoVenta } from '../../../api/tipos'
import Dialogo, { DialogoSeccion } from '../../../componentes/Dialogo'
import CampoMoneda from '../../../componentes/CampoMoneda'
import { leerNumero } from '../../../componentes/numeros'
import { useCuentasPago } from '../../../hooks/useCatalogos'
import BotonCancelar from '../../../componentes/BotonCancelar'

/**
 * S-76: recaudo de una factura o remisión a crédito de Contapyme que no está en las ventas a crédito
 * del sistema. Solo entra a la caja del día (no toca la cartera de clientes). El backend decide.
 */
export function DialogoRecaudo({ fecha, onCerrar, onGuardado }: { fecha: string; onCerrar: () => void; onGuardado: () => void }) {
  const [tipo, setTipo] = useState<TipoDocumentoVenta | ''>('')
  const [numero, setNumero] = useState('')
  const [valor, setValor] = useState('')
  const [cuenta, setCuenta] = useState<number | ''>('')
  const [observacion, setObservacion] = useState('')
  const cuentas = useCuentasPago()
  const activas = cuentas.data ?? []
  const cuentaElegida = cuenta !== '' && activas.some((c) => c.id === cuenta) ? cuenta : (activas.find((c) => c.tipo === 'efectivo')?.id ?? '')
  const n = leerNumero(valor)
  const valorMalo = valor.trim() !== '' && (n === null || Number.isNaN(n) || n <= 0)
  const listo = tipo !== '' && numero.trim() !== '' && n !== null && !Number.isNaN(n) && n > 0 && cuentaElegida !== ''

  const guardar = useMutation({
    mutationFn: async () => (await api.post(`/caja/dias/${fecha}/recaudos`, {
      tipo_documento: tipo, numero_documento: numero.trim(), valor: n, cuenta_pago_id: cuentaElegida, observacion: observacion.trim() || null,
    })).data,
    onSuccess: onGuardado,
  })
  const errores = guardar.isError ? erroresCampo(guardar.error) : {}
  const general = guardar.isError && Object.keys(errores).length === 0 ? mensajeError(guardar.error) : null

  return (
    <Dialogo
      titulo="Recaudo de cartera SAS"
      descripcion="Facturas de Contapyme que no están en el sistema: solo se anota el cobro, no baja la cartera."
      variante="ancha"
      onCerrar={onCerrar}
      pendiente={guardar.isPending}
      onEnviar={() => { if (listo && !guardar.isPending) guardar.mutate() }}
      pie={(
        <>
          <BotonCancelar />
          <button type="submit" className="primario" disabled={!listo || guardar.isPending}>{guardar.isPending ? 'Guardando…' : 'Registrar recaudo'}</button>
        </>
      )}
    >
      <DialogoSeccion>
        <div className="campos-dos">
          <label>
            <span className="etiqueta-campo">Tipo de documento<span className="obligatorio" aria-hidden="true">*</span></span>
            <select autoFocus required value={tipo} aria-invalid={!!errores.tipo_documento} onChange={(e) => { setTipo(e.target.value as TipoDocumentoVenta | ''); guardar.reset() }}>
              <option value="">Seleccione…</option>
              <option value="factura">Factura</option>
              <option value="remision">Remisión</option>
            </select>
            {errores.tipo_documento && <small className="ayuda error">{errores.tipo_documento}</small>}
          </label>
          <label>
            <span className="etiqueta-campo">N.º del documento<span className="obligatorio" aria-hidden="true">*</span></span>
            <input required maxLength={60} autoComplete="off" value={numero} aria-invalid={!!errores.numero_documento} onChange={(e) => { setNumero(e.target.value); guardar.reset() }} />
            {errores.numero_documento && <small className="ayuda error">{errores.numero_documento}</small>}
          </label>
        </div>
        <div className="campos-dos">
          <label>
            <span className="etiqueta-campo">Valor recaudado<span className="obligatorio" aria-hidden="true">*</span></span>
            <CampoMoneda required placeholder="Ej: 150.000" value={valor} aria-invalid={valorMalo || !!errores.valor} onChange={(e) => { setValor(e.target.value); guardar.reset() }} />
            {(valorMalo || errores.valor) && <small className="ayuda error">{errores.valor ?? 'Debe ser mayor que 0.'}</small>}
          </label>
          <label>
            <span className="etiqueta-campo">Cuenta de pago<span className="obligatorio" aria-hidden="true">*</span></span>
            <select value={cuentaElegida} aria-invalid={!!errores.cuenta_pago_id} onChange={(e) => { setCuenta(e.target.value === '' ? '' : Number(e.target.value)); guardar.reset() }}>
              {cuentaElegida === '' && <option value="">{cuentas.isLoading ? 'Cargando…' : 'Seleccione…'}</option>}
              {activas.map((c) => <option key={c.id} value={c.id}>{etiquetaCuenta(c)}</option>)}
            </select>
            {errores.cuenta_pago_id && <small className="ayuda error">{errores.cuenta_pago_id}</small>}
          </label>
        </div>
        <label>
          <span className="etiqueta-campo">Observación (opcional)</span>
          <textarea maxLength={500} rows={2} value={observacion} aria-invalid={!!errores.observacion} onChange={(e) => setObservacion(e.target.value)} />
          {errores.observacion && <small className="ayuda error">{errores.observacion}</small>}
        </label>
        {general && <AvisoPagina tono="error">{general}</AvisoPagina>}
      </DialogoSeccion>
    </Dialogo>
  )
}
