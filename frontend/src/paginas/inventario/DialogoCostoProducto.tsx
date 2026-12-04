import { useQuery } from '@tanstack/react-query'
import { api, mensajeError } from '../../api/cliente'
import type { CompraCosto, DetalleCosto } from '../../api/costoDetalle'
import Dialogo, { DialogoSeccion } from '../../componentes/Dialogo'
import BotonCancelar from '../../componentes/BotonCancelar'
import { formatoNumero } from '../../componentes/numeros'
import { formatearFecha } from '../../utilidades/fechas'

const dinero = (v: string) => `$ ${formatoNumero(v)}`
const documento = (c: CompraCosto) => `${c.tipo === 'factura' ? 'Factura' : 'Remisión'} ${c.numero_documento}`

function Compra({ titulo, c }: { titulo: string; c: CompraCosto }) {
  return (
    <section aria-label={titulo}>
      <h3>{titulo}</h3>
      <dl className="costos-detalle">
        <div><dt>Costo neto (sin IVA)</dt><dd>{dinero(c.valor)}</dd></div>
        <div><dt>Proveedor</dt><dd>{c.proveedor}</dd></div>
        <div><dt>Fecha</dt><dd>{formatearFecha(c.fecha)}</dd></div>
        <div><dt>Documento</dt><dd>{documento(c)}</dd></div>
        {Number(c.descuento_porcentaje) > 0 && (
          <div><dt>Descuento aplicado</dt><dd>{Number(c.descuento_porcentaje).toLocaleString('es-CO', { maximumFractionDigits: 2 })} %</dd></div>
        )}
      </dl>
    </section>
  )
}

/**
 * S-120 (amplía S-118): detalle de costo de una referencia en SOLO LECTURA, para el mostrador. Último costo
 * neto sin IVA con su proveedor, fecha y documento (texto, sin enlaces), el anterior y la variación.
 */
export default function DialogoCostoProducto({ referenciaId, codigo, onCerrar }: { referenciaId: number; codigo: string; onCerrar: () => void }) {
  const { data, isError, error } = useQuery({
    queryKey: ['costo-detalle', referenciaId],
    queryFn: async () => (await api.get<DetalleCosto>(`/referencias/${referenciaId}/costo`)).data,
  })
  const v = data?.variacion
  const sube = v ? Number(v.valor) > 0 : false
  const baja = v ? Number(v.valor) < 0 : false

  return (
    <Dialogo titulo={`Costo de ${codigo}`} onCerrar={onCerrar} pie={<BotonCancelar>Cerrar</BotonCancelar>}>
      <DialogoSeccion>
        {isError && <div className="aviso error" role="alert">{mensajeError(error)}</div>}
        {!data && !isError && <p className="cargando">Cargando…</p>}
        {data && !data.ultimo && <p className="vacio">Sin compras confirmadas.</p>}
        {data?.ultimo && <Compra titulo="Último costo" c={data.ultimo} />}
        {data?.ultimo && !data.anterior && <p className="ayuda">Sin costo anterior</p>}
        {data?.anterior && <Compra titulo="Costo anterior" c={data.anterior} />}
        {v && (
          <p className="costos-variacion" aria-label="Variación">
            Variación: <strong>{sube ? '▲ ' : baja ? '▼ ' : ''}{dinero(v.valor.replace('-', ''))}{v.porcentaje !== null && ` (${sube ? '+' : ''}${Number(v.porcentaje).toLocaleString('es-CO', { maximumFractionDigits: 1 })} %)`}</strong>
            <span className="solo-lector">{sube ? ', sube' : baja ? ', baja' : ', sin cambio'}</span>
          </p>
        )}
        <p className="ayuda">Costos netos sin IVA, solo para consulta.</p>
      </DialogoSeccion>
    </Dialogo>
  )
}
