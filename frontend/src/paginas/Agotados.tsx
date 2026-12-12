import { useState } from 'react'
import { api } from '../api/cliente'
import { NOMBRE_CALIDAD, type FilaBajoMinimo, type Pagina, type Referencia } from '../api/tipos'
import { useCategorias, useProveedores } from '../hooks/useCatalogos'
import { useListaPaginada } from '../hooks/useListaPaginada'
import { usePaginaUrl } from '../hooks/usePaginaUrl'
import { useFiltrosUrl } from '../hooks/useFiltrosUrl'
import { TituloOculto } from '../componentes/TituloOculto'
import Paginacion from '../componentes/Paginacion'
import SelectorProveedor from '../componentes/SelectorProveedor'
import ChipCalidad from '../componentes/ChipCalidad'
import InsigniaEstado from '../componentes/InsigniaEstado'
import ErrorCarga from '../componentes/ErrorCarga'
import { Alerta } from '../componentes/CentroAlertas'
import ControlSegmentado from '../componentes/ControlSegmentado'
import DetalleProducto, { type ProductoAbierto } from './DetalleProducto'
import './detalleProducto.css'
import BarraFiltros, { Buscador, CampoFiltro, VacioFiltros } from '../componentes/BarraFiltros'

type Vista = 'agotados' | 'bajo-minimo'

const VISTAS: { valor: Vista; texto: string }[] = [
  { valor: 'agotados', texto: 'Agotados' },
  { valor: 'bajo-minimo', texto: 'Bajo mínimo' },
]

/** Solo para mostrar: la categoría con mayúscula inicial (el dato guardado no cambia). */
const conMayuscula = (texto: string) => texto.charAt(0).toLocaleUpperCase('es-CO') + texto.slice(1)

/** La calidad que distingue es «Fino» (insignia); «Genérico» va en texto tenue y sin calidad no se muestra nada. */
function Calidad({ calidad }: { calidad: Referencia['calidad'] }) {
  if (!calidad) return null
  return calidad === 'fino' ? <ChipCalidad calidad={calidad} /> : <span className="calidad-tenue">{NOMBRE_CALIDAD[calidad]}</span>
}

/** RF-08: las filas ya vienen ordenadas por proveedor; solo se juntan las consecutivas (no se reordena nada). */
function porProveedor(filas: Referencia[]) {
  const grupos: { id: number; nombre: string; filas: Referencia[] }[] = []
  for (const r of filas) {
    const id = r.proveedor?.id ?? 0
    const ultimo = grupos[grupos.length - 1]
    if (ultimo && ultimo.id === id) ultimo.filas.push(r)
    else grupos.push({ id, nombre: r.proveedor?.nombre ?? 'Sin proveedor', filas: [r] })
  }
  return grupos
}

/** S-47: la agotada cuyo universal tiene existencia en otras referencias se marca (no se oculta). */
function AvisoUniversal({ referencia: r }: { referencia: Referencia }) {
  if (!r.codigo_universal || (r.universal_existencia ?? 0) <= 0) return null
  const completo = `Universal ${r.codigo_universal.codigo}: ${r.universal_existencia} en otras referencias`
  return (
    <InsigniaEstado variante="por-vencer" icono="info" titulo={completo}>
      <span aria-hidden="true">{r.universal_existencia} en otras refs.</span>
      <span className="solo-lector">{completo}</span>
    </InsigniaEstado>
  )
}

/**
 * RF-08 / S-47: referencias activas con existencia 0, de todos los proveedores por defecto (proveedor,
 * categoría y producto acotan); una agotada cuyo universal tiene existencia en otras referencias se
 * marca (regla 2). RF-22: productos con existencia igual o menor a su stock mínimo (universales por la
 * suma de sus referencias). Solo en pantalla. Una sola lista con un solo scroll, el de la tabla (S-91).
 */
