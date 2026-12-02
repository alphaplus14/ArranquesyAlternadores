import BotonFila from '../../../componentes/BotonFila'
import { memo, useRef, useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { api, mensajeError } from '../../../api/cliente'
import { type Venta as TVenta, type VentaItem } from '../../../api/tipos'
import ChipCalidad from '../../../componentes/ChipCalidad'
import { formatearHora } from '../../../utilidades/fechas'
import { formatoNumero, leerNumero } from '../../../componentes/numeros'
import CampoMoneda from '../../../componentes/CampoMoneda' // S-67
import { errorPrecio } from './precio'
import type { ReversoPendiente } from './tipos'

/**
 * S-40: una fila de la tabla. Memoizada: con 200 ítems, escanear o quitar solo vuelve a pintar las
 * filas que cambian (los callbacks que recibe son estables).
 */
export default memo(function FilaItem({ item: i, ventaId, abierta, editable, editando, onEditar, onTerminar, onGuardado, onReverso }: {
  item: VentaItem
  ventaId: number
  abierta: boolean
  editable: boolean
  editando: boolean
  onEditar: (id: number) => void
  onTerminar: (id: number) => void
  onGuardado: (nueva: TVenta, item: VentaItem, precio: number) => void
  onReverso: (item: VentaItem, tipo: ReversoPendiente['tipo']) => void
}) {
  return (
    <tr className={i.reverso_id ? 'reversado' : ''}>
      <td data-etiqueta="Código">
        <span className="mono codigo-unidad">{i.unidad.codigo_barras}</span>
        {i.origen_codigo === 'referencia' && <> <span className="chip por-referencia" title="Se vendió con el código del proveedor; el sistema eligió esta unidad">por referencia</span></>}
      </td>
      <td data-etiqueta="Referencia">
        <span className="celda-referencia-venta">
          <span><strong>{i.unidad.referencia?.codigo_referencia}</strong> <small>{i.unidad.referencia?.descripcion}</small></span>
          <small className="fila-detalle-venta">
            {i.unidad.referencia?.proveedor?.nombre} <ChipCalidad calidad={i.unidad.referencia?.calidad} />
            {' · '}<span className={`chip ${i.metodo_captura}`}>{i.metodo_captura}</span>
            {' · '}{i.usuario.name} · {formatearHora(i.created_at)}
          </small>
        </span>
      </td>
      <td data-etiqueta="Precio" className="col-numero">
        {editable && editando ? (
          <CeldaPrecio
            ventaId={ventaId}
            item={i}
            onGuardado={(nueva, precio) => onGuardado(nueva, i, precio)}
            onTerminar={() => onTerminar(i.id)}
          />
        ) : editable ? (
          <button type="button" className="enlace" title="Cambiar el precio de este ítem" onClick={() => onEditar(i.id)}>
            {i.precio_unitario === null ? '—' : formatoNumero(i.precio_unitario)}
          </button>
        ) : (
          i.precio_unitario === null ? '—' : formatoNumero(i.precio_unitario)
        )}
        {i.iva_porcentaje !== null && <> <small>{Number(i.iva_porcentaje) === 0 ? 'sin IVA' : `IVA ${Number(i.iva_porcentaje)} %`}</small></>}
      </td>
      <td className="celda-accion">
        {i.reverso_id ? <em>reversado</em> : (
          <BotonFila
            variante={abierta ? 'quitar' : 'anular'}
            compacto
            etiqueta={abierta ? 'Quitar' : 'Devolver'}
            descripcion={`${abierta ? 'Quitar' : 'Devolver'} · ${i.unidad.referencia?.codigo_referencia ?? 'ítem'}`}
            onClick={() => onReverso(i, abierta ? 'anulacion' : 'devolucion')}
          />
        )}
      </td>
    </tr>
  )
})

/**
 * RF-14 / S-18: precio libre de un ítem en una venta a crédito abierta, mayor que 0 y sin piso.
 * Enter o salir del campo guarda; Escape cancela. El backend audita cada cambio.
 * El lector no escucha este campo: useScanner solo está en el input del escáner.
 */
function CeldaPrecio({ ventaId, item, onGuardado, onTerminar }: {
  ventaId: number
  item: VentaItem
  onGuardado: (venta: TVenta, precio: number) => void
  onTerminar: () => void
}) {
  const [texto, setTexto] = useState(item.precio_unitario === null ? '' : formatoNumero(item.precio_unitario))
  const campoRef = useRef<HTMLInputElement>(null)
  // Evita guardar dos veces (Enter y luego el blur al desmontarse) o guardar tras cancelar.
  const listo = useRef(false)
  const error = errorPrecio(texto)

  const guardar = useMutation({
    mutationFn: async (precio: number) =>
      (await api.patch<TVenta>(`/ventas/${ventaId}/items/${item.id}`, { precio_unitario: precio })).data,
    onSuccess: (nueva, precio) => onGuardado(nueva, precio),
    onError: () => { listo.current = false; campoRef.current?.focus() },
  })

  const cancelar = () => { listo.current = true; onTerminar() }

  const confirmar = (alSalir: boolean) => {
    if (listo.current || guardar.isPending) return
    const precio = leerNumero(texto)
    if (error || precio === null) {
      // Al salir con un valor inválido se descarta; con Enter se queda para corregirlo.
      if (alSalir) cancelar()
      return
    }
    if (item.precio_unitario !== null && precio === Number(item.precio_unitario)) {
      cancelar()
      return
    }
    listo.current = true
    guardar.mutate(precio)
  }

  return (
    <div className="precio-editable">
      <CampoMoneda
        ref={campoRef}
        autoFocus
        aria-label={`Precio de ${item.unidad.codigo_barras}`}
        aria-invalid={error !== null}
        aria-describedby={`precio-${item.id}-ayuda`}
        value={texto}
        disabled={guardar.isPending}
        onFocus={(e) => e.target.select()}
        onChange={(e) => { setTexto(e.target.value); guardar.reset() }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') { e.preventDefault(); confirmar(false) }
          if (e.key === 'Escape') { e.preventDefault(); cancelar() }
        }}
        onBlur={() => confirmar(true)}
      />
      <small id={`precio-${item.id}-ayuda`} className={error || guardar.isError ? 'ayuda error' : 'ayuda'}>
        {guardar.isError ? mensajeError(guardar.error) : error ?? 'Con IVA incluido · Enter guarda · Esc cancela'}
      </small>
    </div>
  )
}
