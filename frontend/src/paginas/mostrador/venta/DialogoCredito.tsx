import { useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { AvisoPagina } from '../../../componentes/AvisoPagina'
import { api, erroresCampo, mensajeError } from '../../../api/cliente'
import { type Cliente, type TipoDocumentoVenta, type Venta as TVenta } from '../../../api/tipos'
import Dialogo, { DialogoSeccion } from '../../../componentes/Dialogo'
import SelectorCliente from '../../../componentes/mostrador/SelectorCliente' // S-72
import { leerNumero } from '../../../componentes/numeros'
import CampoMoneda from '../../../componentes/CampoMoneda' // S-67
import BotonCancelar from '../../../componentes/BotonCancelar'

/**
 * RF-14 cambiado (S-73): la venta a crédito es un registro de cartera sin ítems: cliente + factura o
 * remisión + valor total con IVA incluido. No baja inventario (los productos se descargan aparte con
 * una venta normal de mostrador). Nace cerrada; tipo y valor no se editan: se anula con motivo y se
 * registra de nuevo. El número es solo una referencia: este sistema no factura.
 */
export function DialogoCredito({ onRegistrada, onCerrar }: {
  onRegistrada: (venta: TVenta) => void
  onCerrar: () => void
}) {
  const [elegido, setElegido] = useState<Cliente | null>(null)
  const [selectorSucio, setSelectorSucio] = useState(false)
  const [tipo, setTipo] = useState<TipoDocumentoVenta | ''>('')
  const [valor, setValor] = useState('')
  const [numero, setNumero] = useState('')
  const n = leerNumero(valor)
  const valorValido = n !== null && !Number.isNaN(n) && n > 0

  const registrar = useMutation({
    mutationFn: async () => (await api.post<TVenta>('/ventas/credito', {
      cliente_id: elegido?.id,
      tipo_documento: tipo,
      valor_total: n,
      numero_documento: numero.trim() || null,
    })).data,
    onSuccess: onRegistrada,
  })
  const errores = registrar.isError ? erroresCampo(registrar.error) : {}
  const listo = !!elegido && tipo !== '' && valorValido && !registrar.isPending
  const limpiarError = () => { if (registrar.isError) registrar.reset() }

  return (
    <Dialogo
      titulo="Nueva venta a crédito"
      variante="ancha"
      onCerrar={onCerrar}
      pendiente={registrar.isPending}
      // S-72: texto en el buscador o un alta a medias cuentan como cambios, igual que los campos.
      modificado={selectorSucio || elegido !== null || tipo !== '' || valor.trim() !== '' || numero.trim() !== ''}
      pie={(
        <>
          <BotonCancelar />
          <button type="button" className="primario" disabled={!listo} onClick={() => registrar.mutate()}>
            {registrar.isPending ? 'Registrando…' : 'Registrar venta a crédito'}
          </button>
        </>
      )}
    >
      <DialogoSeccion titulo="Cliente">
        <SelectorCliente elegido={elegido} onElegir={(c) => { setElegido(c); limpiarError() }} onSucio={setSelectorSucio} />
        {errores.cliente_id && <small className="ayuda error">{errores.cliente_id}</small>}
      </DialogoSeccion>
      <DialogoSeccion titulo="Documento">
        <div className="credito-campos">
          <label>Tipo de documento
            <select required value={tipo} aria-invalid={!!errores.tipo_documento} onChange={(e) => { setTipo(e.target.value as TipoDocumentoVenta | ''); limpiarError() }}>
              <option value="" disabled>Seleccione…</option>
              <option value="factura">Factura</option>
              <option value="remision">Remisión</option>
            </select>
            {errores.tipo_documento && <small className="ayuda error">{errores.tipo_documento}</small>}
          </label>
          <label>Valor total (IVA incluido)
            <CampoMoneda required value={valor} aria-invalid={(valor.trim() !== '' && !valorValido) || !!errores.valor_total} onChange={(e) => { setValor(e.target.value); limpiarError() }} />
            {errores.valor_total && <small className="ayuda error">{errores.valor_total}</small>}
          </label>
          <label>N.º de la factura o remisión (opcional)
            <input maxLength={40} value={numero} aria-invalid={!!errores.numero_documento} onChange={(e) => { setNumero(e.target.value); limpiarError() }} />
            {errores.numero_documento && <small className="ayuda error">{errores.numero_documento}</small>}
          </label>
        </div>
        {registrar.isError && Object.keys(errores).length === 0 && <AvisoPagina tono="error">{mensajeError(registrar.error)}</AvisoPagina>}
      </DialogoSeccion>
    </Dialogo>
  )
}
