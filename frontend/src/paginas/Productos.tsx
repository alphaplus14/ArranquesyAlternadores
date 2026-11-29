import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { api, mensajeError } from '../api/cliente'
import { NOMBRE_CALIDAD, type ConExistencia, type ItemInventario, type OrdenInventario, type MetodoCaptura, type Referencia, type UniversalInventario } from '../api/tipos'
import { useAuth } from '../auth/AuthProvider'
import Icono from '../componentes/Icono'
import ErrorCarga from '../componentes/ErrorCarga'
import Paginacion from '../componentes/Paginacion'
import SelectorProveedor from '../componentes/SelectorProveedor'
import DialogoUniversal from '../componentes/DialogoUniversal'
import { formatoNumero } from '../componentes/numeros'
import Resumen from '../componentes/Resumen'
import { useCategorias } from '../hooks/useCatalogos'
import { useDebounce } from '../hooks/useDebounce'
import { useListaPaginada } from '../hooks/useListaPaginada'
import { useScanner } from '../hooks/useScanner'
import { useVentana } from '../hooks/useVentana'
import { useAncho } from '../hooks/useAncho'
import { useVerCostos } from '../hooks/useVerCostos'
import './consulta/costos.css'
import { POR_PAGINA, ALTO_FILA, ALTO_TARJETA, ALTO_PAR, modoDe, columnasDe, claveFila, idHija, ordenHijas, reducirMovimiento, comoLista, traerInventario, type Aviso, type Lectura, type Busqueda, type FilaVista } from './inventario/listado'
import { vacio, type Formulario } from './inventario/formulario'
import { CeldasReferencia } from './inventario/CeldasReferencia'
import { CeldasUniversal } from './inventario/CeldasUniversal'
import { FormularioReferencia } from './inventario/FormularioReferencia'


/**
 * RF-01: catálogo, paginado en el servidor. S-82: los códigos universales viven aquí: cada fila es un
 * universal (con su existencia = suma de sus referencias, RF-02, y una flecha que despliega sus
 * referencias en la misma tabla) o una referencia sin universal; una referencia con universal solo
 * aparece dentro de su grupo. Las filas desplegadas tienen el mismo alto, así la lista sigue
 * virtualizada. RF-12: el escáner localiza la unidad al momento (escaneado o digitado): si es de un
 * universal, el grupo se despliega y la referencia se resalta, sin sacar el foco del campo.
 */
