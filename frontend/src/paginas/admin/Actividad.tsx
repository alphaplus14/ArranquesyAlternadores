import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { api } from '../../api/cliente'
import { useAuth } from '../../auth/AuthProvider'
import type { Pagina, TipoActividad, Usuario } from '../../api/tipos'
import ErrorCarga from '../../componentes/ErrorCarga'
import FilaActividad from '../../componentes/actividad/FilaActividad'
import PaginasActividad from '../../componentes/actividad/PaginasActividad'
import { ROTULO_TIPO, TIPOS_ACTIVIDAD } from '../../componentes/actividad/actividad'
import { TituloOculto } from '../../componentes/TituloOculto'
import { useHistorialActividad, type FiltrosActividad } from '../../hooks/useActividad'

/**
 * S-180: historial de lo que hacen los usuarios (solo admin). Filtros por usuario, tipo, fechas y «Solo
 * importantes» guardados en la URL. Se ve una página; la siguiente se pide al pasar, y la anterior sale de la vista.
 * Lo que está sin ver se resalta igual que en la campana (aquí no se marca visto: eso lo hace la campana).
 */
export default function Actividad() {
  const { usuario } = useAuth()
  const miId = usuario?.id
  const [params, setParams] = useSearchParams()
  const usuarioId = params.get('usuario') ?? ''
  const tipo = (params.get('tipo') ?? '') as TipoActividad | ''
  const desde = params.get('desde') ?? ''
  const hasta = params.get('hasta') ?? ''
  const soloImportantes = params.get('importantes') === '1'

  const cambiar = (clave: string, valor: string) => setParams((p) => {
    const n = new URLSearchParams(p)
    if (valor) n.set(clave, valor); else n.delete(clave)
    return n
  }, { replace: true })

  const usuarios = useQuery({
    queryKey: ['usuarios', 'todos'],
    queryFn: async () => (await api.get<Pagina<Usuario>>('/usuarios', { params: { por_pagina: 100 } })).data.data,
    staleTime: 60_000,
  })

  const filtros: FiltrosActividad = {
    usuario_id: usuarioId ? Number(usuarioId) : undefined,
    tipo: tipo || undefined,
    desde: desde || undefined,
    hasta: hasta || undefined,
    solo_importantes: soloImportantes || undefined,
  }
  const errorFechas = desde && hasta && hasta < desde ? 'La fecha final no puede ser anterior a la inicial.' : null
  const claveFiltros = `${usuarioId}|${tipo}|${desde}|${hasta}|${soloImportantes ? 1 : 0}`
  const [nav, setNav] = useState<{ clave: string; cursor: number | null; pila: (number | null)[] }>({ clave: claveFiltros, cursor: null, pila: [] })
  const vigente = nav.clave === claveFiltros ? nav : { clave: claveFiltros, cursor: null, pila: [] }
  if (nav !== vigente) setNav(vigente)
  const historial = useHistorialActividad(filtros, vigente.cursor, !errorFechas)
  const eventos = historial.data?.data ?? []
  const vistaHasta = historial.data?.vista_hasta ?? 0
  const hayFiltros = Boolean(usuarioId || tipo || desde || hasta || soloImportantes)
  const irSiguiente = () => {
    const sig = historial.data?.siguiente
    if (sig == null) return
    setNav((n) => ({ clave: claveFiltros, cursor: sig, pila: [...n.pila, n.cursor] }))
  }
  const irAnterior = () => setNav((n) => (
    n.pila.length === 0 ? n : { clave: claveFiltros, cursor: n.pila[n.pila.length - 1], pila: n.pila.slice(0, -1) }
  ))

  return (
    <div className="pila pagina-actividad">
      <TituloOculto>Actividad</TituloOculto>
      <section className="tarjeta-pagina">
        <div className="fila-titulo">
          <h2>Lo que hacen los usuarios</h2>
          {hayFiltros && <button type="button" className="secundario" onClick={() => setParams({}, { replace: true })}>Quitar filtros</button>}
        </div>
        <div className="formulario en-linea filtros-actividad">
          <label>Usuario
            <select value={usuarioId} onChange={(e) => cambiar('usuario', e.target.value)}>
              <option value="">Todos los usuarios</option>
              {usuarios.data?.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
            </select>
          </label>
          <label>Tipo
            <select value={tipo} onChange={(e) => cambiar('tipo', e.target.value)}>
              <option value="">Todos los tipos</option>
              {TIPOS_ACTIVIDAD.map((t) => <option key={t} value={t}>{ROTULO_TIPO[t]}</option>)}
            </select>
          </label>
          <label>Desde<input type="date" value={desde} onChange={(e) => cambiar('desde', e.target.value)} /></label>
          <label>Hasta
            <input type="date" value={hasta} aria-invalid={errorFechas ? true : undefined} aria-describedby={errorFechas ? 'actividad-error-fechas' : undefined} onChange={(e) => cambiar('hasta', e.target.value)} />
          </label>
          <label className="casilla">
            <input type="checkbox" checked={soloImportantes} onChange={(e) => cambiar('importantes', e.target.checked ? '1' : '')} />
            Solo importantes
          </label>
        </div>
        {errorFechas && <p id="actividad-error-fechas" className="aviso error" role="alert">{errorFechas}</p>}
        {historial.isError && <ErrorCarga texto="No se pudo cargar la actividad." onReintentar={() => { void historial.refetch() }} />}
        {historial.isPending && !historial.isError && !errorFechas && <p className="cargando" aria-busy="true">Cargando la actividad…</p>}
        {historial.isSuccess && eventos.length === 0 && (
          <p className="vacio">
            {hayFiltros
              ? 'No hay movimientos con esos filtros. Cambie los filtros o quítelos.'
              : 'Aquí verá lo que hagan los usuarios desde hoy. Las ediciones anteriores están en Auditoría.'}
          </p>
        )}
        {eventos.length > 0 && (
          <ul className="actividad-lista actividad-lista-pagina" aria-label="Movimientos de los usuarios">
            {eventos.map((e) => (
              <FilaActividad key={e.id} evento={e} sinVer={e.id > vistaHasta && e.usuario?.id !== miId} />
            ))}
          </ul>
        )}
        <PaginasActividad
          numero={vigente.pila.length + 1}
          hayAnterior={vigente.pila.length > 0}
          haySiguiente={historial.data?.siguiente != null}
          cargando={historial.isFetching}
          onAnterior={irAnterior}
          onSiguiente={irSiguiente}
        />
      </section>
    </div>
  )
}
