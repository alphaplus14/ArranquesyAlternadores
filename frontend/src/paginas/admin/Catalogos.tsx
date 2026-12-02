import { useMemo, useState, type KeyboardEvent } from 'react'
import { useParamUrl } from '../../hooks/useParamUrl'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { AvisoPagina } from '../../componentes/AvisoPagina'
import { api, mensajeError } from '../../api/cliente'
import { useAvisoTexto } from '../../componentes/Avisos'
import type { Categoria, Opcion, Pagina, Proveedor } from '../../api/tipos'
import Icono from '../../componentes/Icono'
import Paginacion from '../../componentes/Paginacion'
import DialogoProveedor from '../../componentes/DialogoProveedor'
import { nitConDv } from '../../componentes/digitoVerificacion'
import { filtrarProveedores } from '../../componentes/filtroProveedores'
import { useCategorias, useProveedores } from '../../hooks/useCatalogos'
import { useFilasPorPagina } from '../../preferencias/preferencias'
import { TituloOculto } from '../../componentes/TituloOculto'
import { AYUDA_NOMBRE_PRODUCTO, AYUDA_UNIVERSAL, normalizarNombreProducto } from '../../utilidades/descripcionCategoria'

/** Proveedores y categorías se muestran de a 15. Los selectores siguen usando la lista completa. */
const CATALOGO_POR_PAGINA = 15

type Clave = 'proveedores' | 'categorias'

const PESTANAS: { clave: Clave; titulo: string; singular: string; alta: string; ruta: string }[] = [
  { clave: 'proveedores', titulo: 'Proveedores', singular: 'proveedor', alta: 'Nuevo proveedor', ruta: 'proveedores' },
  { clave: 'categorias', titulo: 'Categorías', singular: 'categoría', alta: 'Nueva categoría', ruta: 'categorias' },
]

/**
 * Proveedores y categorías (antes "Catálogos", S-83; ruta /admin/catalogos), admin y logística (S-138: logística ve y
 * edita, no borra; aquí tampoco hay borrado). Abre en la pestaña Proveedores. RF-11: cada cambio queda auditado. S-23: la empresa no maneja
 * marcas. S-29: los proveedores se crean y editan con todos sus campos en un diálogo.
 */
export default function Catalogos() {
  const proveedores = useProveedores()
  const categorias = useCategorias()
  // S-124: pestaña, búsqueda y página en la URL; cambiar de pestaña empieza de cero la búsqueda y la página.
  const [t, setT] = useParamUrl('t', 'proveedores', ['q', 'pagina'])
  const activa: Clave = t === 'categorias' ? 'categorias' : 'proveedores'
  const setActiva = (c: Clave) => setT(c)
  // S-70: filas por página del usuario (15 si no guardó una); cambiarla vuelve a la página 1 (key).
  const porPagina = useFilasPorPagina(CATALOGO_POR_PAGINA)

  const datos: Record<Clave, { filas: Array<Proveedor | Categoria>; cargando: boolean }> = {
    proveedores: { filas: proveedores.data ?? [], cargando: proveedores.isLoading },
    categorias: { filas: categorias.data ?? [], cargando: categorias.isLoading },
  }
  const pestana = PESTANAS.find((p) => p.clave === activa) ?? PESTANAS[0]

  function mover(e: KeyboardEvent) {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return
    e.preventDefault()
    const i = PESTANAS.findIndex((p) => p.clave === activa)
    const dir = e.key === 'ArrowRight' ? 1 : -1
    const siguiente = PESTANAS[(i + dir + PESTANAS.length) % PESTANAS.length]
    setActiva(siguiente.clave)
    document.getElementById(`pestana-${siguiente.clave}`)?.focus()
  }

  return (
    <div>
      <TituloOculto>Proveedores y categorías</TituloOculto>
      <section className="panel catalogo">
        <div className="pestanas" role="tablist" aria-label="Proveedores y categorías" onKeyDown={mover}>
          {PESTANAS.map((p) => (
            <button
              key={p.clave}
              type="button"
              role="tab"
              id={`pestana-${p.clave}`}
              aria-selected={activa === p.clave}
              aria-controls="panel-catalogo"
              tabIndex={activa === p.clave ? 0 : -1}
              className={activa === p.clave ? 'pestana activa' : 'pestana'}
              onClick={() => setActiva(p.clave)}
            >
              {p.titulo}
              <span className="pestana-cuenta">{datos[p.clave].cargando ? '…' : datos[p.clave].filas.length}</span>
            </button>
          ))}
        </div>
        {pestana.clave === 'proveedores' ? (
          <ListaProveedores filas={proveedores.data ?? []} cargando={proveedores.isLoading} />
        ) : (
          <Catalogo
            key={`${pestana.clave}-${porPagina}`}
            titulo={pestana.titulo}
            singular={pestana.singular}
            alta={pestana.alta}
            ruta={pestana.ruta}
            clave={pestana.clave}
            filas={datos[pestana.clave].filas}
            cargando={datos[pestana.clave].cargando}
            esCategoria
            porPagina={porPagina}
          />
        )}
      </section>
    </div>
  )
}

