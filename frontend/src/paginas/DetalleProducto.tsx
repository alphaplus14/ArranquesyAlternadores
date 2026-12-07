import { useQuery } from '@tanstack/react-query'
import { useCallback } from 'react'
import { api } from '../api/cliente'
import { NOMBRE_CALIDAD, type Calidad, type Opcion, type Referencia, type UltimoCosto } from '../api/tipos'
import ChipCalidad from '../componentes/ChipCalidad'
import Dialogo, { DialogoSeccion } from '../componentes/Dialogo'
import ErrorCarga from '../componentes/ErrorCarga'
import { formatoNumero } from '../componentes/numeros'

/** RF-02 / S-118: respuesta de GET /codigos-universales/{id} (con el costo de cada referencia si se pide y hay permiso). */
interface UniversalDetalle {
  id: number
  codigo: string
  descripcion: string | null
  stock_minimo: number | null
  categoria: Opcion | null
  existencia_total: number
  referencias: Array<{
    id: number
    codigo_referencia: string
    descripcion: string | null
    proveedor: Opcion
    calidad: Calidad | null
    existencia: number
    ultimo_costo?: UltimoCosto | null
  }>
}

/** Qué se abre: una referencia o un código universal (una fila de Bajo mínimo puede ser de cualquiera de los dos). */
export interface ProductoAbierto { tipo: 'referencia' | 'universal'; id: number }

const pesos = (valor: string | number) => `$ ${formatoNumero(valor)}`

function Dato({ etiqueta, children }: { etiqueta: string; children: React.ReactNode }) {
  return (
    <div className="detalle-dato">
      <dt>{etiqueta}</dt>
      <dd>{children}</dd>
    </div>
  )
}

/** El costo solo llega si el backend lo permite (S-71: admin, logística y mostrador); sin la clave no se muestra. */
function Costo({ costo }: { costo: UltimoCosto | null | undefined }) {
  if (costo === undefined) return null
  return costo ? <>{pesos(costo.valor)}</> : <span className="costos-sin-dato" title="Sin compras confirmadas">Sin compras confirmadas</span>
}

function MinimoTexto({ minimo, origen, universal }: { minimo: number | null | undefined; origen?: string | null; universal: boolean }) {
  if (minimo === undefined) return <>—</>
  if (minimo === null) return <>General{universal ? ' (del universal)' : ''}</>
  if (minimo === 0) return <>No se maneja</>
  return <>{minimo.toLocaleString('es-CO')}{origen ? <small className="origen-minimo"> {origen === 'general' ? 'general' : 'propio'}</small> : null}</>
}

/**
 * S-118 / RF-02 / RF-08 / RF-22: detalle de solo lectura de un producto, abierto desde una fila de Agotados y
 * mínimos. Se pide al abrir (no viaja con la lista) y trae el costo solo si el backend lo permite (S-71). Si la
 * referencia es de un código universal muestra el desglose por referencia con su existencia (regla 2).
 */
