import { useState } from 'react'
import { api } from '../api/cliente'
import type { FilaBajoMinimo, Pagina, Referencia } from '../api/tipos'
import { useCategorias, useProveedores } from '../hooks/useCatalogos'
import { useListaPaginada } from '../hooks/useListaPaginada'
import { usePaginaUrl } from '../hooks/usePaginaUrl'
import { useFiltrosUrl } from '../hooks/useFiltrosUrl'
import Medida from '../componentes/Medida'
import Resumen from '../componentes/Resumen'
import { TituloOculto } from '../componentes/TituloOculto'
import Paginacion from '../componentes/Paginacion'
import SelectorProveedor from '../componentes/SelectorProveedor'
import ChipCalidad from '../componentes/ChipCalidad'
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
  const categoria = categorias.data?.find((c) => String(c.id) === categoriaId)
  const actual = vista === 'agotados' ? agotados : bajo
  const info = actual.info
  /** Filas agotadas cuyo universal tiene existencia en otras referencias (cada fila lo marca; la alerta lo resume). */
  const enOtras = agotados.filas.filter((r) => r.codigo_universal && (r.universal_existencia ?? 0) > 0).length
  const faltanteTotal = bajo.filas.reduce((s, x) => s + x.faltante, 0)

  return (
    <div className="pila pagina-agotados pagina-tabla-fija">
      <TituloOculto>{vista === 'agotados' ? (proveedor ? `Agotados de ${proveedor.nombre}` : 'Agotados') : 'Bajo mínimo'}</TituloOculto>
      <Resumen
        clave="agotados-resumen"
        compacto={(
          <>
            <span>Proveedor <strong>{proveedor?.nombre ?? 'Todos'}</strong></span>
            <span className={info && info.total > 0 ? 'resumen-agotados' : ''}><strong>{info ? info.total.toLocaleString('es-CO') : '—'}</strong> {vista === 'agotados' ? 'agotados' : 'bajo mínimo'}</span>
            <span>Pág. <strong>{info ? `${info.actual}/${info.ultima}` : '—'}</strong></span>
            <span>Categoría <strong>{categoria?.nombre ?? 'Todas'}</strong></span>
          </>
        )}
      >
        <Medida etiqueta="Proveedor" valor={proveedor?.nombre ?? 'Todos'} tono="azul" icono="catalogo" />
        <Medida etiqueta={vista === 'agotados' ? 'Agotados' : 'Bajo mínimo'} valor={info ? info.total.toLocaleString('es-CO') : '—'} tono="rojo" icono="agotados" />
        <Medida etiqueta="Página" valor={info ? `${info.actual} / ${info.ultima}` : '—'} tono="amarillo" icono="auditoria" />
        {vista === 'agotados'
          ? <Medida etiqueta="En esta página" valor={agotados.resultado ? agotados.filas.length : '—'} tono="verde" icono="caja" />
          : <Medida etiqueta="Faltante (página)" valor={bajo.resultado ? faltanteTotal.toLocaleString('es-CO') : '—'} tono="verde" icono="caja" />}
      </Resumen>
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
                  <thead><tr><th>Código</th><th>Descripción</th><th>Proveedor</th><th>Categoría</th><th>Calidad</th><th className="col-numero">Existencia</th></tr></thead>
                  <tbody>
                    {agotados.filas.map((r) => (
                      <tr key={r.id} onClick={() => setAbierto({ tipo: 'referencia', id: r.id })}>
                        <td data-etiqueta="Código">
                          <span className="agotado-codigo">
                            <button type="button" className="enlace abrir-producto" aria-label={`Ver el detalle de ${r.codigo_referencia}`} onClick={(e) => { e.stopPropagation(); setAbierto({ tipo: 'referencia', id: r.id }) }}>{r.codigo_referencia}</button>
                            {r.codigo_universal && (r.universal_existencia ?? 0) > 0 && (
                              <small
                                className="aviso-universal"
                                title={`El repuesto no está agotado en conjunto: el universal ${r.codigo_universal.codigo} suma ${r.universal_existencia} en otras referencias (la existencia del universal es la suma de sus referencias).`}
                              >
                                Universal {r.codigo_universal.codigo}: {r.universal_existencia} en otras referencias
                              </small>
                            )}
                          </span>
                        </td>
                        <td data-etiqueta="Descripción">{r.descripcion ?? '—'}</td>
                        <td data-etiqueta="Proveedor">{r.proveedor?.nombre ?? '—'}</td>
                        <td data-etiqueta="Categoría">{r.categoria?.nombre ?? '—'}</td>
                        <td data-etiqueta="Calidad"><ChipCalidad calidad={r.calidad} /></td>
                        <td data-etiqueta="Existencia" className="col-numero agotado">{r.existencia}</td>
                      </tr>
                    ))}
                  </tbody>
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
                        <td data-etiqueta="Código">
                          <span>
                            <button type="button" className="enlace abrir-producto" aria-label={`Ver el detalle de ${fila.codigo}`} onClick={(e) => { e.stopPropagation(); setAbierto({ tipo: fila.tipo, id: fila.id }) }}>{fila.codigo}</button>{' '}
                            {fila.tipo === 'universal' ? <span className="chip">Universal</span> : <ChipCalidad calidad={fila.calidad} />}
                          </span>
                        </td>
                        <td data-etiqueta="Descripción">{fila.descripcion ?? '—'}</td>
                        <td data-etiqueta="Proveedor">
                          {fila.proveedor ? fila.proveedor.nombre : (
                            <ul className="desglose-minimo" aria-label={`Desglose de ${fila.codigo}`}>
                              {fila.referencias?.map((r) => (
                                <li key={r.id}><strong>{r.codigo_referencia}</strong> · {r.proveedor.nombre} · {r.existencia}</li>
                              ))}
                            </ul>
                          )}
                        </td>
                        <td data-etiqueta="Categoría">{fila.categoria.nombre}</td>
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
