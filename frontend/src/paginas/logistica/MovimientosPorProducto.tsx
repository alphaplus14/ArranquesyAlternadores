import { useEffect, useMemo, useRef, useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { api, mensajeError } from '../../api/cliente'
import { infoPagina, type MetodoCaptura, type MovimientoInventario, type Pagina, type Referencia, type TipoMovimientoInventario, type Usuario } from '../../api/tipos'
import { useAuth } from '../../auth/AuthProvider'
import ChipCalidad from '../../componentes/ChipCalidad'
import Icono from '../../componentes/Icono'
import Paginacion from '../../componentes/Paginacion'
import SelectorProveedor from '../../componentes/SelectorProveedor'
import BarraFiltros, { CampoFiltro, Periodo, VacioFiltros } from '../../componentes/BarraFiltros'
import ErrorCarga from '../../componentes/ErrorCarga'
import { useDebounce } from '../../hooks/useDebounce'
import { useScanner } from '../../hooks/useScanner'
import { rangoAtajo, type AtajoPeriodo } from '../../utilidades/atajosPeriodo'
import { useFiltrosUrl } from '../../hooks/useFiltrosUrl'
import { useMovimientosInventario, type FiltrosMovimientos } from '../../hooks/useMovimientosInventario'
import { useFilasPorPagina } from '../../preferencias/preferencias'
import { formatearFecha, formatearHora } from '../../utilidades/fechas'
import '../consulta/costos.css'
import '../../componentes/tablaDatos.css'
import './movimientos.css'

/** RF-21 (S-87): nombre legible de cada tipo de movimiento (ingreso = compra confirmada). */
const NOMBRE_TIPO: Record<TipoMovimientoInventario, string> = {
  ingreso: 'Entrada por compra',
  venta: 'Venta',
  reverso: 'Reverso',
  baja: 'Salida',
  reintegro: 'Reintegro',
  alta: 'Entrada por ajuste', // S-39: unidades nuevas de un inventario físico (sobrante, sin factura), no una compra
}
const TIPOS = Object.keys(NOMBRE_TIPO) as TipoMovimientoInventario[]
const NOMBRE_METODO: Record<MetodoCaptura, string> = { escaneado: 'Escaneado', digitado: 'Digitado' }

interface Busqueda { unidad?: { referencia?: Referencia } | null; referencias: Referencia[] | { data: Referencia[] } }
interface UniversalOpcion { id: number; codigo: string; descripcion: string | null }

/** Período de esta pantalla: por defecto «Este mes»; «Todos» deja Desde y Hasta vacíos a propósito (queda en la URL). */
const ATAJOS_MOVIMIENTOS: { valor: Exclude<AtajoPeriodo, 'personalizado'>; texto: string }[] = [
  { valor: 'todos', texto: 'Todos' },
  { valor: 'hoy', texto: 'Hoy' },
  { valor: 'esta_semana', texto: 'Esta semana' },
  { valor: 'este_mes', texto: 'Este mes' },
  { valor: 'mes_anterior', texto: 'Mes anterior' },
]
const VACIOS_EXPLICITOS = ['desde', 'hasta'] as const

/**
 * S-87: todos los movimientos de un producto (compras, ventas, reversos, salidas, reintegros y entradas por ajuste),
 * con filtros que viven en la URL (useFiltrosUrl; mismos parámetros de siempre). Solo consulta, solo en pantalla.
 * Admin y logística. Un solo scroll: el de la tabla (`pagina-tabla-fija`, S-91).
 */
export default function MovimientosPorProducto() {
  const { usuario } = useAuth()
  const esAdmin = usuario?.rol === 'admin'
  const mes = rangoAtajo('este_mes')
  const porDefecto = useMemo(() => ({
    referencia: '', universal: '', producto: '', q: '', tipo: '', desde: mes.desde, hasta: mes.hasta, proveedor: '', usuario: '', metodo: '',
  }), [mes.desde, mes.hasta])
  const { filtros: f, fijar, pagina, irA, limpiar } = useFiltrosUrl(porDefecto, '', 'page', VACIOS_EXPLICITOS)
  const referencia = f.referencia
  const universal = referencia ? '' : f.universal
  const q = f.q
  const porPagina = useFilasPorPagina(20, 100)

  const filtros: FiltrosMovimientos = {
    referencia_id: referencia,
    universal_id: universal,
    q: q.length >= 2 ? q : '',
    tipo: f.tipo,
    desde: f.desde,
    hasta: f.hasta,
    proveedor_id: f.proveedor,
    usuario_id: f.usuario,
    metodo_captura: f.metodo,
  }
  const rangoMalo = f.desde !== '' && f.hasta !== '' && f.desde > f.hasta
  const lista = useMovimientosInventario(filtros, pagina, porPagina, !rangoMalo)
  const filas = lista.data?.data ?? []

  // Solo el admin puede listar usuarios; para logística las opciones salen de lo ya visto en pantalla.
  const usuarios = useQuery({
    queryKey: ['usuarios-filtro'],
    queryFn: async () => (await api.get<Pagina<Usuario>>('/usuarios', { params: { por_pagina: 100 } })).data.data,
    enabled: esAdmin,
    staleTime: 5 * 60 * 1000,
  })
  const [vistos, setVistos] = useState<Record<number, string>>({})
  useEffect(() => {
    if (esAdmin || !lista.data) return
    setVistos((v) => {
      const nuevo = { ...v }
      for (const m of lista.data.data) if (m.usuario) nuevo[m.usuario.id] = m.usuario.name
      return Object.keys(nuevo).length === Object.keys(v).length ? v : nuevo
    })
  }, [esAdmin, lista.data])
  const opcionesUsuario = esAdmin
    ? (usuarios.data ?? []).map((u) => ({ id: u.id, name: u.name }))
    : Object.entries(vistos).map(([id, name]) => ({ id: Number(id), name }))

  const etiquetaProducto = referencia
    ? (f.producto || `Referencia #${referencia}`)
    : universal ? (f.producto || `Universal #${universal}`) : ''

  // Período = un filtro (Desde y Hasta juntos); el producto elegido también cuenta.
  const activos = [f.q, f.tipo, (f.desde !== mes.desde || f.hasta !== mes.hasta) && 'periodo', f.proveedor, f.usuario, f.metodo, referencia || universal].filter(Boolean).length
  const masActivos = [f.proveedor, f.usuario, f.metodo].filter(Boolean).length
  // Total real del filtro actual (el mismo del pie de la tabla): la respuesta lo trae en `meta.total` o en `total`.
  const total = lista.data ? infoPagina(lista.data).total : 0
  // «Más filtros» lo abre quien lo pulsa (o un filtro que llega desde la URL); no se cierra solo.
  const [masAbierto, setMasAbierto] = useState(masActivos > 0)
  useEffect(() => { if (masActivos > 0) setMasAbierto(true) }, [masActivos])

  return (
    <>
      <div className="tabla-datos-cabecera">
        <div className="tabla-datos-titulo">
          <h2>Por producto</h2>
          {lista.data && <span className="tabla-datos-conteo" aria-live="polite">{total.toLocaleString('es-CO')} {total === 1 ? 'movimiento' : 'movimientos'}</span>}
        </div>
        {etiquetaProducto && (
          <p className="ayuda movimientos-producto">
            Producto: <strong>{etiquetaProducto}</strong>{' '}
            <button type="button" className="enlace" onClick={() => fijar({ referencia: '', universal: '', producto: '' })}>Quitar</button>
          </p>
        )}
      </div>
      <BarraFiltros activos={activos} onLimpiar={limpiar} clase="barra-movimientos">
        <BuscadorProducto
          texto={q}
          onTexto={(t) => fijar({ q: t })}
          onReferencia={(r) => fijar({ referencia: String(r.id), universal: '', producto: r.codigo_referencia })}
          onUniversal={(u) => fijar({ universal: String(u.id), referencia: '', producto: `Universal ${u.codigo}` })}
        />
        <Periodo id="movimientos-periodo" desde={f.desde} hasta={f.hasta} atajos={ATAJOS_MOVIMIENTOS} onCambio={(desde, hasta) => fijar({ desde, hasta })} />
        <CampoFiltro etiqueta="Tipo">
          <select value={f.tipo} onChange={(e) => fijar({ tipo: e.target.value })}>
            <option value="">Todos los tipos</option>
            {TIPOS.map((t) => <option key={t} value={t}>{NOMBRE_TIPO[t]}</option>)}
          </select>
        </CampoFiltro>
      </BarraFiltros>
      <details className="movimientos-mas" open={masAbierto} onToggle={(e) => setMasAbierto(e.currentTarget.open)}>
        <summary>Más filtros{masActivos > 0 ? ` (${masActivos})` : ''}</summary>
        <div className="movimientos-mas-campos">
          <div className="barra-filtros-campo">
            <span className="etiqueta-campo" aria-hidden>Proveedor</span>
            <SelectorProveedor
              className="filtro"
              aria-label="Proveedor"
              value={f.proveedor}
              onChange={(v) => fijar({ proveedor: v })}
              opcionTodos="Todos los proveedores"
            />
          </div>
          <CampoFiltro etiqueta="Usuario">
            <select value={f.usuario} onChange={(e) => fijar({ usuario: e.target.value })}>
              <option value="">Todos los usuarios</option>
              {f.usuario && !opcionesUsuario.some((u) => String(u.id) === f.usuario) && <option value={f.usuario}>Usuario #{f.usuario}</option>}
              {opcionesUsuario.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
            </select>
          </CampoFiltro>
          <CampoFiltro etiqueta="Método de captura">
            <select value={f.metodo} onChange={(e) => fijar({ metodo: e.target.value })}>
              <option value="">Todos</option>
              <option value="escaneado">Escaneado</option>
              <option value="digitado">Digitado</option>
            </select>
          </CampoFiltro>
        </div>
      </details>

      {rangoMalo ? (
        <p className="vacio vacio-recuadro">La fecha «Desde» no puede ser posterior a «Hasta».</p>
      ) : lista.isError && !lista.data ? (
        <ErrorCarga texto={mensajeError(lista.error)} onReintentar={() => void lista.refetch()} />
      ) : !lista.data ? (
        <p className="cargando" role="status">Cargando…</p>
      ) : filas.length === 0 ? (
        <p className="vacio vacio-recuadro"><VacioFiltros hayFiltros={activos > 0} sinFiltros="Aún no hay movimientos." onLimpiar={limpiar} /></p>
      ) : (
        <div className="tabla-viva llena" aria-busy={lista.isFetching}>
          <table className={lista.isFetching ? 'tabla-datos tabla-apilable actualizando' : 'tabla-datos tabla-apilable'}>
            <caption className="solo-lector">Movimientos de inventario por producto</caption>
            <thead><tr><th>Fecha</th><th>Tipo</th><th>Producto</th><th>Unidad</th><th>Origen</th><th>Usuario</th></tr></thead>
            <tbody>
              {filas.map((m) => <Fila key={m.id} m={m} />)}
            </tbody>
          </table>
        </div>
      )}
      {lista.isError && lista.data && <ErrorCarga texto={mensajeError(lista.error)} onReintentar={() => void lista.refetch()} />}
      {!rangoMalo && lista.data && <Paginacion pagina={lista.data} onCambiar={irA} />}
    </>
  )
}

function Fila({ m }: { m: MovimientoInventario }) {
  const r = m.referencia
  const dia = formatearFecha(m.created_at)
  const hora = formatearHora(m.created_at)
  return (
    <tr>
      <td data-etiqueta="Fecha"><span className="movimientos-fecha">{dia}</span>{hora && <span className="movimientos-fecha-hora">{hora}</span>}</td>
      <td data-etiqueta="Tipo"><span className={`chip mov-${m.tipo}`}>{NOMBRE_TIPO[m.tipo] ?? m.tipo}</span></td>
      <td data-etiqueta="Producto">
        <strong>{r.codigo_referencia}</strong> <ChipCalidad calidad={r.calidad} />
        <span className="gris">{r.descripcion} · {r.proveedor.nombre}</span>
      </td>
      <td data-etiqueta="Unidad">{m.unidad ? <span className="mono">{m.unidad.codigo_barras}</span> : '—'}</td>
      <td data-etiqueta="Origen">{m.origen?.etiqueta ?? '—'}</td>
      <td data-etiqueta="Usuario">
        {m.usuario?.name ?? '—'}
        {m.metodo_captura && <span className="movimientos-metodo">{NOMBRE_METODO[m.metodo_captura]}</span>}
      </td>
    </tr>
  )
}

/**
 * Como el de Costos (S-71): escribir filtra por código (q) y lista coincidencias de referencias y
 * códigos universales para fijar un producto exacto.
 */
function BuscadorProducto({ texto, onTexto, onReferencia, onUniversal }: {
  texto: string
  onTexto: (t: string) => void
  onReferencia: (r: Referencia) => void
  onUniversal: (u: UniversalOpcion) => void
}) {
  const campo = useRef<HTMLInputElement>(null)
  const [escrito, setEscrito] = useState(texto)
  /** El campo es no controlado (el escáner lee su valor al recibir Enter): el valor se pone por la referencia. */
  const poner = (v: string) => { setEscrito(v); if (campo.current) campo.current.value = v }
  const termino = useDebounce(escrito.trim(), 300)
  const activo = termino.length >= 2
  const enUrl = useRef(texto)
  enUrl.current = texto
  const alTexto = useRef(onTexto)
  alTexto.current = onTexto
  // Si el texto cambia desde afuera (Limpiar filtros, atrás), el campo lo sigue.
  const ultimoUrl = useRef(texto)
  const valorEnviado = useRef('')
  valorEnviado.current = termino.length >= 2 ? termino : ''
  useEffect(() => {
    if (texto === ultimoUrl.current) return
    ultimoUrl.current = texto
    if (texto !== valorEnviado.current) poner(texto)
  }, [texto])
  useEffect(() => {
    const valor = termino.length >= 2 ? termino : ''
    if (valor !== enUrl.current) alTexto.current(valor)
  }, [termino])

  const referencias = useQuery({
    queryKey: ['costos-buscar', termino],
    queryFn: async () => {
      const { data } = await api.get<Busqueda>('/buscar', { params: { q: termino } })
      return Array.isArray(data.referencias) ? data.referencias : data.referencias.data ?? []
    },
    enabled: activo,
  })
  const universales = useQuery({
    queryKey: ['costos-universales', termino],
    queryFn: async () => (await api.get<Pagina<UniversalOpcion>>('/codigos-universales', { params: { q: termino, por_pagina: 5 } })).data.data,
    enabled: activo,
  })
  const limpiar = () => poner('')
  // RF-12: un escaneo (ráfaga + Enter) abre directo la referencia exacta; si no, queda como texto de búsqueda.
  const localizar = useMutation({
    mutationFn: async (codigo: string) => (await api.get<Busqueda>('/buscar', { params: { q: codigo } })).data,
    onSuccess: (data, codigo) => {
      const todas = Array.isArray(data.referencias) ? data.referencias : data.referencias.data ?? []
      const exactas = todas.filter((x) => x.codigo_referencia.toUpperCase() === codigo.toUpperCase() || x.codigo_fabricante === codigo)
      const exacta = data.unidad?.referencia ?? (exactas.length === 1 ? exactas[0] : undefined)
      if (exacta) { limpiar(); onReferencia(exacta) } else poner(codigo)
    },
  })
  const scanner = useScanner((codigo) => localizar.mutate(codigo))
  const lista = activo ? referencias.data ?? [] : []
  const unis = activo ? universales.data ?? [] : []

  return (
    <div className="costos-buscador barra-filtros-campo barra-filtros-busqueda">
      <span className="etiqueta-campo">Producto</span>
      <div className="campo-unico">
        <Icono nombre="buscar" />
        <input
          ref={campo}
          className="escaner"
          placeholder="Busque un producto por código o descripción"
          aria-label="Buscar un producto"
          autoComplete="off"
          maxLength={60}
          defaultValue={texto}
          onInput={(e) => setEscrito(e.currentTarget.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape' && e.currentTarget.value !== '') { e.preventDefault(); limpiar(); return }
            scanner.onKeyDown(e)
          }}
          onPaste={scanner.onPaste}
        />
      </div>
      {activo && (unis.length > 0 || lista.length > 0) && (
        <ul className="costos-opciones" aria-label="Coincidencias">
          {unis.map((u) => (
            <li key={`u${u.id}`}>
              <button type="button" className="costos-opcion universal" onClick={() => { limpiar(); onUniversal(u) }}>
                <strong>Todas las referencias del universal {u.codigo}</strong>
                {u.descripcion && <small>{u.descripcion}</small>}
              </button>
            </li>
          ))}
          {lista.map((r) => (
            <li key={r.id}>
              <button type="button" className="costos-opcion" onClick={() => { limpiar(); onReferencia(r) }}>
                <strong>{r.codigo_referencia}</strong>
                <small>{[r.descripcion, r.proveedor?.nombre].filter(Boolean).join(' · ')}</small>
                {r.calidad && <ChipCalidad calidad={r.calidad} />}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
