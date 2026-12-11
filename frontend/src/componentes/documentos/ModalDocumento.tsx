import { useQuery } from '@tanstack/react-query'
import { api, mensajeError } from '../../api/cliente'
import type { ClaseDocumento, DocumentoConsulta } from '../../api/tipos'
import BotonCancelar from '../BotonCancelar'
import Dialogo, { DialogoSeccion } from '../Dialogo'
import InsigniaEstado from '../InsigniaEstado'
import { fechaCorta } from '../fechas'
import { pesos } from '../numeros'
import './documento.css'

const TIPO = { factura: 'Factura', remision: 'Remisión' } as const
const FORMA = { credito: 'Crédito', contado: 'Contado' } as const
const ESTADO = { vigente: 'Vigente', vencida: 'Vencida', pagada: 'Pagada', anulada: 'Anulada', cubierta: 'Cubierta' } as const

function Estado({ estado }: { estado: DocumentoConsulta['estado'] }) {
  if (estado === 'anulada') return <span className="chip anulado">{ESTADO.anulada}</span>
  return <InsigniaEstado variante={estado === 'vencida' ? 'vencida' : estado === 'pagada' ? 'al-dia' : 'lejana'}>{ESTADO[estado]}</InsigniaEstado>
}

/**
 * S-124: venta a crédito o compra en solo consulta, sobre la pantalla en la que se está. No tiene ninguna acción que
 * cambie datos; todo (estado, pendiente, qué ítems ve cada rol) lo decide el servidor.
 */
export default function ModalDocumento({ clase, id, onCerrar }: { clase: ClaseDocumento; id: number; onCerrar: () => void }) {
  const esVenta = clase === 'venta'
  const { data: d, isError, error } = useQuery({
    queryKey: ['documento', clase, id],
    queryFn: async () => (await api.get<DocumentoConsulta>(`/documentos/${esVenta ? 'ventas' : 'ingresos'}/${id}`)).data,
  })
  const nombre = `${esVenta ? 'Venta' : 'Compra'} #${id}`

  return (
    <Dialogo
      titulo={d ? `${nombre} · ${d.numero ?? 'Sin número'}` : nombre}
      descripcion={d ? `${ESTADO[d.estado]} · ${FORMA[d.forma_pago]}${d.fecha ? ` · ${fechaCorta(d.fecha)}` : ''}` : undefined}
      onCerrar={onCerrar}
      confirmarSalida={false}
      clase="documento-modal"
      pie={<BotonCancelar autoFocus>Cerrar</BotonCancelar>}
    >
      {!d ? (
        <DialogoSeccion>{isError ? <p className="aviso error">{mensajeError(error)}</p> : <p className="vacio">Cargando…</p>}</DialogoSeccion>
      ) : (
        <>
          <DialogoSeccion>
            <dl className="documento-datos">
              <div className="documento-ancho"><dt>{esVenta ? 'Cliente' : 'Proveedor'}</dt><dd>{d.titular.nombre}{d.titular.documento && <small> · {esVenta ? 'Doc.' : 'NIT'} {d.titular.documento}</small>}</dd></div>
              <div><dt>Tipo</dt><dd>{d.tipo ? TIPO[d.tipo] : 'Venta'}</dd></div>
              <div><dt>Número</dt><dd>{d.numero ?? <span className="documento-atenuado">Sin número</span>}</dd></div>
              {!esVenta && <div><dt>Fecha</dt><dd>{d.fecha ? fechaCorta(d.fecha) : '—'}</dd></div>}
              {!esVenta && <div><dt>Forma de pago</dt><dd>{FORMA[d.forma_pago]}</dd></div>}
              <div><dt>Vencimiento</dt><dd className={d.estado === 'vencida' ? 'documento-vencido' : undefined}>{d.vence_el ? fechaCorta(d.vence_el) : '—'}</dd></div>
              <div><dt>Usuario</dt><dd>{d.usuario ?? '—'}</dd></div>
              <div>
                <dt>Estado</dt>
                <dd className="documento-insignias">
                  <Estado estado={d.estado} />
                  {d.saldo_inicial && <InsigniaEstado variante="lejana">Saldo inicial</InsigniaEstado>}
                  {d.corregida && <span className="chip corregida">Corregida</span>}
                </dd>
              </div>
            </dl>
            {d.cubierta_por && <p className="ayuda">Remisión cubierta por la factura {d.cubierta_por}: la deuda está en la factura.</p>}
          </DialogoSeccion>
          <DialogoSeccion>
            <dl className="documento-cifras">
              <div><dt>Valor total (IVA incluido)</dt><dd>{d.total === null ? '—' : pesos(d.total)}</dd></div>
              {!esVenta && <div><dt>Pagado</dt><dd>{d.pagado === null ? '—' : pesos(d.pagado)}</dd></div>}
              <div className="documento-pendiente"><dt>Pendiente</dt><dd>{pesos(d.pendiente)}</dd></div>
            </dl>
          </DialogoSeccion>
          {d.items && (
            <DialogoSeccion titulo="Ítems">
              <table className="documento-items">
                <thead><tr><th>Referencia</th><th className="cifra">Cantidad</th><th className="cifra">{esVenta ? 'Precio' : 'Costo'}</th></tr></thead>
                <tbody>
                  {d.items.map((i, n) => (
                    <tr key={`${i.codigo}-${n}`}>
                      <td><strong>{i.codigo}</strong><small>{i.descripcion}</small></td>
                      <td className="cifra">{i.cantidad}</td>
                      <td className="cifra">{i.precio === null ? '—' : pesos(i.precio)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </DialogoSeccion>
          )}
        </>
      )}
    </Dialogo>
  )
}
