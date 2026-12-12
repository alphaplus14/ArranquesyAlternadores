import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api, mensajeError } from '../api/cliente'
import { NOMBRE_CALIDAD, type ItemInventario, type MetodoCaptura, type Referencia, type UniversalInventario } from '../api/tipos'
import { useAuth } from '../auth/AuthProvider'
import Icono from '../componentes/Icono'
import ErrorCarga from '../componentes/ErrorCarga'
import Paginacion from '../componentes/Paginacion'
import SelectorProveedor from '../componentes/SelectorProveedor'
import FiltroCategoria from '../componentes/FiltroCategoria'
import DialogoUniversal from '../componentes/DialogoUniversal'
import Resumen from '../componentes/Resumen'
import { TituloOculto } from '../componentes/TituloOculto'
import BotonRegresar from '../componentes/BotonRegresar'
import { AvisoPagina } from '../componentes/AvisoPagina'
import { Alerta } from '../componentes/CentroAlertas'
import { useDebounce } from '../hooks/useDebounce'
import { useListaPaginada } from '../hooks/useListaPaginada'
import { usePaginaUrl } from '../hooks/usePaginaUrl'
import { useScanner } from '../hooks/useScanner'
import { useVentana } from '../hooks/useVentana'
import { useAncho } from '../hooks/useAncho'
import { useVerCostos } from '../hooks/useVerCostos'
import { RUTA_AJUSTES, rutaInicio } from '../rutas'
import './consulta/costos.css'
import { AVISO_OK_MS, POR_PAGINA, ALTO_CABEZA, ALTO_FILA, ALTO_TARJETA, ALTO_PAR, modoDe, columnasDe, claveFila, idHija, ordenHijas, reducirMovimiento, comoLista, traerInventario, traerResumenInventario, type Aviso, type Lectura, type Busqueda, type FilaVista } from './inventario/listado'
import { formularioDe, vacio, type Formulario } from './inventario/formulario'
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
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  /** S-82: /productos?universal=ID (enlaces viejos a /universales/:id) abre solo ese grupo, desplegado. */
  const universalParam = params.get('universal')
  /** Fila con la confirmación "¿Desactivar?" abierta, y el error del backend en una fila. */
  const [confirmando, setConfirmando] = useState<number | null>(null)
  const [errorFila, setErrorFila] = useState<{ id: number; texto: string } | null>(null)
  // S-124: proveedor e «Inactivos» viven en la URL (se conservan al abrir un detalle y volver); el mostrador nunca ve inactivas.
  const proveedorId = params.get('proveedor') ?? ''
  const verInactivas = tieneRol('logistica') && params.get('inactivos') === '1'
  /** El texto de búsqueda se escribe sin demora y se guarda en la URL (`?q=`) con el mismo retardo que la consulta. */
  const [q, setQ] = useState(() => params.get('q') ?? '')
  // La categoría vive en la URL (se conserva al volver). La lista siempre va por código y sin filtrar por existencia ni por tipo
  // (RF-12, S-91: se quitaron esos tres selectores); un ?orden=, ?existencia= o ?tipo= viejo se ignora.
  const categoriaId = ((v) => (v && /^\d+$/.test(v) ? v : ''))(params.get('categoria'))
  const fijarFiltro = (cambios: Record<string, string>) => setParams((p) => {
    const n = new URLSearchParams(p)
    for (const [k, v] of Object.entries(cambios)) { if (v) n.set(k, v); else n.delete(k) }
    n.delete('pagina') // S-124: otro filtro, otra lista: vuelve a la página 1 en la misma escritura
    return n
  }, { replace: true })
  const setProveedorId = (v: string) => fijarFiltro({ proveedor: v })
  const setVerInactivas = (v: boolean) => fijarFiltro({ inactivos: v ? '1' : '' })
  /** Referencias que encontró el último escaneo (S-25: un código de barras puede estar en varios proveedores). */
  const [resaltadas, setResaltadas] = useState<number[]>([])
  /** S-82: universales resaltados (p. ej. al llegar por /universales/:id). */
  const [universalResaltado, setUniversalResaltado] = useState<number | null>(universalParam ? Number(universalParam) : null)
  /** S-82: universales desplegados (en el cliente; se limpia al cambiar de página o de filtros). */
  const [desplegados, setDesplegados] = useState<Set<number>>(() => new Set(universalParam ? [Number(universalParam)] : []))
  const [aviso, setAviso] = useState<Aviso | null>(null)
  // S-158: el resultado va al centro de alertas. S-128: solo el «ok» se va solo (5 s); el error y la atención siguen hasta
  // la siguiente lectura, que los reemplaza. Cada aviso nuevo es otro objeto y vuelve a montar la alerta aunque
  // repita el texto: se ve, se anuncia y reinicia su cuenta otra vez.
  const serieAviso = useRef(0)
  const claveAviso = useMemo(() => (aviso ? ++serieAviso.current : 0), [aviso])
  const [lectura, setLectura] = useState<Lectura | null>(null)
  const [editando, setEditando] = useState<{ id: number | null; datos: Formulario } | null>(null)
  /** S-82: modal del universal (null = cerrada; 'nuevo' o el universal a editar). */
  const [universalEditando, setUniversalEditando] = useState<UniversalInventario | 'nuevo' | null>(null)
  const lectorRef = useRef<HTMLInputElement>(null)
  const termino = useDebounce(q.trim())
  // S-124: la búsqueda (ya con su retardo) pasa a la URL; la página la reinicia useListaPaginada al cambiar los filtros.
  const qEnUrl = params.get('q') ?? ''
  useEffect(() => {
    if (qEnUrl === termino) return // sin escribir la URL otra vez (evita un ciclo con la navegación)
    setParams((p) => {
      const n = new URLSearchParams(p)
      if (termino) n.set('q', termino)
      else n.delete('q')
      return n
    }, { replace: true })
    // Solo cuando cambia el texto ya retardado; lo que haya en la URL en ese momento es lo que se compara.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [termino])
  /** Filtros que van al servidor, los mismos para la lista y para su resumen (S-121). */
  const filtrosApi = {
    q: termino || undefined,
    proveedor_id: proveedorId || undefined,
    categoria_id: categoriaId || undefined,
    // S-26: inactivas=1 las INCLUYE junto con las activas (solo admin y logística).
    inactivas: verInactivas ? 1 : undefined,
    universal_id: universalParam ?? undefined,
  }

  const paginaUrl = usePaginaUrl()
  const { filas: items, resultado, info, pagina, irA, cargando, error: errorCarga, reintentar } = useListaPaginada<ItemInventario>({
    clave: ['inventario', termino, proveedorId, verInactivas, universalParam, categoriaId],
    filtros: [q, proveedorId, verInactivas, universalParam, categoriaId],
    prefetch: true,
    paginaUrl, // S-124
    porPagina: { defecto: POR_PAGINA }, // S-70
    traer: (n, porPagina) => traerInventario({ ...filtrosApi, page: n, por_pagina: porPagina }),
  })
  // S-121: unidades y agotados de toda la lista filtrada; se pide en paralelo a la lista, con los mismos filtros. Su clave
  // empieza por 'inventario': donde se invalida el inventario, el resumen también; y al volver a la pantalla se vuelve a pedir.
  const resumen = useQuery({
    queryKey: ['inventario', 'resumen', termino, proveedorId, verInactivas, universalParam, categoriaId],
    queryFn: () => traerResumenInventario(filtrosApi),
    refetchOnMount: 'always',
  })
  // Solo cuenta si llegó con su forma (si falla o llega otra cosa, la barra muestra «—»).
  const resumenListo = typeof resumen.data?.unidades === 'number' ? resumen.data : undefined

  // S-82: al llegar otra página o filtro se pliega todo y se despliegan solos los grupos con
  // coincidencias de la búsqueda, el del enlace o el que contiene una referencia resaltada.
  const claveLista = JSON.stringify([termino, proveedorId, verInactivas, universalParam, categoriaId, pagina])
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
  const filas = useMemo<FilaVista[]>(() => items.flatMap((i, n): FilaVista[] => {
    // S-182: la cebra sale de la posición real en la lista, no de la fila que la ventana virtual recicla.
    if (i.tipo === 'referencia') return [{ clase: 'referencia', r: i, par: n % 2 === 1 }]
    const grupo: FilaVista[] = [{ clase: 'universal', u: i }]
    if (desplegados.has(i.id)) {
      const hijas = [...i.referencias].sort(ordenHijas)
      hijas.forEach((r, k) => grupo.push({ clase: 'hija', r, u: i, ultima: k === hijas.length - 1, par: k % 2 === 1 }))
    }
    return grupo
  }), [items, desplegados])

  const universalesPagina = items.filter((i): i is UniversalInventario => i.tipo === 'universal')
  /** S-82 (ajuste): universal recién desplegado a mano; se lleva a la vista con sus hijas. */
  const verAlDesplegar = useRef<number | null>(null)
  const tarjeta = useAncho<HTMLElement>()
  const modo = modoDe(tarjeta.ancho)
  // Lista virtualizada de alto fijo: cada par que se agrega o se quita cambia el alto de la tarjeta.
  // H-10: el alto de la tarjeta sigue la preferencia «Tamaño de letra» (la raíz mide 15 px × escala), así el texto no se corta.
  const escalaLetra = typeof document === 'undefined' ? 1 : (parseFloat(getComputedStyle(document.documentElement).fontSize) / 15 || 1)
  const alto = modo === 'tarjetas'
    ? Math.round(((puedeGestionar ? ALTO_TARJETA.conAcciones : ALTO_TARJETA.otro) + (verCostos.ultimo ? ALTO_PAR : 0)) * Math.max(1, escalaLetra))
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
  }, [pagina, termino, categoriaId, scroller, sincronizar])
  useEffect(() => {
    const el = scroller.current
    if (!el || (resaltadas.length === 0 && universalResaltado === null)) return
    const indice = filas.findIndex((f) => (f.clase === 'universal' ? f.u.id === universalResaltado : resaltadas.includes(f.r.id)))
    if (indice < 0) return
    // Si es una hija, el universal fijo ocupa la primera fila visible: se deja una fila de aire arriba.
    const bajoFijo = modo !== 'tarjetas' && filas[indice].clase === 'hija'
    el.scrollTop = (bajoFijo ? indice - 1 : indice) * alto
    sincronizar()
  }, [resaltadas, universalResaltado, filas, alto, modo, scroller, sincronizar])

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
      fijarFiltro({ categoria: '', universal: '', proveedor: '' })
      setResaltadas(ids)
      setUniversalResaltado(null)
      setQ(filtro)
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
    fijarFiltro({ categoria: '', q: '' }) // la búsqueda sale de la URL en la misma escritura (sin pisar la categoría)
    setResaltadas([])
    setUniversalResaltado(null)
    lectorRef.current?.focus()
  }
  const quitarUniversalParam = () => {
    setParams((p) => { const n = new URLSearchParams(p); n.delete('universal'); return n })
    setUniversalResaltado(null)
  }

  const editar = (r: Referencia) => setEditando({ id: r.id, datos: formularioDe(r) })

  // Acciones visibles: Editar + Desactivar/Reactivar (gestión) y Historial (solo admin: Auditoría es del admin).
  const botonesAcciones = puedeGestionar ? (esAdmin ? 4 : 3) : 0
  // El historial por producto es de logística y admin (S-87); el mostrador recibe 403 y no tiene este atajo.
  const verMovimientos = puedeGestionar && !esMostrador
  const irAMovimientos = (parametros: Record<string, string>) => navigate(`${RUTA_AJUSTES}?${new URLSearchParams({ p: 'producto', desde: '', hasta: '', ...parametros })}`)
  const movimientosDeReferencia = verMovimientos ? (r: Referencia) => irAMovimientos({ referencia: String(r.id), producto: r.codigo_referencia }) : undefined
  const movimientosDeUniversal = verMovimientos ? (u: UniversalInventario) => irAMovimientos({ universal: String(u.id), producto: `Universal ${u.codigo}` }) : undefined
  /** Doble clic en la fila: nunca sobre botones, enlaces ni campos. */
  const dobleClic = (abrir: (() => void) | undefined) => abrir ? (e: MouseEvent<HTMLElement>) => { if (!(e.target as HTMLElement).closest('button, a, input, select')) abrir() } : undefined
  /** Un doble clic no selecciona el texto de la fila (solo el segundo clic de la serie). */
  const sinSeleccion = verMovimientos ? (e: MouseEvent<HTMLElement>) => { if (e.detail > 1) e.preventDefault() } : undefined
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



  return (
    <div className="pagina-tabla-fija pagina-inventario">
      <TituloOculto>Inventario</TituloOculto>

      <Resumen
        clave="productos-resumen"
        // S-146 (provisional): en la línea de la franja, solo Logística y admin y solo si se llegó desde otra pantalla.
        inicio={usuario && (usuario.rol === 'logistica' || usuario.rol === 'admin') ? <BotonRegresar soloConHistorial alternativa={rutaInicio(usuario.rol)} destino="la pantalla de inicio" /> : undefined}
        compacto={(
          <>
            <span>
              <strong>{info ? info.total.toLocaleString('es-CO') : '—'}</strong> {info?.total === 1 ? 'registro' : 'registros'}
              {' · '}<strong>{resumenListo ? resumenListo.unidades.toLocaleString('es-CO') : '—'}</strong> {resumenListo?.unidades === 1 ? 'unidad' : 'unidades'}
              {universalesPagina.length > 0 && <> · <strong>{universalesPagina.length}</strong> {universalesPagina.length === 1 ? 'universal' : 'universales'}</>}
            </span>
            <span>Pág. <strong>{info ? `${info.actual}/${info.ultima}` : '—'}</strong></span>
            <span className={resumenListo && resumenListo.agotados > 0 ? 'resumen-agotados' : ''}>
              <strong>{resumenListo ? resumenListo.agotados.toLocaleString('es-CO') : '—'}</strong> {resumenListo?.agotados === 1 ? 'agotado' : 'agotados'}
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
                <span className="medida-etiqueta" title="Unidades en existencia"><span aria-hidden="true">Unidades</span><span className="solo-lector">Unidades en existencia</span></span>
                <strong className="medida-numero" aria-hidden={resumenListo && info ? true : undefined}>{resumenListo ? resumenListo.unidades.toLocaleString('es-CO') : '—'}</strong>
                {resumenListo && info && <span className="solo-lector">{resumenListo.unidades.toLocaleString('es-CO')} {resumenListo.unidades === 1 ? 'unidad' : 'unidades'} en {info.total.toLocaleString('es-CO')} {info.total === 1 ? 'registro' : 'registros'}</span>}
              </div>
              <span className="medida-icono verde"><Icono nombre="inventario" /></span>
            </article>
            <article className="medida">
              <div>
                <span className="medida-etiqueta">Agotados</span>
                <strong className="medida-numero">{resumenListo ? resumenListo.agotados.toLocaleString('es-CO') : '—'}</strong>
              </div>
              <span className="medida-icono rojo"><Icono nombre="agotados" /></span>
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
                <span className="medida-etiqueta">Última lectura</span>
                <strong className="medida-numero" title={lectura ? `${lectura.titulo} — ${lectura.codigo} · ${lectura.metodo}` : undefined}>{lectura?.titulo ?? '—'}</strong>
              </div>
              <span className="medida-icono verde"><Icono nombre="etiqueta" /></span>
            </article>
      </Resumen>

      <section ref={tarjeta.ref} className={`tarjeta-pagina tarjeta-tabla listado-${modo}`} style={{ ['--cols' as string]: columnas }}>
        <div className="barra-busqueda barra-inventario">
          <div className="campo-unico">
            <Icono nombre="buscar" />
            <input
              ref={lectorRef}
              className="escaner"
              defaultValue={q}
              placeholder={tarjeta.ancho === 0 || tarjeta.ancho >= 1300 ? 'Escanee o busque por código o referencia' : puedeGestionar ? 'Escanee o busque' : 'Escanee o busque un código'}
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
          <FiltroCategoria value={categoriaId} onChange={(categoria) => fijarFiltro({ categoria })} />
          <SelectorProveedor className="filtro" aria-label="Proveedor" value={proveedorId} onChange={setProveedorId} opcionTodos="Todos los proveedores" />
          {puedeGestionar && (
            <label className="check ver-inactivas" title="Ver referencias inactivas">
              <input type="checkbox" aria-label="Ver referencias inactivas" checked={verInactivas} onChange={(e) => setVerInactivas(e.target.checked)} /> Inactivos
            </label>
          )}
          {puedeGestionar && (
            <>
              <button type="button" className="secundario boton-barra" onClick={() => setUniversalEditando('nuevo')}>Nuevo universal</button>
              <button type="button" className="primario boton-barra" onClick={() => setEditando({ id: null, datos: vacio })}>Nueva referencia</button>
            </>
          )}
        </div>
        {universalParam && (
          <div className="aviso info" role="status">
            Mostrando un código universal.{' '}
            <button type="button" className="enlace" onClick={quitarUniversalParam}>Ver todo el inventario</button>
          </div>
        )}
        {aviso && (aviso.tipo === 'ok'
          ? <AvisoPagina key={claveAviso} tono="ok" espera={AVISO_OK_MS}>{aviso.texto}</AvisoPagina>
          // S-128: el error y la atención se quedan hasta la siguiente lectura (sin `alCerrar`, la alerta es persistente).
          : <Alerta key={claveAviso} tono={aviso.tipo}>{aviso.texto}</Alerta>)}

        <div className="tabla-contenedor">
        <div className={`tabla-scroll tabla-viva llena${cargando ? ' actualizando' : ''}`} role="table" aria-label="Productos" aria-rowcount={info?.total} ref={ventana.ref} onScroll={ventana.onScroll} style={{ scrollPaddingTop: modo === 'tarjetas' ? 0 : ALTO_CABEZA + (universalFijo ? alto : 0) }}>
          <div role="row" className="tabla-rejilla tabla-cabeza">
            <div role="columnheader">Referencia</div>
            <div role="columnheader">Descripción</div>
            <div role="columnheader">Proveedor</div>
            <div role="columnheader" className="col-numero" title="IVA incluido">Precio</div>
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
                          onDoubleClick={dobleClic(movimientosDeUniversal && (() => movimientosDeUniversal(u)))}
                          onMouseDown={sinSeleccion}
                          title={verMovimientos ? 'Doble clic: ver movimientos' : undefined}
                          onKeyDown={(e) => plegarConEsc(e, u)}
                        >
                          <CeldasUniversal u={u} desplegado={desplegados.has(u.id)} modo={modo} verCostos={verCostos} esAdmin={esAdmin} esMostrador={esMostrador} puedeGestionar={puedeGestionar} onAlternar={alternar} onEditarUniversal={setUniversalEditando} onVerMovimientos={movimientosDeUniversal} />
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
                        className={`tabla-rejilla tabla-fila${f.par ? ' fila-par' : ''}${hija ? ` fila-hija${f.ultima ? ' ultima' : ''}${r.activo !== false && r.existencia === 0 ? ' agotada' : ''}` : ''}${resaltadas.includes(r.id) ? ' resaltada' : ''}${r.activo === false ? ' inactiva' : ''}`}
                        style={{ height: alto }}
                        onKeyDown={hija ? (e) => plegarConEsc(e, f.u) : undefined}
                        onDoubleClick={dobleClic(movimientosDeReferencia && (() => movimientosDeReferencia(r)))}
                        onMouseDown={sinSeleccion}
                        title={verMovimientos ? 'Doble clic: ver movimientos' : undefined}
                      >
                        <CeldasReferencia
                          r={r}
                          descripcionUniversal={hija ? f.u.descripcion : undefined}
                          modo={modo}
                          verCostos={verCostos}
                          esAdmin={esAdmin}
                          esMostrador={esMostrador}
                          puedeGestionar={puedeGestionar}
                          confirmando={confirmando}
                          errorFila={errorFila}
                          cambiandoEstado={cambiarEstado.isPending}
                          onEditar={editar}
                          onVerMovimientos={movimientosDeReferencia}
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
