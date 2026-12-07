import BotonFila from '../../componentes/BotonFila'
import Paginacion from '../../componentes/Paginacion'
import { useState, type ReactNode } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { AvisoPagina } from '../../componentes/AvisoPagina'
import { api, mensajeError } from '../../api/cliente'
import { GRUPOS_CAJA, NOMBRE_GRUPO_CAJA, NOMBRE_TIPO_CUENTA, type CategoriaCaja, type GrupoCaja, type Pagina, type TipoCuentaPago } from '../../api/tipos'
import { useAvisoTexto } from '../../componentes/Avisos'
import { useCategoriasCaja, useCuentasPago, usePropietarios } from '../../hooks/useCatalogos'

const POR_PAGINA = 8

function cortar<T>(filas: T[], pagina: number): { visibles: T[]; pagina: Pagina<T> } {
  const total = filas.length
  const last_page = Math.max(1, Math.ceil(total / POR_PAGINA))
  const current_page = Math.min(Math.max(1, pagina), last_page)
  const visibles = filas.slice((current_page - 1) * POR_PAGINA, current_page * POR_PAGINA)
  return { visibles, pagina: { data: visibles, current_page, last_page, total } }
}

const TIPOS: TipoCuentaPago[] = ['efectivo', 'banco', 'datafono', 'billetera']

/**
 * RF-24 / RF-26 (S-48, S-51): el admin crea, renombra y desactiva cuentas de pago y categorías de
 * caja. Nada se borra (tienen historia); cada cambio queda en la auditoría.
 */
export default function CatalogosCaja() {
  return (
    <div className="caja-columnas">
      <Cuentas />
      <Categorias />
    </div>
  )
}