export default function DetalleProducto({ producto, onCerrar }: { producto: ProductoAbierto; onCerrar: () => void }) {
  const esReferencia = producto.tipo === 'referencia'
  // RF-02: al aparecer la fila de la referencia que abrió el modal, queda a la vista dentro del scroll de la tabla.
  const verFila = useCallback((fila: HTMLTableRowElement | null) => { fila?.scrollIntoView?.({ block: 'nearest' }) }, [])

  const ref = useQuery({
    queryKey: ['detalle-producto', 'referencia', producto.id],
    enabled: esReferencia,
    queryFn: async () => (await api.get<Referencia>(`/referencias/${producto.id}`, { params: { con_costo: 1 } })).data,
  })
  const universalId = esReferencia ? (ref.data?.codigo_universal_id ?? null) : producto.id
  const uni = useQuery({
    queryKey: ['detalle-producto', 'universal', universalId],
    enabled: universalId !== null,
    queryFn: async () => (await api.get<UniversalDetalle>(`/codigos-universales/${universalId}`, { params: { con_costo: 1 } })).data,
  })

  const r = ref.data
  const u = uni.data
  const cargando = esReferencia ? ref.isPending : uni.isPending
  const fallo = esReferencia ? ref.isError : uni.isError
  const reintentar = () => { void (esReferencia ? ref.refetch() : uni.refetch()) }

  const titulo = esReferencia ? (r?.codigo_referencia ?? 'Producto') : (u?.codigo ?? 'Código universal')
  const descripcion = esReferencia ? r?.descripcion : u?.descripcion

  return (
    <Dialogo titulo={titulo} descripcion={descripcion ?? undefined} onCerrar={onCerrar} variante="ficha" clase="detalle-producto-modal" confirmarSalida={false}
      pie={<button type="button" className="secundario" onClick={onCerrar}>Cerrar</button>}>
      <DialogoSeccion>
        {cargando && <p className="ayuda" role="status">Cargando el producto…</p>}
        {fallo && <ErrorCarga onReintentar={reintentar} />}

        {esReferencia && r && (
          <dl className="detalle-producto">
            <Dato etiqueta="Proveedor">{r.proveedor?.nombre ?? '—'}</Dato>
            <Dato etiqueta="Categoría">{r.categoria?.nombre ?? '—'}</Dato>
            <Dato etiqueta="Calidad">{r.calidad ? <ChipCalidad calidad={r.calidad} /> : '—'}</Dato>
            <Dato etiqueta="Existencia">{r.existencia}</Dato>
            <Dato etiqueta="Stock mínimo">
              <MinimoTexto
                minimo={r.minimo_efectivo ?? (r.codigo_universal_id ? u?.stock_minimo : r.stock_minimo)}
                origen={r.minimo_origen}
                universal={r.codigo_universal_id !== null}
              />
            </Dato>
            <Dato etiqueta="Precio de venta (IVA incluido)">{pesos(r.precio_venta)}</Dato>
            {r.ultimo_costo !== undefined && <Dato etiqueta="Costo (último de compra, sin IVA)"><Costo costo={r.ultimo_costo} /></Dato>}
          </dl>
        )}

        {!esReferencia && u && (
          <dl className="detalle-producto">
            <Dato etiqueta="Categoría">{u.categoria?.nombre ?? '—'}</Dato>
            <Dato etiqueta="Existencia (suma de sus referencias)">{u.existencia_total}</Dato>
            <Dato etiqueta="Stock mínimo"><MinimoTexto minimo={u.stock_minimo} universal={false} /></Dato>
          </dl>
        )}

        {u && u.referencias.length > 0 && (
          <div className="detalle-desglose">
            <h3>Desglose por referencia</h3>
            <div role="region" aria-label="Referencias del producto (desplazable)" tabIndex={0} className="tabla-desplazable">
              <table className="tabla-apilable">
                <caption className="solo-lector">Referencias del código universal {u.codigo}</caption>
                <thead>
                  <tr>
                    <th>Código</th><th>Proveedor</th><th className="col-calidad">Calidad</th><th className="col-numero col-existencia">Existencia</th>
                    {u.referencias.some((x) => x.ultimo_costo !== undefined) && <th className="col-numero col-costo">Costo</th>}
                  </tr>
                </thead>
                <tbody>
                  {u.referencias.map((x) => (
                    <tr key={x.id} ref={esReferencia && x.id === producto.id ? verFila : undefined} className={esReferencia && x.id === producto.id ? 'resaltada' : undefined} aria-current={esReferencia && x.id === producto.id ? 'true' : undefined}>
                      <td data-etiqueta="Código" className="col-codigo"><strong className="nombre-fila">{x.codigo_referencia}</strong></td>
                      <td data-etiqueta="Proveedor" className="col-proveedor" title={x.proveedor.nombre}>{x.proveedor.nombre}</td>
                      <td data-etiqueta="Calidad" className="col-calidad">
                        {x.calidad === 'generico' ? <span className="calidad-tenue">{NOMBRE_CALIDAD.generico}</span> : <ChipCalidad calidad={x.calidad} />}
                      </td>
                      <td data-etiqueta="Existencia" className={x.existencia === 0 ? 'col-numero col-existencia agotado' : 'col-numero col-existencia'}>{x.existencia}</td>
                      {x.ultimo_costo !== undefined && <td data-etiqueta="Costo" className="col-numero col-costo"><Costo costo={x.ultimo_costo} /></td>}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </DialogoSeccion>
    </Dialogo>
  )
}
