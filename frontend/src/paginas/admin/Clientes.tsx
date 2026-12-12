import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { api, mensajeError } from '../../api/cliente'
import { useAviso, useAvisoTexto } from '../../componentes/Avisos'
import type { Cliente, Pagina } from '../../api/tipos'
import BotonFila from '../../componentes/BotonFila'
import Icono from '../../componentes/Icono'
import Medida from '../../componentes/Medida'
import Resumen from '../../componentes/Resumen'
import Paginacion from '../../componentes/Paginacion'
import { useDebounce } from '../../hooks/useDebounce'
import { useListaPaginada } from '../../hooks/useListaPaginada'
import { TituloOculto } from '../../componentes/TituloOculto'
import DialogoAgregarCliente from './DialogoAgregarCliente'
import { datosDe, type BorradorCliente as Borrador } from './datosCliente'

type FiltroActivo = '' | '1' | '0'

/** RF-13: clientes. No se borran: se desactivan. Solo el admin edita. S-171: el alta va en una modal. */
export default function Clientes() {
  const qc = useQueryClient()
  const avisos = useAviso()
  const [q, setQ] = useState('')
  const [activo, setActivo] = useState<FiltroActivo>('')
  const [agregando, setAgregando] = useState(false)
  const [editando, setEditando] = useState<{ id: number; datos: Borrador } | null>(null)
  const termino = useDebounce(q.trim())

  const { filas, resultado, info, irA, cargando } = useListaPaginada<Cliente>({
    clave: ['clientes', termino, activo],
    filtros: [q, activo],
    porPagina: { defecto: 25 }, // S-70
    traer: async (pagina, porPagina) => (await api.get<Pagina<Cliente>>('/clientes', {
      params: { q: termino || undefined, activo: activo || undefined, page: pagina, por_pagina: porPagina },
    })).data,
  })
  const refrescar = () => qc.invalidateQueries({ queryKey: ['clientes'] })

  const guardar = useMutation({
    mutationFn: ({ id, datos }: { id: number; datos: Borrador }) => api.patch(`/clientes/${id}`, datosDe(datos)),
    onSuccess: () => { setEditando(null); refrescar() },
  })
  const alternar = useMutation({
    mutationFn: (c: Cliente) => api.patch(`/clientes/${c.id}`, { activo: !c.activo }),
    onSuccess: refrescar,
  })
  useAvisoTexto((guardar.isError || alternar.isError) ? mensajeError(guardar.error ?? alternar.error) : null)

  const activos = filas.filter((c) => c.activo).length
  const campoEdicion = (k: keyof Borrador) => ({
    value: editando?.datos[k] ?? '',
    onChange: (e: { target: { value: string } }) => setEditando((ed) => ed && { ...ed, datos: { ...ed.datos, [k]: e.target.value } }),
  })

  return (
    <div className="pila">
      <TituloOculto>Clientes</TituloOculto>
      <Resumen
        clave="clientes-resumen"
        compacto={(
          <>
            <span><strong>{info ? info.total.toLocaleString('es-CO') : '—'}</strong> clientes</span>
            <span><strong>{resultado ? activos : '—'}</strong> activos</span>
            <span className={resultado && filas.length - activos > 0 ? 'resumen-agotados' : ''}><strong>{resultado ? filas.length - activos : '—'}</strong> inactivos</span>
            <span>Pág. <strong>{info ? `${info.actual}/${info.ultima}` : '—'}</strong></span>
          </>
        )}
      >
        <Medida etiqueta="Clientes" valor={info ? info.total.toLocaleString('es-CO') : '—'} tono="azul" icono="persona" />
        <Medida etiqueta="Activos en esta página" valor={resultado ? activos : '—'} tono="verde" icono="caja" />
        <Medida etiqueta="Inactivos aquí" valor={resultado ? filas.length - activos : '—'} tono="rojo" icono="agotados" />
        <Medida etiqueta="Página" valor={info ? `${info.actual} / ${info.ultima}` : '—'} tono="amarillo" icono="auditoria" />
      </Resumen>

      <section className="tarjeta-pagina">
        <div className="fila-titulo">
          <h2>Listado</h2>
          <div className="acciones">
            <label className="busca">
              <Icono nombre="buscar" />
              <input placeholder="Buscar nombre o documento" aria-label="Buscar clientes" value={q} onChange={(e) => setQ(e.target.value)} />
            </label>
            <select aria-label="Estado" value={activo} onChange={(e) => setActivo(e.target.value as FiltroActivo)}>
              <option value="">Todos</option>
              <option value="1">Activos</option>
              <option value="0">Inactivos</option>
            </select>
            <button type="button" className="primario boton-alta boton-44" onClick={() => setAgregando(true)}>Agregar cliente</button>
          </div>
        </div>
        <div role="region" aria-label="Clientes (desplazable)" tabIndex={0} className="tabla-desplazable">
        <table className="tabla-apilable tabla-clientes">
          <thead><tr><th>Nombre</th><th>Documento</th><th>Teléfono</th><th>Plazo</th><th>Estado</th><th className="boton-fila-columna boton-fila-icono">Acciones</th></tr></thead>
          <tbody>
            {filas.map((c) => editando?.id === c.id ? (
              <tr key={c.id}>
                <td data-etiqueta="Nombre"><input required maxLength={150} aria-label="Nombre" {...campoEdicion('nombre')} /></td>
                <td data-etiqueta="Documento"><input maxLength={30} aria-label="Documento" {...campoEdicion('documento')} /></td>
                <td data-etiqueta="Teléfono"><input maxLength={30} aria-label="Teléfono" inputMode="tel" {...campoEdicion('telefono')} /></td>
                <td data-etiqueta="Plazo (días)"><input type="number" min={0} max={365} required aria-label="Plazo en días" {...campoEdicion('plazo_dias')} /></td>
                <td data-etiqueta="Estado"><span className={c.activo ? 'chip cerrada' : 'chip'}>{c.activo ? 'Activo' : 'Inactivo'}</span></td>
                <td className="celda-accion boton-fila-columna boton-fila-icono"><span className="boton-fila-acciones">
                  <BotonFila
                    variante="guardar"
                    descripcion={`Guardar los cambios de ${c.nombre}`}
                    disabled={guardar.isPending || editando.datos.nombre.trim() === '' || editando.datos.plazo_dias === ''}
                    onClick={() => guardar.mutate(editando)}
                  />
                  <BotonFila variante="cancelar" descripcion={`Cancelar la edición de ${c.nombre}`} onClick={() => { setEditando(null); guardar.reset() }} />
                </span></td>
              </tr>
            ) : (
              <tr key={c.id} className={c.activo ? '' : 'reversado'}>
                <td data-etiqueta="Nombre"><strong className="nombre-fila">{c.nombre}</strong></td>
                <td data-etiqueta="Documento">{c.documento ?? '—'}</td>
                <td data-etiqueta="Teléfono">{c.telefono ?? '—'}</td>
                <td data-etiqueta="Plazo">{c.plazo_dias} días</td>
                <td data-etiqueta="Estado"><span className={c.activo ? 'chip cerrada' : 'chip'}>{c.activo ? 'Activo' : 'Inactivo'}</span></td>
                <td className="celda-accion boton-fila-columna boton-fila-icono"><span className="boton-fila-acciones">
                  <BotonFila variante="ver" soloIcono to={`/cartera/${c.id}`} etiqueta="Ver cartera" descripcion={`Ver cartera de ${c.nombre}`} />
                  <BotonFila
                    variante="editar"
                    soloIcono
                    descripcion={`Editar · ${c.nombre}`}
                    onClick={() => {
                      guardar.reset()
                      setEditando({ id: c.id, datos: { nombre: c.nombre, documento: c.documento ?? '', telefono: c.telefono ?? '', plazo_dias: String(c.plazo_dias) } })
                    }}
                  />
                  <BotonFila
                    variante={c.activo ? 'desactivar' : 'activar'}
                    soloIcono
                    descripcion={`${c.activo ? 'Desactivar' : 'Activar'} · ${c.nombre}`}
                    disabled={alternar.isPending}
                    onClick={() => alternar.mutate(c)}
                  />
                </span></td>
              </tr>
            ))}
            {filas.length === 0 && !cargando && <tr><td colSpan={6} className="vacio">Sin clientes para esta búsqueda.</td></tr>}
          </tbody>
        </table>
        </div>
        <Paginacion pagina={resultado} onCambiar={irA} />
      </section>

      {agregando && (
        <DialogoAgregarCliente
          onCerrar={() => setAgregando(false)}
          onCreado={(nombre) => { setAgregando(false); refrescar(); avisos.mostrar('ok', `Cliente ${nombre} agregado.`, undefined, 5000) }}
        />
      )}
    </div>
  )
}