function Cuentas() {
  const qc = useQueryClient()
  const cuentas = useCuentasPago(true)
  const duenos = usePropietarios(true)
  const [nombre, setNombre] = useState('')
  const [pagina, setPagina] = useState(1)
  const [tipo, setTipo] = useState<TipoCuentaPago>('banco')
  const [dueno, setDueno] = useState('')
  const [duenoNuevo, setDuenoNuevo] = useState('')
  const refrescar = () => {
    qc.invalidateQueries({ queryKey: ['cuentas-pago'] })
    qc.invalidateQueries({ queryKey: ['propietarios'] })
  }

  const crear = useMutation({
    mutationFn: async () => {
      let propietarioId: number | null = null
      if (tipo === 'billetera' && dueno === 'nuevo') {
        const creado = await api.post<{ id: number }>('/propietarios', { nombre: duenoNuevo.trim() })
        propietarioId = creado.data.id
      } else if (tipo === 'billetera' && dueno !== '') {
        propietarioId = Number(dueno)
      }
      await api.post('/cuentas-pago', { nombre: nombre.trim(), tipo, propietario_id: propietarioId })
    },
    onSuccess: () => { setNombre(''); setDueno(''); setDuenoNuevo(''); refrescar() },
  })
  const editar = useMutation({
    mutationFn: ({ id, cambios }: { id: number; cambios: { nombre?: string; activa?: boolean; propietario_id?: number | null; paga_proveedores?: boolean } }) => api.put(`/cuentas-pago/${id}`, cambios),
    onSuccess: refrescar,
  })
  useAvisoTexto(editar.isError ? mensajeError(editar.error) : null)
  const faltaDueno = tipo === 'billetera' && dueno === 'nuevo' && duenoNuevo.trim().length < 2
  const lista = cortar(cuentas.data ?? [], pagina)

  return (
    <section className="tarjeta-pagina">
      <h2>Cuentas de pago</h2>
      <form className="alta-en-linea" onSubmit={(e) => { e.preventDefault(); if (nombre.trim().length >= 2 && !faltaDueno) crear.mutate() }}>
        <label><span className="solo-lector">Nombre de la cuenta</span><input maxLength={60} placeholder="Nueva cuenta" value={nombre} onChange={(e) => { setNombre(e.target.value); crear.reset() }} /></label>
        <label><span className="solo-lector">Tipo</span>
          <select value={tipo} onChange={(e) => setTipo(e.target.value as TipoCuentaPago)}>
            {TIPOS.map((t) => <option key={t} value={t}>{NOMBRE_TIPO_CUENTA[t]}</option>)}
          </select>
        </label>
        {tipo === 'billetera' && (
          <label><span className="solo-lector">Dueño</span>
            <select value={dueno} onChange={(e) => setDueno(e.target.value)}>
              <option value="">Sin dueño</option>
              {(duenos.data ?? []).map((p) => <option key={p.id} value={p.id}>{p.nombre}{p.activo ? '' : ' (inactivo)'}</option>)}
              <option value="nuevo">Nuevo dueño…</option>
            </select>
          </label>
        )}
        {tipo === 'billetera' && dueno === 'nuevo' && (
          <label><span className="solo-lector">Nombre del dueño</span><input maxLength={60} placeholder="Dayana" value={duenoNuevo} onChange={(e) => setDuenoNuevo(e.target.value)} /></label>
        )}
        <button type="submit" className="primario" disabled={nombre.trim().length < 2 || faltaDueno || crear.isPending}>Agregar</button>
      </form>
      {tipo === 'billetera' && <p className="ayuda">El nombre distingue la cuenta (Nequi Dayana, Daviplata Dayana). El dueño agrupa los saldos.</p>}
      {crear.isError && <AvisoPagina tono="error">{mensajeError(crear.error)}</AvisoPagina>}
      <div className="tabla-contenedor-simple">
      <table className="tabla-caja tabla-apilable">
        <thead><tr><th>Cuenta</th><th>Tipo</th><th>Dueño</th><th>Paga a proveedores</th><th>Estado</th><th className="col-acciones">Acciones</th></tr></thead>
        <tbody>
          {lista.visibles.map((c) => (
            <FilaEditable
              key={c.id}
              nombre={c.nombre}
              detalle={NOMBRE_TIPO_CUENTA[c.tipo]}
              activa={c.activa}
              pendiente={editar.isPending}
              onRenombrar={(n) => editar.mutate({ id: c.id, cambios: { nombre: n } })}
              onActivar={(a) => editar.mutate({ id: c.id, cambios: { activa: a } })}
              dueno={c.tipo === 'billetera' ? (
                <select
                  aria-label={`Dueño de ${c.nombre}`}
                  value={c.propietario?.id ?? ''}
                  disabled={editar.isPending}
                  onChange={(e) => editar.mutate({ id: c.id, cambios: { propietario_id: e.target.value === '' ? null : Number(e.target.value) } })}
                >
                  <option value="">Sin dueño</option>
                  {(duenos.data ?? []).map((p) => <option key={p.id} value={p.id}>{p.nombre}{p.activo ? '' : ' (inactivo)'}</option>)}
                </select>
              ) : '—'}
              paga={c.tipo === 'efectivo' || c.tipo === 'banco' ? (
                <label>
                  <input
                    type="checkbox"
                    aria-label={`Paga a proveedores: ${c.nombre}`}
                    checked={c.paga_proveedores}
                    disabled={editar.isPending}
                    onChange={(e) => editar.mutate({ id: c.id, cambios: { paga_proveedores: e.target.checked } })}
                  />
                </label>
              ) : '—'}
            />
          ))}
        </tbody>
      </table>
      </div>
      {(lista.pagina.total ?? 0) > 0 && <Paginacion pagina={lista.pagina} onCambiar={setPagina} />}
    </section>
  )
}

