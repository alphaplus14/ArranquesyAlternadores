import { useMemo, useState, type KeyboardEvent, type ReactNode } from 'react'
import { useParamUrl } from '../../hooks/useParamUrl'
import { AvisoPagina } from '../../componentes/AvisoPagina'
import type { Categoria, Pagina, Proveedor } from '../../api/tipos'
import Icono from '../../componentes/Icono'
import Paginacion from '../../componentes/Paginacion'
import DialogoProveedor from '../../componentes/DialogoProveedor'
import DialogoCategoria from '../../componentes/DialogoCategoria'
import { nitConDv } from '../../componentes/digitoVerificacion'
import { filtrarProveedores } from '../../componentes/filtroProveedores'
import { useCategorias, useProveedores } from '../../hooks/useCatalogos'
import { useFilasPorPagina } from '../../preferencias/preferencias'
import { TituloOculto } from '../../componentes/TituloOculto'

/** Proveedores y categorías se muestran de a 15. Los selectores siguen usando la lista completa. */
const CATALOGO_POR_PAGINA = 15

type Clave = 'proveedores' | 'categorias'

const PESTANAS: { clave: Clave; titulo: string }[] = [
  { clave: 'proveedores', titulo: 'Proveedores' },
  { clave: 'categorias', titulo: 'Categorías' },
]

/**
 * Proveedores y categorías (antes "Catálogos", S-83; ruta /admin/catalogos), admin y logística (S-138: logística ve y
 * edita, no borra; aquí tampoco hay borrado). Abre en la pestaña Proveedores. RF-11: cada cambio queda auditado.
 * S-23: la empresa no maneja marcas. S-29: los proveedores se crean y editan en un diálogo; S-138 (ajuste): las categorías
 * también (alta y edición en la misma modal). Las dos pestañas comparten barra (buscador a la izquierda, alta a la derecha)
 * y tabla con scroll propio: la página no hace scroll (S-91, S-112) y la paginación queda al pie.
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

  const cuentas: Record<Clave, { total: number; cargando: boolean }> = {
    proveedores: { total: proveedores.data?.length ?? 0, cargando: proveedores.isLoading },
    categorias: { total: categorias.data?.length ?? 0, cargando: categorias.isLoading },
  }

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
    <div className="pagina-tabla-fija">
      <TituloOculto>Proveedores y categorías</TituloOculto>
      <section className="panel catalogo tarjeta-tabla">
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
              <span className="pestana-cuenta">{cuentas[p.clave].cargando ? '…' : cuentas[p.clave].total}</span>
            </button>
          ))}
        </div>
        {activa === 'proveedores' ? (
          <ListaProveedores key={porPagina} filas={proveedores.data ?? []} cargando={proveedores.isLoading} porPagina={porPagina} />
        ) : (
          <ListaCategorias key={porPagina} filas={categorias.data ?? []} cargando={categorias.isLoading} porPagina={porPagina} />
        )}
      </section>
    </div>
  )
}

/** Barra común de las dos pestañas: buscador a la izquierda (todo el ancho libre) y botón de alta a la derecha. */
function BarraCatalogo({ placeholder, ariaBuscar, titleBuscar, valor, onCambio, alta, onAlta }: {
  placeholder: string
  ariaBuscar: string
  titleBuscar?: string
  valor: string
  onCambio: (v: string) => void
  alta: string
  onAlta: () => void
}) {
  return (
    <div className="catalogo-barra">
      <label className="busca">
        <Icono nombre="buscar" />
        <input placeholder={placeholder} value={valor} onChange={(e) => onCambio(e.target.value)} aria-label={ariaBuscar} title={titleBuscar} />
      </label>
      <button type="button" className="primario boton-alta" onClick={onAlta}>{alta}</button>
    </div>
  )
}