export default function Productos() {
  const qc = useQueryClient()
  const { tieneRol, usuario } = useAuth()
  const esAdmin = tieneRol('admin')
  /** S-28: rol exacto (tieneRol también es verdadero para el admin). */
  const esMostrador = usuario?.rol === 'mostrador'
  const verCostos = useVerCostos()
  // S-26: admin y logística crean, editan y desactivan referencias; mostrador solo consulta.
  const puedeGestionar = tieneRol('logistica') // el admin pasa siempre
  const [params, setParams] = useSearchParams()
  /** S-82: /productos?universal=ID (enlaces viejos a /universales/:id) abre solo ese grupo, desplegado. */
  const universalParam = params.get('universal')
  const [verInactivas, setVerInactivas] = useState(false)
  /** Fila con la confirmación "¿Desactivar?" abierta, y el error del backend en una fila. */
  const [confirmando, setConfirmando] = useState<number | null>(null)
  const [errorFila, setErrorFila] = useState<{ id: number; texto: string } | null>(null)
  const [q, setQ] = useState('')
  const [proveedorId, setProveedorId] = useState('')
  // Orden, existencia, tipo y categoría viven en la URL (se conservan al volver). El mostrador no ordena por edición.
  const categoriaId = ((v) => (v && /^\d+$/.test(v) ? v : ''))(params.get('categoria'))
  const orden: OrdenInventario = !esMostrador && params.get('orden') === 'editados' ? 'editados' : 'codigo'
  const existencia = ((v) => (v === 'con' || v === 'sin' ? v : '') as ConExistencia | '')(params.get('existencia'))
  const tipoLista = ((v) => (v === 'universales' || v === 'sin_universal' ? v : '') as '' | 'universales' | 'sin_universal')(params.get('tipo'))
  const fijarFiltro = (cambios: Record<string, string>) => setParams((p) => {
    const n = new URLSearchParams(p)
    for (const [k, v] of Object.entries(cambios)) { if (v) n.set(k, v); else n.delete(k) }
    return n
  }, { replace: true })
  const categorias = useCategorias()
  /** Referencias que encontró el último escaneo (S-25: un código de barras puede estar en varios proveedores). */
  const [resaltadas, setResaltadas] = useState<number[]>([])
  /** S-82: universales resaltados (p. ej. al llegar por /universales/:id). */
  const [universalResaltado, setUniversalResaltado] = useState<number | null>(universalParam ? Number(universalParam) : null)
  /** S-82: universales desplegados (en el cliente; se limpia al cambiar de página o de filtros). */
  const [desplegados, setDesplegados] = useState<Set<number>>(() => new Set(universalParam ? [Number(universalParam)] : []))
  const [aviso, setAviso] = useState<Aviso | null>(null)
  const [lectura, setLectura] = useState<Lectura | null>(null)
  const [editando, setEditando] = useState<{ id: number | null; datos: Formulario } | null>(null)
  /** S-82: modal del universal (null = cerrada; 'nuevo' o el universal a editar). */
  const [universalEditando, setUniversalEditando] = useState<UniversalInventario | 'nuevo' | null>(null)
  const lectorRef = useRef<HTMLInputElement>(null)
  const termino = useDebounce(q.trim())

  const { filas: items, resultado, info, pagina, irA, cargando, error: errorCarga, reintentar } = useListaPaginada<ItemInventario>({
    clave: ['inventario', termino, proveedorId, verInactivas, universalParam, orden, existencia, tipoLista, categoriaId],
    filtros: [q, proveedorId, verInactivas, universalParam, orden, existencia, tipoLista, categoriaId],
    prefetch: true,
    porPagina: { defecto: POR_PAGINA }, // S-70
    traer: (n, porPagina) => traerInventario({
      q: termino || undefined,
      proveedor_id: proveedorId || undefined,
      categoria_id: categoriaId || undefined,
      orden: orden === 'editados' ? 'editados' : undefined,
      con_existencia: existencia || undefined,
      tipo: tipoLista || undefined,
      // S-26: inactivas=1 las INCLUYE junto con las activas (solo admin y logística).
      inactivas: verInactivas ? 1 : undefined,
      universal_id: universalParam ?? undefined,
      page: n,
      por_pagina: porPagina,
    }),
  })

  // S-82: al llegar otra página o filtro se pliega todo y se despliegan solos los grupos con
  // coincidencias de la búsqueda, el del enlace o el que contiene una referencia resaltada.
  const claveLista = JSON.stringify([termino, proveedorId, verInactivas, universalParam, orden, existencia, tipoLista, categoriaId, pagina])
  const claveAnterior = useRef(claveLista)
  useEffect(() => {
    const cambio = claveAnterior.current !== claveLista
    claveAnterior.current = claveLista
    const automaticos = items.filter((i): i is UniversalInventario => i.tipo === 'universal' && (
      i.coincidencias.length > 0
      || String(i.id) === universalParam
      || i.referencias.some((r) => resaltadas.includes(r.id))
    )).map((u) => u.id)
    setDesplegados((antes) => {
      const base = cambio ? new Set<number>() : new Set(antes)
      automaticos.forEach((id) => base.add(id))
      return base.size === antes.size && [...base].every((id) => antes.has(id)) ? antes : base
    })
  }, [items, claveLista, universalParam, resaltadas])

  /** Lista plana de lo visible: cada universal desplegado inserta sus referencias debajo. */
  const filas = useMemo<FilaVista[]>(() => items.flatMap((i): FilaVista[] => {
    if (i.tipo === 'referencia') return [{ clase: 'referencia', r: i }]
    const grupo: FilaVista[] = [{ clase: 'universal', u: i }]
    if (desplegados.has(i.id)) {
      const hijas = [...i.referencias].sort(ordenHijas)
      hijas.forEach((r, k) => grupo.push({ clase: 'hija', r, u: i, ultima: k === hijas.length - 1 }))
    }
    return grupo
  }), [items, desplegados])

  const agotadosPagina = items.filter((i) => (i.tipo === 'universal' ? i.existencia_total : i.existencia) === 0).length
  const universalesPagina = items.filter((i): i is UniversalInventario => i.tipo === 'universal')
  const todosDesplegados = universalesPagina.length > 0 && universalesPagina.every((u) => desplegados.has(u.id))
  const desplegarTodos = () => setDesplegados(todosDesplegados ? new Set() : new Set(universalesPagina.map((u) => u.id)))
  /** S-82 (ajuste): universal recién desplegado a mano; se lleva a la vista con sus hijas. */
  const verAlDesplegar = useRef<number | null>(null)
  const tarjeta = useAncho<HTMLElement>()
  const modo = modoDe(tarjeta.ancho)
  // Lista virtualizada de alto fijo: cada par que se agrega o se quita cambia el alto de la tarjeta.
  const alto = modo === 'tarjetas'
    ? (puedeGestionar ? ALTO_TARJETA.conAcciones : ALTO_TARJETA.otro) + (verCostos.ultimo ? ALTO_PAR : 0)
    : ALTO_FILA
  const ventana = useVentana(filas, alto)

  // RF-02, S-82: la fila que está justo bajo la cabecera; si es una referencia de un universal desplegado, ese
  // universal se fija arriba (solo en tabla: en tarjetas cada una mide demasiado).
  const filaTope = filas[Math.floor(ventana.scrollTop / alto)]
  const universalFijo = modo !== 'tarjetas' && filaTope?.clase === 'hija' ? filaTope.u : null
  const scroller = ventana.ref
  const sincronizar = ventana.sincronizar
  useEffect(() => {
    const el = scroller.current
    if (!el) return
    el.scrollTop = 0
    sincronizar()
  }, [pagina, termino, orden, existencia, tipoLista, categoriaId, scroller, sincronizar])
  useEffect(() => {
    const el = scroller.current
    if (!el || (resaltadas.length === 0 && universalResaltado === null)) return
    const indice = filas.findIndex((f) => (f.clase === 'universal' ? f.u.id === universalResaltado : resaltadas.includes(f.r.id)))
    if (indice < 0) return
    el.scrollTop = indice * alto
    sincronizar()
  }, [resaltadas, universalResaltado, filas, alto, scroller, sincronizar])

  const alternar = (u: UniversalInventario) => {
    if (!desplegados.has(u.id)) verAlDesplegar.current = u.id
    setDesplegados((antes) => {
      const nuevo = new Set(antes)
      if (nuevo.has(u.id)) nuevo.delete(u.id)
      else nuevo.add(u.id)
      return nuevo
    })
  }
  // S-82 (ajuste): si las hijas del grupo recién desplegado quedan fuera de la tabla, se desplaza lo
  // mínimo para verlas (o deja el universal arriba si no caben). Se calcula con la ventana virtual
  // (índice × alto), no con scrollIntoView: las filas pueden no estar montadas.
  useEffect(() => {
    const uid = verAlDesplegar.current
    const el = scroller.current
    if (uid === null || !el) return
    verAlDesplegar.current = null
    const indice = filas.findIndex((f) => f.clase === 'universal' && f.u.id === uid)
    if (indice < 0) return
    const hijas = filas.filter((f) => f.clase === 'hija' && f.u.id === uid).length
    const cabeza = (el.querySelector('.tabla-cabeza') as HTMLElement | null)?.offsetHeight ?? 0
    const visible = el.clientHeight - cabeza
    const arriba = indice * alto
    const abajo = (indice + 1 + hijas) * alto
    if (arriba >= el.scrollTop && abajo <= el.scrollTop + visible) return
    const destino = abajo - arriba > visible ? arriba : Math.min(arriba, Math.max(el.scrollTop, abajo - visible))
    el.scrollTo({ top: destino, behavior: reducirMovimiento() ? 'auto' : 'smooth' })
  }, [filas, alto, scroller])
  /** Esc con el foco en un grupo desplegado lo pliega y deja el foco en su flecha. */
  const plegarConEsc = (e: KeyboardEvent<HTMLDivElement>, u: UniversalInventario) => {
    if (e.key !== 'Escape' || !desplegados.has(u.id) || confirmando !== null) return
    e.preventDefault()
    e.stopPropagation()
    alternar(u)
    setTimeout(() => document.getElementById(`flecha-${u.id}`)?.focus(), 0)
  }

  const localizar = useMutation({
    mutationFn: async ({ codigo, metodo }: { codigo: string; metodo: MetodoCaptura }) => {
      const { data } = await api.get<Busqueda>('/buscar', { params: { q: codigo } })
      return { data, codigo, metodo }
    },
    onSuccess: ({ data, codigo, metodo }) => {
      const lista = comoLista(data.referencias)
      // Primero la que coincide exacto (referencia o código de barras, S-25); si no, la primera.
      const referencia = data.unidad?.referencia ?? lista.find((r) => r.codigo_fabricante === codigo || r.codigo_referencia.toUpperCase() === codigo.toUpperCase()) ?? lista[0]
      if (!referencia) {
        setResaltadas([])
        lectorRef.current?.select()
        setLectura({ codigo, metodo, titulo: 'Sin coincidencia', detalle: 'No está en el catálogo' })
        setAviso({ tipo: 'error', texto: `Sin resultados para ${codigo}.` })
        return
      }
      // S-25: si el código es un código de barras, puede estar en referencias de varios proveedores:
      // se filtra por el código leído (la búsqueda lo encuentra en todos) y se resaltan todas.
      // S-82: si la referencia es de un universal, el listado trae su grupo y lo despliega solo.
      const porBarras = data.unidad ? [] : lista.filter((r) => r.codigo_fabricante === codigo || r.codigo_referencia.toUpperCase() === codigo.toUpperCase())
      const ids = porBarras.length > 1 ? porBarras.map((r) => r.id) : [referencia.id]
      const filtro = porBarras.length > 1 || referencia.codigo_fabricante === codigo ? codigo : referencia.codigo_referencia
      // Los demás filtros podrían ocultar lo encontrado: el escaneo los limpia.
      fijarFiltro({ existencia: '', tipo: '', categoria: '', universal: '', orden: '' })
      setProveedorId('')
      setResaltadas(ids)
      setUniversalResaltado(null)
      setQ(filtro)
      irA(1)
      // Queda en el campo el código encontrado, seleccionado: el próximo escaneo lo reemplaza.
      if (lectorRef.current) {
        lectorRef.current.value = filtro
        lectorRef.current.select()
      }
      // RF-21: una unidad vendida o retirada no está en inventario; se avisa con su estado.
      const fuera = data.unidad?.estado === 'vendida' ? 'Unidad vendida' : data.unidad?.estado === 'retirada' ? 'Unidad retirada del inventario' : null
      const leido = data.unidad?.codigo_barras ?? codigo
      // S-23: sin marca; el proveedor y la calidad distinguen la referencia.
      const calidad = referencia.calidad ? NOMBRE_CALIDAD[referencia.calidad] : null
      const origen = [referencia.proveedor?.nombre, calidad].filter(Boolean).join(' · ')
      setLectura({
        codigo: leido,
        metodo,
        titulo: referencia.codigo_referencia,
        detalle: fuera ?? `${origen ? `${origen} · ` : ''}existencia ${referencia.existencia}`,
      })
      // El código leído no se repite si es el mismo de la referencia (p. ej. el de la caja).
      const que = leido.toUpperCase() === referencia.codigo_referencia.toUpperCase() ? leido : `${leido} → ${referencia.codigo_referencia}`
      const universal = referencia.codigo_universal ? `universal ${referencia.codigo_universal.codigo}` : null
      const partes = [que, referencia.descripcion, referencia.proveedor?.nombre, calidad, universal, `existencia ${referencia.existencia}`]
      setAviso({
        tipo: fuera ? 'atencion' : 'ok',
        texto: `${fuera ? `${fuera} · ` : ''}${metodo === 'escaneado' ? 'Escaneado' : 'Digitado'} · ${partes.filter(Boolean).join(' · ')}${ids.length > 1 ? ` · y ${ids.length - 1} más con otro proveedor` : ''}`,
      })
    },
    onError: (e) => {
      setAviso({ tipo: 'error', texto: mensajeError(e) })
    },
  })

  const onCodigo = useCallback((codigo: string, metodo: MetodoCaptura) => {
    localizar.mutate({ codigo, metodo })
  }, [localizar])
  const scanner = useScanner(onCodigo)

  /** Limpia el campo único: sin filtro ni resaltado, listado completo y foco en el campo. */
  const quitarFiltro = () => {
    if (lectorRef.current) lectorRef.current.value = ''
    scanner.reiniciar()
    setQ('')
    fijarFiltro({ categoria: '', existencia: '', tipo: '', orden: '' })
    setResaltadas([])
    setUniversalResaltado(null)
    irA(1)
    lectorRef.current?.focus()
  }
  const quitarUniversalParam = () => {
    setParams((p) => { const n = new URLSearchParams(p); n.delete('universal'); return n })
    setUniversalResaltado(null)
  }

  const editar = (r: Referencia) => setEditando({
    id: r.id,
    datos: {
      codigo_referencia: r.codigo_referencia,
      codigo_fabricante: r.codigo_fabricante ?? '',
      calidad: r.calidad ?? '',
      proveedor_id: String(r.proveedor_id),
      categoria_id: String(r.categoria_id),
      codigo_universal_id: r.codigo_universal_id ? String(r.codigo_universal_id) : '',
      descripcion: r.descripcion,
      precio_venta: formatoNumero(r.precio_venta), // S-67: se edita con separador de miles
      stock_minimo: r.stock_minimo == null ? '' : String(r.stock_minimo),
    },
  })

  // Acciones visibles: Editar + Desactivar/Reactivar (gestión) y Historial (solo admin: Auditoría es del admin).
  const botonesAcciones = puedeGestionar ? (esAdmin ? 3 : 2) : 0
  const columnas = columnasDe(modo, botonesAcciones, verCostos.ultimo)

  const enfocarCampo = () => setTimeout(() => lectorRef.current?.focus(), 0)
  const refrescarLista = () => {
    qc.invalidateQueries({ queryKey: ['inventario'] })
    qc.invalidateQueries({ queryKey: ['referencias'] })
  }
  const cambiarEstado = useMutation({
    mutationFn: async ({ r, accion }: { r: Referencia; accion: 'desactivar' | 'reactivar' }) =>
      (await api.post<Referencia>(`/referencias/${r.id}/${accion}`)).data,
    onSuccess: (_, { r, accion }) => {
      setConfirmando(null)
      setErrorFila(null)
      setAviso({ tipo: 'ok', texto: `${r.codigo_referencia} ${accion === 'desactivar' ? 'quedó inactiva' : 'quedó activa de nuevo'}.` })
      refrescarLista()
      enfocarCampo()
    },
    onError: (e, { r }) => { setConfirmando(null); setErrorFila({ id: r.id, texto: mensajeError(e) }) },
  })
  const completa = modo === 'completa'



  return (
    <div className="pagina-tabla-fija">
      <div className="pagina-encabezado">
        <h1>Inventario</h1>
        <p>El catálogo llega por páginas. Los códigos universales agrupan sus referencias: la existencia es la suma. El escáner localiza la unidad en el momento.</p>
      </div>

      <Resumen
        clave="productos-resumen"
        compacto={(
          <>
            <span>
              <strong>{info ? info.total.toLocaleString('es-CO') : '—'}</strong> {info?.total === 1 ? 'resultado' : 'resultados'}
              {universalesPagina.length > 0 && <> · <strong>{universalesPagina.length}</strong> {universalesPagina.length === 1 ? 'universal' : 'universales'}</>}
            </span>
            <span>Pág. <strong>{info ? `${info.actual}/${info.ultima}` : '—'}</strong></span>
            <span className={resultado && agotadosPagina > 0 ? 'resumen-agotados' : ''}>
              <strong>{resultado ? agotadosPagina : '—'}</strong> agotados
            </span>
            <span>Lectura <strong>{lectura?.titulo ?? '—'}</strong></span>
          </>
        )}
      >
            <article className="medida">
              <div>
                <span className="medida-etiqueta">Registros</span>
                <strong className="medida-numero">{info ? info.total.toLocaleString('es-CO') : '—'}</strong>
              </div>
              <span className="medida-icono azul"><Icono nombre="caja" /></span>
            </article>
            <article className="medida">
              <div>
                <span className="medida-etiqueta">Página</span>
                <strong className="medida-numero">{info ? `${info.actual} / ${info.ultima}` : '—'}</strong>
              </div>
              <span className="medida-icono amarillo"><Icono nombre="catalogo" /></span>
            </article>
            <article className="medida">
              <div>
                <span className="medida-etiqueta">Agotados en esta página</span>
                <strong className="medida-numero">{resultado ? agotadosPagina : '—'}</strong>
              </div>
              <span className="medida-icono rojo"><Icono nombre="agotados" /></span>
            </article>
            <article className="medida">
              <div>
                <span className="medida-etiqueta">Última lectura</span>
                <strong className="medida-numero medida-codigo">{lectura?.titulo ?? '—'}</strong>
                <span className="medida-pie">{lectura ? `${lectura.codigo} · ${lectura.metodo}` : 'Esperando un código'}</span>
              </div>
              <span className="medida-icono verde"><Icono nombre="etiqueta" /></span>
            </article>
      </Resumen>

      <section ref={tarjeta.ref} className={`tarjeta-pagina tarjeta-tabla listado-${modo}`} style={{ ['--cols' as string]: columnas }}>
        <div className="fila-titulo">
          <h2>Listado</h2>
          {universalesPagina.length > 0 && (
            <button type="button" className="enlace desplegar-todos" aria-pressed={todosDesplegados} onClick={desplegarTodos}>
              {todosDesplegados ? 'Plegar todos' : 'Desplegar todos'}
            </button>
          )}
        </div>

        <div className="barra-busqueda">
          <div className="campo-unico">
            <Icono nombre="buscar" />
            <input
              ref={lectorRef}
              className="escaner"
              placeholder="Escanee o busque por código, código universal o descripción"
              onInput={(e) => { setQ(e.currentTarget.value); setResaltadas([]); setUniversalResaltado(null); setAviso(null); setErrorFila(null) }}
              onKeyDown={(e) => {
                // Esc con texto limpia el campo, el filtro y el resaltado.
                if (e.key === 'Escape' && e.currentTarget.value !== '') { e.preventDefault(); quitarFiltro(); return }
                scanner.onKeyDown(e)
              }}
              onPaste={scanner.onPaste}
              autoFocus
              autoComplete="off"
              aria-label="Escanear o buscar productos"
            />
            {q && (
              <button type="button" className="busca-limpiar" aria-label="Limpiar la búsqueda" title="Limpiar (Esc)" onClick={quitarFiltro}>
                <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden><path d="M6 6l12 12M18 6L6 18" /></svg>
              </button>
            )}
          </div>
          <div className="controles-listado">
            {!esMostrador && (
              <select className="filtro" aria-label="Orden" value={orden} onChange={(e) => fijarFiltro({ orden: e.target.value === 'editados' ? 'editados' : '' })}>
                <option value="codigo">Orden: Código</option>
                <option value="editados">Orden: Más recientemente editados</option>
              </select>
            )}
            <select className="filtro" aria-label="Existencia" value={existencia} onChange={(e) => fijarFiltro({ existencia: e.target.value })}>
              <option value="">Con y sin existencia</option>
              <option value="con">Con existencia</option>
              <option value="sin">Sin existencia</option>
            </select>
            <select className="filtro" aria-label="Tipo" value={tipoLista} onChange={(e) => fijarFiltro({ tipo: e.target.value })}>
              <option value="">Todos los tipos</option>
              <option value="universales">Códigos universales</option>
              <option value="sin_universal">Sin universal</option>
            </select>
            <select className="filtro" aria-label="Categoría" value={categoriaId} onChange={(e) => fijarFiltro({ categoria: e.target.value })}>
              <option value="">Todas las categorías</option>
              {categoriaId && !(categorias.data ?? []).some((c) => String(c.id) === categoriaId) && <option value={categoriaId}>Categoría #{categoriaId}</option>}
              {(categorias.data ?? []).map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
            </select>
            <SelectorProveedor className="filtro" aria-label="Proveedor" value={proveedorId} onChange={setProveedorId} opcionTodos="Todos los proveedores" />
            {puedeGestionar && (
              <>
                <label className="check ver-inactivas">
                  <input type="checkbox" checked={verInactivas} onChange={(e) => setVerInactivas(e.target.checked)} /> Ver inactivas
                </label>
                <button type="button" className="secundario" onClick={() => setUniversalEditando('nuevo')}>Nuevo universal</button>
                <button type="button" className="primario" onClick={() => setEditando({ id: null, datos: vacio })}>Nueva referencia</button>
              </>
            )}
          </div>
        </div>
        {universalParam && (
          <div className="aviso info" role="status">
            Mostrando un código universal.{' '}
            <button type="button" className="enlace" onClick={quitarUniversalParam}>Ver todo el inventario</button>
          </div>
        )}
        {aviso && <div className={`aviso ${aviso.tipo}`} role="status">{aviso.texto}</div>}

        <div className="tabla-contenedor">
        <div className={`tabla-scroll tabla-viva llena${cargando ? ' actualizando' : ''}`} role="table" aria-label="Productos" aria-rowcount={info?.total} ref={ventana.ref} onScroll={ventana.onScroll}>
          <div role="row" className="tabla-rejilla tabla-cabeza">
            <div role="columnheader">Referencia</div>
            <div role="columnheader">Descripción</div>
            <div role="columnheader">Proveedor</div>
            {completa && <div role="columnheader">Categoría</div>}
            <div role="columnheader" className="col-numero" title="Precio de venta con IVA incluido">Precio (IVA incl.)</div>
            {verCostos.ultimo && <div role="columnheader" className="col-numero" title="Último costo de compra, sin IVA">Costo</div>}
            <div role="columnheader" className="col-numero">Existencia</div>
            {puedeGestionar && <div role="columnheader" className="col-acciones">Acciones</div>}
          </div>
          {universalFijo && (
            // RF-02, S-82: el universal desplegado queda fijo arriba (bajo la cabecera) mientras se recorren sus
            // referencias. Es una copia visual de su fila: sin botones ni ids, fuera del lector de pantalla.
            <div className="universal-fijo" style={{ height: alto, marginBottom: -alto }} aria-hidden onClick={() => alternar(universalFijo)}>
              <div className="tabla-rejilla tabla-fila fila-universal desplegada" style={{ height: alto }}>
                {<CeldasUniversal u={universalFijo} fijo desplegado={desplegados.has(universalFijo.id)} modo={modo} verCostos={verCostos} esAdmin={esAdmin} esMostrador={esMostrador} puedeGestionar={puedeGestionar} onAlternar={alternar} onEditarUniversal={setUniversalEditando} />}
              </div>
            </div>
          )}
          <div>
            {errorCarga && <ErrorCarga texto="No se pudo cargar el inventario." onReintentar={reintentar} />}
            {filas.length === 0 && !cargando && !errorCarga && <div className="vacio">Sin productos para esta búsqueda.</div>}
            {filas.length > 0 && (
              <div style={{ height: ventana.altoTotal }}>
                <div style={{ transform: `translateY(${ventana.desplazamiento}px)` }}>
                  {ventana.visibles.map((f) => {
                    if (f.clase === 'universal') {
                      const u = f.u
                      return (
                        <div
                          role="row"
                          key={claveFila(f)}
                          className={`tabla-rejilla tabla-fila fila-universal${desplegados.has(u.id) ? ' desplegada' : ''}${universalResaltado === u.id ? ' resaltada' : ''}`}
                          style={{ height: alto }}
                          onClick={(e) => { if (!(e.target as HTMLElement).closest('button, a, input, select')) alternar(u) }}
                          onKeyDown={(e) => plegarConEsc(e, u)}
                        >
                          <CeldasUniversal u={u} desplegado={desplegados.has(u.id)} modo={modo} verCostos={verCostos} esAdmin={esAdmin} esMostrador={esMostrador} puedeGestionar={puedeGestionar} onAlternar={alternar} onEditarUniversal={setUniversalEditando} />
                        </div>
                      )
                    }
                    const r = f.r
                    const hija = f.clase === 'hija'
                    return (
                      <div
                        role="row"
                        key={claveFila(f)}
                        id={hija ? idHija(f.u.id, r.id) : undefined}
                        className={`tabla-rejilla tabla-fila${hija ? ` fila-hija${f.ultima ? ' ultima' : ''}${r.activo !== false && r.existencia === 0 ? ' agotada' : ''}` : ''}${resaltadas.includes(r.id) ? ' resaltada' : ''}${r.activo === false ? ' inactiva' : ''}`}
                        style={{ height: alto }}
                        onKeyDown={hija ? (e) => plegarConEsc(e, f.u) : undefined}
                      >
                        <CeldasReferencia
                          r={r}
                          modo={modo}
                          verCostos={verCostos}
                          esAdmin={esAdmin}
                          esMostrador={esMostrador}
                          puedeGestionar={puedeGestionar}
                          confirmando={confirmando}
                          errorFila={errorFila}
                          cambiandoEstado={cambiarEstado.isPending}
                          onEditar={editar}
                          onCambiarEstado={(ref, accion) => cambiarEstado.mutate({ r: ref, accion })}
                          onPedirDesactivar={(id) => { setErrorFila(null); setConfirmando(id) }}
                          onCancelarDesactivar={() => { setConfirmando(null); enfocarCampo() }}
                          onCerrarError={() => { setErrorFila(null); enfocarCampo() }}
                        />
                      </div>
                    )
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
        </div>
        <Paginacion pagina={resultado} onCambiar={(n) => { irA(n); setResaltadas([]) }} />
      </section>

      {editando && (
        <FormularioReferencia
          id={editando.id}
          inicial={editando.datos}
          onListo={(guardada) => {
            setEditando(null)
            refrescarLista()
            // S-82: con universal, su grupo queda desplegado y la referencia resaltada.
            if (guardada?.codigo_universal_id) {
              const uid = guardada.codigo_universal_id
              setDesplegados((antes) => new Set(antes).add(uid))
              setResaltadas([guardada.id])
            }
            enfocarCampo()
          }}
          onCerrar={() => { setEditando(null); enfocarCampo() }}
        />
      )}
      {universalEditando && (
        <DialogoUniversal
          universal={universalEditando === 'nuevo' ? null : universalEditando}
          esAdmin={esAdmin}
          onGuardado={(id) => {
            setUniversalEditando(null)
            setDesplegados((antes) => new Set(antes).add(id))
            setUniversalResaltado(id)
            setAviso({ tipo: 'ok', texto: 'Código universal guardado.' })
            enfocarCampo()
          }}
          onEliminado={() => { setUniversalEditando(null); setAviso({ tipo: 'ok', texto: 'Código universal eliminado.' }); enfocarCampo() }}
          onCerrar={() => { setUniversalEditando(null); enfocarCampo() }}
        />
      )}
    </div>
  )
}