function Categorias() {
  const qc = useQueryClient()
  const categorias = useCategoriasCaja(true)
  const [nombre, setNombre] = useState('')
  const [pagina, setPagina] = useState(1)
  const [grupo, setGrupo] = useState<GrupoCaja>('vario')
  const refrescar = () => qc.invalidateQueries({ queryKey: ['caja-categorias'] })

  const crear = useMutation({
    mutationFn: () => api.post('/caja/categorias', { nombre: nombre.trim(), grupo }),
    onSuccess: () => { setNombre(''); refrescar() },
  })
  const editar = useMutation({
    mutationFn: ({ id, cambios }: { id: number; cambios: Partial<CategoriaCaja> }) => api.put(`/caja/categorias/${id}`, cambios),
    onSuccess: refrescar,
  })
  useAvisoTexto(editar.isError ? mensajeError(editar.error) : null)
  const filas = GRUPOS_CAJA.flatMap((g) => (categorias.data ?? []).filter((c) => c.grupo === g))
  const lista = cortar(filas, pagina)

  return (
    <section className="tarjeta-pagina">
      <h2>Categorías de caja</h2>
      <form className="alta-en-linea" onSubmit={(e) => { e.preventDefault(); if (nombre.trim().length >= 2) crear.mutate() }}>
        <label><span className="solo-lector">Nombre de la categoría</span><input maxLength={100} placeholder="Nueva categoría" value={nombre} onChange={(e) => { setNombre(e.target.value); crear.reset() }} /></label>
        <label><span className="solo-lector">Grupo</span>
          <select value={grupo} onChange={(e) => setGrupo(e.target.value as GrupoCaja)}>
            {GRUPOS_CAJA.map((g) => <option key={g} value={g}>{NOMBRE_GRUPO_CAJA[g]}</option>)}
          </select>
        </label>
        <button type="submit" className="primario" disabled={nombre.trim().length < 2 || crear.isPending}>Agregar</button>
      </form>
      {crear.isError && <AvisoPagina tono="error">{mensajeError(crear.error)}</AvisoPagina>}
      <div className="tabla-contenedor-simple">
      <table className="tabla-caja tabla-apilable">
        <thead><tr><th>Categoría</th><th>Grupo</th><th>Estado</th><th className="col-acciones">Acciones</th></tr></thead>
        <tbody>
          {lista.visibles.map((c) => (
            <FilaEditable
              key={c.id}
              nombre={c.nombre}
              detalle={NOMBRE_GRUPO_CAJA[c.grupo]}
              activa={c.activa}
              pendiente={editar.isPending}
              onRenombrar={(n) => editar.mutate({ id: c.id, cambios: { nombre: n } })}
              onActivar={(a) => editar.mutate({ id: c.id, cambios: { activa: a } })}
            />
          ))}
        </tbody>
      </table>
      </div>
      {(lista.pagina.total ?? 0) > 0 && <Paginacion pagina={lista.pagina} onCambiar={setPagina} />}
    </section>
  )
}

function FilaEditable({ nombre, detalle, dueno, paga, activa, pendiente, onRenombrar, onActivar }: {
  nombre: string
  detalle?: string
  dueno?: ReactNode
  /** S-110: casilla «Paga a proveedores» (solo cuentas de pago). */
  paga?: ReactNode
  activa: boolean
  pendiente: boolean
  onRenombrar: (nombre: string) => void
  onActivar: (activa: boolean) => void
}) {
  const [editando, setEditando] = useState(false)
  const [texto, setTexto] = useState(nombre)

  return (
    <tr className={activa ? undefined : 'inactiva'}>
      <td data-etiqueta={dueno !== undefined ? 'Cuenta' : 'Categoría'}>
        {editando ? (
          <form className="alta-en-linea" onSubmit={(e) => { e.preventDefault(); if (texto.trim().length >= 2) { onRenombrar(texto.trim()); setEditando(false) } }}>
            <label><span className="solo-lector">Nuevo nombre</span><input autoFocus maxLength={100} value={texto} onChange={(e) => setTexto(e.target.value)} /></label>
            <button type="submit" className="primario" disabled={pendiente || texto.trim().length < 2}>Guardar</button>
            <button type="button" className="secundario" onClick={() => { setTexto(nombre); setEditando(false) }}>Cancelar</button>
          </form>
        ) : nombre}
      </td>
      {detalle !== undefined && <td data-etiqueta={dueno !== undefined ? 'Tipo' : 'Grupo'}>{detalle}</td>}
      {dueno !== undefined && <td data-etiqueta="Dueño">{dueno}</td>}
      {paga !== undefined && <td data-etiqueta="Paga a proveedores">{paga}</td>}
      <td data-etiqueta="Estado"><span className={activa ? 'chip cerrada' : 'chip'}>{activa ? 'Activa' : 'Inactiva'}</span></td>
      <td className="acciones-fila" data-etiqueta="Acciones">
        {!editando && <BotonFila variante="editar" soloIcono etiqueta="Renombrar" descripcion={`Renombrar · ${nombre}`} onClick={() => { setTexto(nombre); setEditando(true) }} />}
        <BotonFila variante={activa ? 'desactivar' : 'activar'} soloIcono descripcion={`${activa ? 'Desactivar' : 'Activar'} · ${nombre}`} disabled={pendiente} onClick={() => onActivar(!activa)} />
      </td>
    </tr>
  )
}