/** Tabla común: marco con scroll propio y cabecera fija; mismas filas en las dos pestañas. */
function TablaCatalogo({ cabecera, children }: { cabecera: ReactNode; children: ReactNode }) {
  return (
    <div className="tabla-viva llena tabla-marcos-scroll catalogo-tabla">
      <table className="tabla-marcos tabla-proveedores">
        <thead><tr>{cabecera}</tr></thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  )
}

function FilaVacia({ columnas, children }: { columnas: number; children: ReactNode }) {
  return <tr className="tabla-marcos-vacia"><td colSpan={columnas}>{children}</td></tr>
}

/**
 * S-29: proveedores con NIT y asesor. "Nuevo proveedor" y "Editar" abren el mismo diálogo. El
 * buscador filtra en el navegador por nombre, NIT (sin puntos ni guiones) y asesor.
 */
function ListaProveedores({ filas, cargando, porPagina }: { filas: Proveedor[]; cargando: boolean; porPagina: number }) {
  const [busqueda, setBusqueda] = useParamUrl('q', '', ['pagina'])
  const [paginaTexto, setPaginaTexto] = useParamUrl('pagina', '1')
  const pagina = Math.max(1, Number(paginaTexto) || 1)
  const [dialogo, setDialogo] = useState<{ proveedor?: Proveedor } | null>(null)
  const [aviso, setAviso] = useState<string | null>(null)
  const filtrados = useMemo(() => filtrarProveedores(filas, busqueda), [filas, busqueda])
  const ultima = Math.max(1, Math.ceil(filtrados.length / porPagina))
  const actual = Math.min(pagina, ultima)
  const visibles = filtrados.slice((actual - 1) * porPagina, actual * porPagina)
  const paginaLista: Pagina<Proveedor> | undefined = ultima > 1
    ? { data: visibles, current_page: actual, last_page: ultima, total: filtrados.length }
    : undefined

  return (
    <div role="tabpanel" id="panel-catalogo" aria-labelledby="pestana-proveedores" className="catalogo-panel">
      <BarraCatalogo
        placeholder="Nombre, NIT o asesor"
        ariaBuscar="Buscar proveedor"
        titleBuscar="Busca por nombre, NIT o asesor"
        valor={busqueda}
        onCambio={setBusqueda}
        alta="Nuevo proveedor"
        onAlta={() => { setAviso(null); setDialogo({}) }}
      />
      {aviso && <AvisoPagina tono="ok" className="catalogo-aviso">{aviso}</AvisoPagina>}
      <TablaCatalogo cabecera={<><th>Nombre</th><th>NIT</th><th>Asesor</th><th className="col-accion">Acciones</th></>}>
        {cargando && <FilaVacia columnas={4}>Cargando proveedores…</FilaVacia>}
        {!cargando && visibles.length === 0 && (
          <FilaVacia columnas={4}>{filas.length === 0 ? 'Todavía no hay proveedores.' : `Ningún resultado para «${busqueda.trim()}».`}</FilaVacia>
        )}
        {visibles.map((p) => (
          <tr key={p.id}>
            <td data-etiqueta="Nombre"><strong className="nombre-fila">{p.nombre}</strong></td>
            <td data-etiqueta="NIT">{p.nit ? <span className="chip chip-producto">{nitConDv(p.nit, p.dv)}</span> : <span className="chip sin-nit">Sin NIT</span>}</td>
            <td data-etiqueta="Asesor">{p.asesor ? <span className="suave asesor-fila">{p.asesor}</span> : <span className="suave asesor-vacio" aria-label="Sin asesor">—</span>}</td>
            <td className="col-accion">
              <button type="button" className="accion" aria-label={`Editar ${p.nombre}`} onClick={() => { setAviso(null); setDialogo({ proveedor: p }) }}>Editar</button>
            </td>
          </tr>
        ))}
      </TablaCatalogo>
      {paginaLista && <Paginacion pagina={paginaLista} onCambiar={(n) => setPaginaTexto(String(n))} />}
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

/** Categorías: busca por nombre y por nombre del producto; alta y edición en la misma modal (S-123, S-138). */
function ListaCategorias({ filas, cargando, porPagina }: { filas: Categoria[]; cargando: boolean; porPagina: number }) {
  const [busqueda, setBusqueda] = useParamUrl('q', '', ['pagina'])
  const [paginaTexto, setPaginaTexto] = useParamUrl('pagina', '1')
  const pagina = Math.max(1, Number(paginaTexto) || 1)
  const [dialogo, setDialogo] = useState<{ categoria?: Categoria } | null>(null)
  const [aviso, setAviso] = useState<string | null>(null)

  const visibles = useMemo(() => {
    const q = busqueda.trim().toLocaleLowerCase()
    if (!q) return filas
    return filas.filter((f) => f.nombre.toLocaleLowerCase().includes(q) || (f.nombre_producto ?? '').toLocaleLowerCase().includes(q))
  }, [filas, busqueda])

  const ultima = Math.max(1, Math.ceil(visibles.length / porPagina))
  const actual = Math.min(pagina, ultima)
  const enPantalla = visibles.slice((actual - 1) * porPagina, actual * porPagina)
  const paginaLista: Pagina<Categoria> | undefined = ultima > 1
    ? { data: enPantalla, current_page: actual, last_page: ultima, total: visibles.length }
    : undefined

  return (
    <div role="tabpanel" id="panel-catalogo" aria-labelledby="pestana-categorias" className="catalogo-panel">
      <BarraCatalogo
        placeholder="Nombre o nombre del producto"
        ariaBuscar="Buscar categoría"
        titleBuscar="Busca por nombre o por nombre del producto"
        valor={busqueda}
        onCambio={setBusqueda}
        alta="Nueva categoría"
        onAlta={() => { setAviso(null); setDialogo({}) }}
      />
      {aviso && <AvisoPagina tono="ok" className="catalogo-aviso">{aviso}</AvisoPagina>}
      <TablaCatalogo cabecera={<><th>Nombre</th><th>Código universal</th><th>Nombre del producto</th><th className="col-accion">Acciones</th></>}>
        {cargando && <FilaVacia columnas={4}>Cargando categorías…</FilaVacia>}
        {!cargando && enPantalla.length === 0 && (
          <FilaVacia columnas={4}>{filas.length === 0 ? 'Todavía no hay categorías.' : `Ningún resultado para «${busqueda.trim()}».`}</FilaVacia>
        )}
        {enPantalla.map((c) => (
          <tr key={c.id}>
            <td data-etiqueta="Nombre"><strong className="nombre-fila">{c.nombre}</strong></td>
            <td data-etiqueta="Código universal">{c.admite_codigo_universal ? <span className="chip">Admite</span> : <span className="suave">No</span>}</td>
            <td data-etiqueta="Nombre del producto">{c.nombre_producto ? <span className="chip chip-producto">{c.nombre_producto}</span> : <span className="suave" aria-label="Sin nombre de producto">—</span>}</td>
            <td className="col-accion">
              <button type="button" className="accion" aria-label={`Editar ${c.nombre}`} onClick={() => { setAviso(null); setDialogo({ categoria: c }) }}>Editar</button>
            </td>
          </tr>
        ))}
      </TablaCatalogo>
      {paginaLista && <Paginacion pagina={paginaLista} onCambiar={(n) => setPaginaTexto(String(n))} />}
      {dialogo && (
        <DialogoCategoria
          key={dialogo.categoria?.id ?? 'nueva'}
          categoria={dialogo.categoria}
          textoCrear="Crear"
          onCreada={(c) => { setDialogo(null); setAviso(`Categoría ${c.nombre} creada.`) }}
          onGuardada={(c) => { setDialogo(null); setAviso(`Categoría ${c.nombre} actualizada.`) }}
          // Si ya existe, se abre su edición en lugar de crear otra.
          onUsar={(id) => { const existente = filas.find((f) => f.id === id); setDialogo(existente ? { categoria: existente } : null) }}
          textoUsar="Editar esa categoría"
          onCerrar={() => setDialogo(null)}
        />
      )}
    </div>
  )
}