/**
 * S-29: proveedores con NIT y asesor. "Nuevo proveedor" y "Editar" abren el mismo diálogo. El
 * buscador filtra en el navegador por nombre, NIT (sin puntos ni guiones) y asesor.
 */
function ListaProveedores({ filas, cargando }: { filas: Proveedor[]; cargando: boolean }) {
  const [busqueda, setBusqueda] = useParamUrl('q', '')
  const [dialogo, setDialogo] = useState<{ proveedor?: Proveedor } | null>(null)
  const [aviso, setAviso] = useState<string | null>(null)
  const visibles = useMemo(() => filtrarProveedores(filas, busqueda), [filas, busqueda])

  return (
    <div role="tabpanel" id="panel-catalogo" aria-labelledby="pestana-proveedores">
      <div className="catalogo-barra">
        <button type="button" className="primario boton-alta" onClick={() => { setAviso(null); setDialogo({}) }}>Nuevo proveedor</button>
        <label className="busca">
          <Icono nombre="buscar" />
          <input placeholder="Nombre, NIT o asesor" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} aria-label="Buscar proveedor" title="Busca por nombre, NIT o asesor" />
        </label>
      </div>
      {aviso && <AvisoPagina tono="ok" className="catalogo-aviso">{aviso}</AvisoPagina>}
      <div className="tabla-marcos-scroll">
        <table className="tabla-marcos tabla-proveedores">
          <thead>
            <tr><th>Nombre</th><th>NIT</th><th>Asesor</th><th className="col-accion">Acciones</th></tr>
          </thead>
          <tbody>
            {cargando && <tr className="tabla-marcos-vacia"><td colSpan={4}>Cargando proveedores…</td></tr>}
            {!cargando && visibles.length === 0 && (
              <tr className="tabla-marcos-vacia">
                <td colSpan={4}>{filas.length === 0 ? 'Todavía no hay proveedores.' : `Ningún resultado para «${busqueda.trim()}».`}</td>
              </tr>
            )}
            {visibles.map((p) => (
              <tr key={p.id}>
                <td data-etiqueta="Nombre"><strong>{p.nombre}</strong></td>
                <td data-etiqueta="NIT">{p.nit ? <span className="mono">{nitConDv(p.nit, p.dv)}</span> : <span className="chip sin-nit">Sin NIT</span>}</td>
                <td data-etiqueta="Asesor">{p.asesor ?? <span className="suave">—</span>}</td>
                <td className="col-accion">
                  <button type="button" className="accion" aria-label={`Editar ${p.nombre}`} onClick={() => { setAviso(null); setDialogo({ proveedor: p }) }}>Editar</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {dialogo && (
        <DialogoProveedor
          key={dialogo.proveedor?.id ?? 'nuevo'}
          proveedor={dialogo.proveedor}
          onGuardado={(p) => { setDialogo(null); setAviso(dialogo.proveedor ? `Proveedor ${p.nombre} actualizado.` : `Proveedor ${p.nombre} creado.`) }}
          // Si ya existe, se abre su edición en lugar de crear otro.
          onUsar={(id) => { const existente = filas.find((f) => f.id === id); setDialogo(existente ? { proveedor: existente } : null) }}
          textoUsar="Editar ese proveedor"
          onCerrar={() => setDialogo(null)}
        />
      )}
    </div>
  )
}

function admiteUniversal(fila: Proveedor | Categoria): boolean {
  return 'admite_codigo_universal' in fila && fila.admite_codigo_universal
}

function Catalogo({ titulo, singular, alta, ruta, clave, filas, cargando, esCategoria, porPagina }: {
  titulo: string
  singular: string
  alta: string
  ruta: string
  clave: string
  filas: Array<Proveedor | Categoria>
  cargando: boolean
  esCategoria: boolean
  porPagina?: number
}) {
  const qc = useQueryClient()
  const [nombre, setNombre] = useState('')
  const [busqueda, setBusquedaUrl] = useParamUrl('q', '', ['pagina'])
  const [paginaTexto, setPaginaTexto] = useParamUrl('pagina', '1')
  const pagina = Math.max(1, Number(paginaTexto) || 1)
  const setPagina = (n: number) => setPaginaTexto(String(n))
  const setBusqueda = setBusquedaUrl
  const [edicion, setEdicion] = useState<{ id: number; nombre: string; producto?: string; admite?: boolean } | null>(null)

  const refrescar = () => qc.invalidateQueries({ queryKey: [clave] })
  /** S-123: al crear una categoría se pide su nombre del producto (singular), que se escribe aparte y no se autocompleta con el nombre. */
  const [producto, setProducto] = useState('')
  /** S-138: admin y logística activan «Admite código universal» al crear y al editar la categoría. */
  const [admite, setAdmite] = useState(false)
  const crear = useMutation({
    mutationFn: () => api.post(`/${ruta}`, esCategoria ? { nombre, nombre_producto: normalizarNombreProducto(producto), admite_codigo_universal: admite } : { nombre }),
    onSuccess: () => { setNombre(''); setProducto(''); setAdmite(false); refrescar() },
  })
  // S-123: en categorías se edita también el nombre del producto (vacío = sin prefijo); el cambio queda auditado.
  const renombrar = useMutation({
    mutationFn: (e: { id: number; nombre: string; producto?: string; admite?: boolean }) => api.patch(`/${ruta}/${e.id}`, esCategoria ? { nombre: e.nombre, nombre_producto: normalizarNombreProducto(e.producto), admite_codigo_universal: e.admite ?? false } : { nombre: e.nombre }),
    onSuccess: () => { setEdicion(null); refrescar() },
  })
  const error = crear.error ?? renombrar.error
  useAvisoTexto(error ? mensajeError(error) : null)

  const visibles = useMemo(() => {
    const q = busqueda.trim().toLocaleLowerCase()
    if (!q) return filas
    return filas.filter((f) => f.nombre.toLocaleLowerCase().includes(q))
  }, [filas, busqueda])

  const ultima = porPagina ? Math.max(1, Math.ceil(visibles.length / porPagina)) : 1
  const actual = Math.min(pagina, ultima)
  const enPantalla = porPagina ? visibles.slice((actual - 1) * porPagina, actual * porPagina) : visibles
  const paginaLista: Pagina<Opcion | Categoria> | undefined = porPagina && ultima > 1
    ? { data: enPantalla, current_page: actual, last_page: ultima, total: visibles.length }
    : undefined

  const columnas = esCategoria ? 4 : 2

  return (
    <div role="tabpanel" id="panel-catalogo" aria-labelledby={`pestana-${clave}`}>
      <div className="catalogo-barra">
        <form className="formulario en-linea" onSubmit={(e) => { e.preventDefault(); crear.mutate() }}>
          <input
            required
            placeholder={alta}
            value={nombre}
            onChange={(e) => setNombre(e.target.value)}
            aria-label={alta}
          />
          {esCategoria && (
            <input
              required
              maxLength={60}
              autoComplete="off"
              placeholder="Nombre del producto (singular)"
              value={producto}
              onChange={(e) => setProducto(e.target.value)}
              aria-label="Nombre del producto (singular)"
              aria-describedby="ayuda-nombre-producto-alta"
            />
          )}
          {esCategoria && (
            <label className="casilla">
              <input type="checkbox" checked={admite} onChange={(e) => setAdmite(e.target.checked)} aria-describedby="ayuda-nombre-producto-alta" />
              Admite código universal
            </label>
          )}
          <button className="primario boton-alta" disabled={crear.isPending}>Agregar</button>
        </form>
        {esCategoria && <p id="ayuda-nombre-producto-alta" className="ayuda">{AYUDA_NOMBRE_PRODUCTO}. {AYUDA_UNIVERSAL}</p>}
        <label className="busca">
          <Icono nombre="buscar" />
          <input
            placeholder={`Buscar ${singular}`}
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
            aria-label={`Buscar ${singular}`}
          />
        </label>
      </div>
      <div className="tabla-marcos-scroll">
        <table className="tabla-marcos">
          <thead>
            <tr>
              <th>Nombre</th>
              {esCategoria && <th>Código universal</th>}
              {esCategoria && <th>Nombre del producto</th>}
              <th className="col-accion">Acciones</th>
            </tr>
          </thead>
          <tbody>
            {cargando && (
              <tr className="tabla-marcos-vacia">
                <td colSpan={columnas}>Cargando {titulo.toLocaleLowerCase()}…</td>
              </tr>
            )}
            {!cargando && enPantalla.length === 0 && (
              <tr className="tabla-marcos-vacia">
                <td colSpan={columnas}>
                  {filas.length === 0 ? `Todavía no hay ${titulo.toLocaleLowerCase()}.` : `Ningún resultado para «${busqueda.trim()}».`}
                </td>
              </tr>
            )}
            {enPantalla.map((f) => (
              <tr key={f.id}>
                {edicion?.id === f.id ? (
                  <td colSpan={columnas}>
                    <form className="edicion-fila" onSubmit={(e) => { e.preventDefault(); renombrar.mutate(edicion) }}>
                      <input autoFocus required value={edicion.nombre} onChange={(e) => setEdicion({ ...edicion, nombre: e.target.value })} aria-label={`Nuevo nombre de ${f.nombre}`} />
                      {esCategoria && (
                        <input
                          maxLength={60}
                          autoComplete="off"
                          placeholder="Nombre del producto (singular)"
                          value={edicion.producto ?? ''}
                          onChange={(e) => setEdicion({ ...edicion, producto: e.target.value })}
                          aria-label={`Nombre del producto de ${f.nombre}`}
                          aria-describedby="ayuda-prefijo-descripcion"
                        />
                      )}
                      {esCategoria && (
                        <label className="casilla">
                          <input
                            type="checkbox"
                            checked={edicion.admite ?? false}
                            aria-label={`Admite código universal de ${f.nombre}`}
                            onChange={(e) => setEdicion({ ...edicion, admite: e.target.checked })}
                            aria-describedby="ayuda-prefijo-descripcion"
                          />
                          Admite código universal
                        </label>
                      )}
                      <button className="primario" disabled={renombrar.isPending}>Guardar</button>
                      <button type="button" className="secundario" onClick={() => setEdicion(null)}>Cancelar</button>
                    </form>
                    {esCategoria && <p id="ayuda-prefijo-descripcion" className="ayuda">{AYUDA_NOMBRE_PRODUCTO}. Vacío = sin prefijo. Cambiarlo no modifica las referencias ya guardadas. {AYUDA_UNIVERSAL}</p>}
                  </td>
                ) : (
                  <>
                    <td>{f.nombre}</td>
                    {esCategoria && (
                      <td>
                        {admiteUniversal(f)
                          ? <span className="chip">Admite</span>
                          : <span className="suave">No</span>}
                      </td>
                    )}
                    {esCategoria && (
                      <td>
                        {'nombre_producto' in f && f.nombre_producto
                          ? <strong>{f.nombre_producto}</strong>
                          : <span className="suave">Sin prefijo</span>}
                      </td>
                    )}
                    <td className="col-accion">
                      <button
                        type="button"
                        className="icono-accion"
                        title={esCategoria ? 'Editar' : 'Renombrar'}
                        aria-label={esCategoria ? `Editar ${f.nombre}` : `Renombrar ${f.nombre}`}
                        onClick={() => setEdicion({ id: f.id, nombre: f.nombre, producto: 'nombre_producto' in f ? (f.nombre_producto ?? '') : undefined, admite: admiteUniversal(f) })}
                      >
                        <Icono nombre="editar" />
                      </button>
                    </td>
                  </>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {paginaLista && <Paginacion pagina={paginaLista} onCambiar={setPagina} />}
    </div>
  )
}
