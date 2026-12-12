import { useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { api, erroresCampo, mensajeError } from '../../api/cliente'
import { AvisoPagina } from '../../componentes/AvisoPagina'
import BotonCancelar from '../../componentes/BotonCancelar'
import Dialogo, { DialogoSeccion } from '../../componentes/Dialogo'
import { CLIENTE_VACIO, datosDe, type BorradorCliente } from './datosCliente'

/**
 * S-171 (RF-13): alta de un cliente en modal, desde el botón «Agregar cliente» de Clientes del admin.
 * Mismo POST /clientes y mismo `datosDe()` que el formulario abierto de antes. Un 422 se muestra junto a
 * su campo y la modal sigue abierta; al guardar bien, quien la abrió la cierra y refresca el listado.
 */
export default function DialogoAgregarCliente({ onCerrar, onCreado }: {
  onCerrar: () => void
  /** Recibe el nombre guardado, para la confirmación. */
  onCreado: (nombre: string) => void
}) {
  const [f, setF] = useState<BorradorCliente>(CLIENTE_VACIO)
  const crear = useMutation({
    mutationFn: (datos: ReturnType<typeof datosDe>) => api.post('/clientes', datos),
    onSuccess: (_r, datos) => onCreado(datos.nombre),
  })
  const errores = crear.isError ? erroresCampo(crear.error) : {}
  const general = crear.isError && Object.keys(errores).length === 0 ? mensajeError(crear.error) : null
  const listo = f.nombre.trim() !== '' && !crear.isPending
  const campo = (k: keyof BorradorCliente) => ({
    value: f[k],
    'aria-invalid': !!errores[k],
    'aria-describedby': errores[k] ? `cliente-${k}-error` : undefined,
    onChange: (e: { target: { value: string } }) => { setF({ ...f, [k]: e.target.value }); crear.reset() },
  })
  const error = (k: keyof BorradorCliente) => errores[k] && <small id={`cliente-${k}-error`} className="ayuda error">{errores[k]}</small>

  return (
    <Dialogo
      titulo="Agregar cliente"
      onCerrar={onCerrar}
      pendiente={crear.isPending}
      onEnviar={() => { if (listo) crear.mutate(datosDe(f)) }}
      pie={(
        <>
          <BotonCancelar />
          <button type="submit" className="primario" disabled={!listo}>{crear.isPending ? 'Guardando…' : 'Agregar cliente'}</button>
        </>
      )}
    >
      <DialogoSeccion>
        <p className="nota-obligatorio">Los campos con <span className="obligatorio">*</span> son obligatorios.</p>
        <label>
          <span className="etiqueta-campo">Nombre<span className="obligatorio" aria-hidden="true">*</span></span>
          <input required autoFocus maxLength={150} autoComplete="off" {...campo('nombre')} />
          {error('nombre')}
        </label>
        <label>
          <span className="etiqueta-campo">Documento (opcional)</span>
          <input maxLength={30} autoComplete="off" {...campo('documento')} />
          {error('documento')}
        </label>
        <label>
          <span className="etiqueta-campo">Teléfono (opcional)</span>
          <input maxLength={30} inputMode="tel" autoComplete="off" {...campo('telefono')} />
          {error('telefono')}
        </label>
        <label>
          <span className="etiqueta-campo">Plazo en días</span>
          <input type="number" min={0} max={365} {...campo('plazo_dias')} aria-describedby={errores.plazo_dias ? 'cliente-plazo_dias-error' : 'cliente-plazo-ayuda'} />
          {error('plazo_dias') || <small id="cliente-plazo-ayuda" className="ayuda">De 0 a 365. Si lo deja vacío, el sistema pone el plazo por defecto.</small>}
        </label>
        {general && <AvisoPagina tono="error">{general}</AvisoPagina>}
      </DialogoSeccion>
    </Dialogo>
  )
}