export default function Agotados() {
  // Filtros en la URL (se conservan al volver). `vista` solo aparece cuando no es la de agotados.
  const { filtros: f, fijar } = useFiltrosUrl({ vista: 'agotados', proveedor: '', categoria: '', q: '' })
  // S-28: la pantalla es de logística y admin (ruta protegida); los dos informes para ambos.
  const vista: Vista = f.vista === 'bajo-minimo' ? 'bajo-minimo' : 'agotados'
  const proveedorId = f.proveedor
  const categoriaId = f.categoria
  const q = f.q
  // El servidor pide al menos 2 caracteres para buscar un producto (422 con 1).
  const termino = q.trim().length >= 2 ? q.trim() : ''
  const [abierto, setAbierto] = useState<ProductoAbierto | null>(null)
  const proveedores = useProveedores()
  const categorias = useCategorias()
  const hayFiltros = Boolean(proveedorId || categoriaId || termino)
  const activos = [proveedorId, categoriaId, termino].filter(Boolean).length // q con 1 carácter no se envía: no cuenta
  const limpiar = () => fijar({ proveedor: '', categoria: '', q: '' })

  const params = { proveedor_id: proveedorId || undefined, categoria_id: categoriaId || undefined, q: termino || undefined }

  const paginaUrl = usePaginaUrl()
  const agotados = useListaPaginada<Referencia>({
    clave: ['agotados', proveedorId, categoriaId, termino],
    filtros: [proveedorId, categoriaId, termino],
    enabled: vista === 'agotados',
    paginaUrl, // S-124
    porPagina: { defecto: 50 }, // S-70
    traer: async (pagina, porPagina) => (await api.get<Pagina<Referencia>>('/reportes/agotados', {
      params: { ...params, page: pagina, por_pagina: porPagina },
    })).data,
  })

  const bajo = useListaPaginada<FilaBajoMinimo>({
    clave: ['bajo-minimo', proveedorId, categoriaId, termino],
    filtros: [proveedorId, categoriaId, termino],
    enabled: vista === 'bajo-minimo',
    paginaUrl, // S-124
    porPagina: { defecto: 50 }, // S-70
    traer: async (pagina, porPagina) => (await api.get<Pagina<FilaBajoMinimo>>('/reportes/bajo-minimo', {
      params: { ...params, page: pagina, por_pagina: porPagina },
    })).data,
  })

  const proveedor = proveedores.data?.find((p) => String(p.id) === proveedorId)
  const actual = vista === 'agotados' ? agotados : bajo
  /** Filas agotadas cuyo universal tiene existencia en otras referencias (cada fila lo marca; la alerta lo resume). */
  const enOtras = agotados.filas.filter((r) => r.codigo_universal && (r.universal_existencia ?? 0) > 0).length
  const grupos = porProveedor(agotados.filas)
  // S-182: la cebra corre seguida a lo largo de los grupos (cada proveedor es su propio <tbody>).
  const antesDelGrupo = grupos.map((_, i) => grupos.slice(0, i).reduce((s, x) => s + x.filas.length, 0))
  // El servidor no manda el total por proveedor: el primer grupo de una página que no es la primera y el último de una que
  // no es la última pueden estar partidos, y su conteo se aclara como «en esta página».
  const posiblementePartido = (i: number) => !!agotados.info && ((i === 0 && agotados.info.actual > 1) || (i === grupos.length - 1 && agotados.info.actual < agotados.info.ultima))

  return (
    <div className="pila pagina-agotados pagina-tabla-fija">
      <TituloOculto>{vista === 'agotados' ? (proveedor ? `Agotados de ${proveedor.nombre}` : 'Agotados') : 'Bajo mínimo'}</TituloOculto>
      <section className="tarjeta-pagina tarjeta-tabla">
        {/* Informe | Proveedor | Categoría | Producto | Limpiar, en una línea. */}
        <BarraFiltros clase="barra-lista" activos={activos} onLimpiar={limpiar}>
          <ControlSegmentado id="agotados-informe" etiqueta="Informe" opciones={VISTAS} valor={vista} onCambio={(v) => fijar({ vista: v })} />
          <CampoFiltro etiqueta="Proveedor">
            <SelectorProveedor
              className="filtro"
              aria-label="Proveedor"
              value={proveedorId}
              onChange={(v) => fijar({ proveedor: v })}
              placeholder="Todos los proveedores"
              limpiable
            />
          </CampoFiltro>
          <CampoFiltro etiqueta="Categoría">
            <select value={categoriaId} onChange={(e) => fijar({ categoria: e.target.value })}>
              <option value="">Todas</option>
              {categorias.data?.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
            </select>
          </CampoFiltro>
          <Buscador valor={q} onCambio={(v) => fijar({ q: v })} etiqueta="Producto" placeholder="Código o descripción (mín. 2 caracteres)" maxLength={60} />
        </BarraFiltros>

        {actual.error && actual.filas.length === 0 && <ErrorCarga onReintentar={actual.reintentar} />}

        {vista === 'agotados' ? (
          <>
            {agotados.resultado && enOtras > 0 && (
              <Alerta tono="info">
                {enOtras === 1 ? '1 referencia de esta página no está agotada en conjunto' : `${enOtras} referencias de esta página no están agotadas en conjunto`}: su universal suma existencia en otras referencias.
              </Alerta>
            )}
            {agotados.resultado && agotados.filas.length > 0 && (
              <div role="region" aria-label="Referencias agotadas o bajo mínimo (desplazable)" tabIndex={0} className="tabla-desplazable tabla-viva llena" aria-busy={agotados.cargando}>
                <table className="tabla-apilable tabla-agotados">
                  <caption className="solo-lector">Referencias agotadas, por proveedor y código</caption>
                  <colgroup><col className="c-codigo" /><col className="c-descripcion" /><col className="c-universal" /><col className="c-categoria" /><col className="c-calidad" /></colgroup>
                  <thead><tr><th>Código</th><th>Descripción</th><th>Universal</th><th>Categoría</th><th>Calidad</th></tr></thead>
                  {grupos.map((g, i) => (
                    <tbody key={`${g.id}-${i}`}>
                      {/* Con un solo proveedor filtrado el encabezado de grupo sobra. */}
                      {!proveedorId && (
                        <tr className="fila-grupo">
                          <th scope="rowgroup" colSpan={5}>
                            <strong>{g.nombre}</strong> <span>· {g.filas.length}{posiblementePartido(i) ? ' en esta página' : ''}</span>
                          </th>
                        </tr>
                      )}
                      {g.filas.map((r, k) => (
                        <tr key={r.id} className={(antesDelGrupo[i] + k) % 2 === 1 ? 'fila-par' : undefined} onClick={() => setAbierto({ tipo: 'referencia', id: r.id })}>
                          <td data-etiqueta="Código" className="col-codigo">
                            <button type="button" className="enlace abrir-producto" title={r.codigo_referencia} aria-label={`Ver el detalle de ${r.codigo_referencia}`} onClick={(e) => { e.stopPropagation(); setAbierto({ tipo: 'referencia', id: r.id }) }}>{r.codigo_referencia}</button>
                          </td>
                          <td data-etiqueta="Descripción" className="col-descripcion" title={r.descripcion ?? undefined}>{r.descripcion ?? '—'}</td>
                          <td data-etiqueta="Universal" className="col-universal"><AvisoUniversal referencia={r} /></td>
                          <td data-etiqueta="Categoría" className="col-categoria" title={r.categoria?.nombre}>{r.categoria ? conMayuscula(r.categoria.nombre) : '—'}</td>
                          <td data-etiqueta="Calidad"><Calidad calidad={r.calidad} /></td>
                        </tr>
                      ))}
                    </tbody>
                  ))}
                </table>
              </div>
            )}
            {agotados.resultado && agotados.filas.length === 0 && (
              <p className="vacio vacio-recuadro">
                <VacioFiltros hayFiltros={hayFiltros} sinFiltros="No hay agotados." onLimpiar={limpiar} />
              </p>
            )}
            <Paginacion pagina={agotados.resultado} onCambiar={agotados.irA} />
          </>
        ) : (
          <>
            {bajo.resultado && bajo.filas.length > 0 && (
              <div role="region" aria-label="Referencias agotadas o bajo mínimo (desplazable)" tabIndex={0} className="tabla-desplazable tabla-viva llena" aria-busy={bajo.cargando}>
                <table className="tabla-apilable tabla-bajo-minimo">
                  <caption className="solo-lector">Productos bajo mínimo, mayor faltante primero</caption>
                  <thead><tr><th>Código</th><th>Descripción</th><th>Proveedor</th><th>Categoría</th><th className="col-numero">Existencia</th><th className="col-numero">Mínimo</th><th className="col-numero">Faltante</th></tr></thead>
                  <tbody>
                    {bajo.filas.map((fila) => (
                      <tr key={`${fila.tipo}-${fila.id}`} onClick={() => setAbierto({ tipo: fila.tipo, id: fila.id })}>
                        <td data-etiqueta="Código" className="col-codigo">
                          <span>
                            <button type="button" className="enlace abrir-producto" aria-label={`Ver el detalle de ${fila.codigo}`} onClick={(e) => { e.stopPropagation(); setAbierto({ tipo: fila.tipo, id: fila.id }) }}>{fila.codigo}</button>{' '}
                            {fila.tipo === 'universal' ? <span className="chip">Universal</span> : <Calidad calidad={fila.calidad ?? null} />}
                          </span>
                        </td>
                        <td data-etiqueta="Descripción" className="col-descripcion">{fila.descripcion ?? '—'}</td>
                        <td data-etiqueta="Proveedor">
                          {fila.proveedor ? fila.proveedor.nombre : (
                            <ul className="desglose-minimo" aria-label={`Desglose de ${fila.codigo}`}>
                              {fila.referencias?.map((r) => (
                                <li key={r.id}><strong>{r.codigo_referencia}</strong> · {r.proveedor.nombre} · {r.existencia}</li>
                              ))}
                            </ul>
                          )}
                        </td>
                        <td data-etiqueta="Categoría" className="col-categoria">{conMayuscula(fila.categoria.nombre)}</td>
                        <td data-etiqueta="Existencia" className={fila.existencia === 0 ? 'col-numero agotado' : 'col-numero'}>{fila.existencia}</td>
                        <td data-etiqueta="Mínimo" className="col-numero">
                          <span>{fila.minimo} <small className="origen-minimo">{fila.origen === 'general' ? 'general' : 'propio'}</small></span>
                        </td>
                        <td data-etiqueta="Faltante" className="col-numero"><strong>{fila.faltante}</strong></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {bajo.resultado && bajo.filas.length === 0 && (
              <p className="vacio vacio-recuadro">
                <VacioFiltros
                  hayFiltros={hayFiltros}
                  sinFiltros="Nada bajo mínimo. Si nadie tiene mínimo, el administrador puede fijar uno general en Configuración."
                  onLimpiar={limpiar}
                />
              </p>
            )}
            <Paginacion pagina={bajo.resultado} onCambiar={bajo.irA} />
          </>
        )}
      </section>
      {abierto && <DetalleProducto producto={abierto} onCerrar={() => setAbierto(null)} />}
    </div>
  )
}
