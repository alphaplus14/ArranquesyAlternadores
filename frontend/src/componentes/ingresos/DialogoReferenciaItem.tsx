import { useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '../../api/cliente'
import type { Referencia, UltimoCosto } from '../../api/tipos'
import { useAuth } from '../../auth/AuthProvider'
import { useMovimientosInventario } from '../../hooks/useMovimientosInventario'
import { FormularioReferencia } from '../../paginas/inventario/FormularioReferencia'
import { formularioDe } from '../../paginas/inventario/formulario'
import { RUTA_AJUSTES } from '../../rutas'
import { formatearFechaHora } from '../../utilidades/fechas'
import { NOMBRE_TIPO } from '../../utilidades/movimientosInventario'
import ChipCalidad from '../ChipCalidad'
import Dialogo, { DialogoSeccion } from '../Dialogo'
import ErrorCarga from '../ErrorCarga'
import Icono from '../Icono'
import { formatoNumero } from '../numeros'
import '../../paginas/detalleProducto.css'
import '../../paginas/logistica/movimientos.css'

const pesos = (valor: string | number) => `$ ${formatoNumero(valor)}`

function Dato({ etiqueta, children }: { etiqueta: string; children: ReactNode }) {
  return (
    <div className="detalle-dato">
      <dt>{etiqueta}</dt>
      <dd>{children}</dd>
    </div>
  )
}

function Costo({ costo }: { costo: UltimoCosto | null | undefined }) {
  if (costo === undefined) return <>—</>
  return costo ? <>{pesos(costo.valor)}</> : <span className="costos-sin-dato" title="Sin compras confirmadas">Sin compras confirmadas</span>
}

/**
 * RF-09 / RF-28 / RF-02: ventana pequeña de una referencia, abierta al pulsar la referencia de una fila de ítems del
 * borrador, de la corrección o del documento confirmado. Solo lectura: datos básicos, los últimos 10 movimientos
 * (logística y admin, como el resto de Movimientos), «Ver todos los movimientos» y, con permiso, «Editar producto», que
 * abre el MISMO formulario de Inventario encima (el borrador y lo escrito en la tabla no se tocan). Al guardar avisa
 * con `onActualizada` para que la tabla actualice solo los datos de esa referencia.
 */
export default function DialogoReferenciaItem({ referenciaId, onCerrar, onActualizada }: {
  referenciaId: number
  onCerrar: () => void
  onActualizada?: (referencia: Referencia) => void
}) {
  const { tieneRol } = useAuth()
  const qc = useQueryClient()
  // Editar una referencia y ver los movimientos por producto son de logística y del administrador (S-26, S-87).
  const puedeEditar = tieneRol('logistica')
  const [editando, setEditando] = useState(false)

  const ref = useQuery({
    queryKey: ['referencia-ingreso', referenciaId],
    queryFn: async () => (await api.get<Referencia>(`/referencias/${referenciaId}`, { params: { con_costo: 1 } })).data,
  })
  const movimientos = useMovimientosInventario({ referencia_id: String(referenciaId) }, 1, 10, puedeEditar)
  const r = ref.data
  const filas = movimientos.data?.data ?? []
  const totalMov = movimientos.data?.meta?.total ?? movimientos.data?.total ?? filas.length

  const verTodos = r
    ? `${RUTA_AJUSTES}?${new URLSearchParams({ p: 'producto', desde: '', hasta: '', referencia: String(r.id), producto: r.codigo_referencia })}`
    : null

  return (
    <>
      <Dialogo
        titulo={r?.codigo_referencia ?? 'Referencia'}
        descripcion={r?.descripcion}
        variante="historial"
        confirmarSalida={false}
        onCerrar={onCerrar}
        pie={(
          <>
            {puedeEditar && verTodos && (
              <Link className="boton secundario boton-44 pie-izquierda boton-con-icono" to={verTodos}>
                <Icono nombre="historial" />
                <span>Ver todos los movimientos</span>
              </Link>
            )}
            <button type="button" className="secundario boton-44" onClick={onCerrar}>Cerrar</button>
            {puedeEditar && <button type="button" className="primario boton-44" disabled={!r} onClick={() => setEditando(true)}>Editar producto</button>}
          </>
        )}
      >
        <div className="cuerpo-producto">
        <DialogoSeccion titulo="Datos">
          {ref.isPending && <p className="ayuda" role="status">Cargando la referencia…</p>}
          {ref.isError && <ErrorCarga onReintentar={() => { void ref.refetch() }} />}
          {r && (
            <dl className="detalle-producto">
              <Dato etiqueta="Proveedor">{r.proveedor?.nombre ?? '—'}</Dato>
              <Dato etiqueta="Categoría">{r.categoria?.nombre ?? '—'}</Dato>
              <Dato etiqueta="Calidad">{r.calidad ? <ChipCalidad calidad={r.calidad} /> : '—'}</Dato>
              <Dato etiqueta="Precio de venta (IVA incluido)">{pesos(r.precio_venta)}</Dato>
              <Dato etiqueta="Existencia">{r.existencia}</Dato>
              <Dato etiqueta="Último costo (sin IVA)"><Costo costo={r.ultimo_costo} /></Dato>
            </dl>
          )}
        </DialogoSeccion>

        {puedeEditar && (
          <DialogoSeccion titulo={totalMov > filas.length ? `Últimos movimientos · mostrando ${filas.length} de ${totalMov}` : 'Últimos movimientos'}>
            {movimientos.isPending && <p className="ayuda" role="status">Cargando los movimientos…</p>}
            {movimientos.isError && <ErrorCarga onReintentar={() => { void movimientos.refetch() }} />}
            {movimientos.data && filas.length === 0 && <p className="ayuda">Esta referencia todavía no tiene movimientos.</p>}
            {filas.length > 0 && (
              <div role="region" aria-label="Últimos movimientos" tabIndex={0} className="tabla-desplazable tabla-movimientos-scroll">
                <table className="tabla-movimientos-referencia">
                  <caption className="solo-lector">Últimos {filas.length} movimientos de {r?.codigo_referencia}</caption>
                  <thead><tr><th>Fecha</th><th>Tipo</th><th className="col-numero">Cant.</th><th>Origen</th><th>Usuario</th></tr></thead>
                  <tbody>
                    {filas.map((m) => (
                      <tr key={m.id}>
                        <td>{formatearFechaHora(m.created_at)}</td>
                        <td><span className={`chip mov-${m.tipo}`}>{NOMBRE_TIPO[m.tipo] ?? m.tipo}</span></td>
                        <td className="col-numero" title="Cada movimiento es una unidad">1</td>
                        <td>{m.origen?.etiqueta ?? '—'}</td>
                        <td>{m.usuario?.name ?? '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </DialogoSeccion>
        )}
        </div>
      </Dialogo>

      {editando && r && (
        <FormularioReferencia
          id={r.id}
          inicial={formularioDe(r)}
          onListo={(guardada) => {
            setEditando(false)
            void qc.invalidateQueries({ queryKey: ['referencia-ingreso', referenciaId] })
            void qc.invalidateQueries({ queryKey: ['inventario'] })
            if (guardada) onActualizada?.(guardada)
            else void ref.refetch().then((x) => { if (x.data) onActualizada?.(x.data) })
          }}
          onCerrar={() => setEditando(false)}
        />
      )}
    </>
  )
}
