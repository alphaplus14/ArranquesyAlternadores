import { useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { api, mensajeError } from '../../../api/cliente'
import { type Venta as TVenta } from '../../../api/tipos'
import { useAviso } from '../../../componentes/Avisos'
import Dialogo, { DialogoSeccion } from '../../../componentes/Dialogo'
import BotonCancelar from '../../../componentes/BotonCancelar'
import { useCuadrePorRegistro } from '../../../hooks/useCatalogos'
import type { ReversoPendiente } from './tipos'

/** RF-07: el motivo es obligatorio. */
export function DialogoReverso({ ventaId, contadoCerrada = false, pendiente, onListo, onCerrar }: {
  ventaId: number
  /** Venta de contado ya cerrada: con el cuadre por registro, devolver no mueve la caja (S-157). */
  contadoCerrada?: boolean
  pendiente: ReversoPendiente
  onListo: (v: TVenta) => void
  onCerrar: () => void
}) {
  const avisos = useAviso()
  const cuadre = useCuadrePorRegistro()
  const avisoCaja = contadoCerrada && cuadre.data?.activo_hoy === true
  const [motivo, setMotivo] = useState('')
  const reversar = useMutation({
    mutationFn: async () =>
      (await api.post<TVenta>(`/ventas/${ventaId}/reversos`, {
        tipo: pendiente.tipo,
        motivo,
        venta_item_id: pendiente.item?.id ?? null,
      })).data,
    onSuccess: onListo,
    onError: (e) => avisos.mostrar('error', mensajeError(e)),
  })

  const titulo = pendiente.item
    ? `${pendiente.tipo === 'anulacion' ? 'Quitar' : 'Devolver'} ${pendiente.item.unidad.codigo_barras}`
    : 'Anular la venta completa'

  return (
    <Dialogo
      titulo={titulo}
      descripcion="La venta no se borra: queda un reverso con su usuario, fecha y motivo."
      onCerrar={onCerrar}
      pendiente={reversar.isPending}
      onEnviar={() => reversar.mutate()}
      pie={(
        <>
          <BotonCancelar />
          <button type="submit" className="peligro" disabled={motivo.trim().length < 3 || reversar.isPending}>Confirmar reverso</button>
        </>
      )}
    >
      <DialogoSeccion>
        {avisoCaja && (
          <p className="aviso atencion" data-testid="aviso-devolucion-caja">
            Esta devolución <strong>no mueve la caja</strong>. Si le devolvió dinero al cliente, regístrelo en la Caja como egreso en efectivo con la categoría «Devolución a cliente».
          </p>
        )}
        <label>Motivo (obligatorio)
          <textarea autoFocus required minLength={3} value={motivo} onChange={(e) => setMotivo(e.target.value)} />
        </label>
      </DialogoSeccion>
    </Dialogo>
  )
}
