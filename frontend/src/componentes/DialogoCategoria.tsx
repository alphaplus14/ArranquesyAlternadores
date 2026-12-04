import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { AvisoPagina } from './AvisoPagina'
import { AxiosError } from 'axios'
import { api, erroresCampo, mensajeError } from '../api/cliente'
import type { Categoria } from '../api/tipos'
import DialogoApilado from './DialogoApilado'
import BotonCancelar from './BotonCancelar'
import { AYUDA_NOMBRE_PRODUCTO, AYUDA_UNIVERSAL, normalizarNombreProducto } from '../utilidades/descripcionCategoria'

/** Categoría existente que devuelve el 422 por nombre repetido (S-24). */
function existenteDe(error: unknown): { id: number; nombre: string } | null {
  if (!(error instanceof AxiosError)) return null
  const datos = error.response?.data as { categoria_existente_id?: number; categoria_existente?: string } | undefined
  return datos?.categoria_existente_id ? { id: datos.categoria_existente_id, nombre: datos.categoria_existente ?? '' } : null
}

/**
 * S-24, S-138: crear o editar una categoría en una modal (la usa «Nueva categoría» / «Editar» de Proveedores y categorías
 * y «+ Crear categoría» desde la referencia). Con `categoria` edita; sin ella crea. Admin y logística.
 * S-123: pide el «nombre del producto» en singular (inicio de la descripción de sus referencias), independiente del
 * nombre de la categoría: no se autocompleta. S-138: casilla «Admite código universal»; el 422 al quitarla con
 * universales se muestra bajo la casilla. Al crear desde la referencia el botón es «Crear y usar».
 */
export default function DialogoCategoria({ categoria, onCreada, onGuardada, onUsar, textoCrear = 'Crear y usar', textoUsar = 'Usar esa categoría', onCerrar }: {
  /** Con categoría, edita; sin ella, crea. */
  categoria?: Categoria
  onCreada?: (categoria: Categoria) => void
  onGuardada?: (categoria: Categoria) => void
  onUsar?: (id: number) => void
  textoCrear?: string
  textoUsar?: string
  onCerrar: () => void
}) {
  const qc = useQueryClient()
  const editando = categoria !== undefined
  const [nombre, setNombre] = useState(categoria?.nombre ?? '')
  const [producto, setProducto] = useState(categoria?.nombre_producto ?? '')
  const [admite, setAdmite] = useState(categoria?.admite_codigo_universal ?? false)

  const guardar = useMutation({
    mutationFn: async () => {
      const datos = { nombre: nombre.trim(), nombre_producto: normalizarNombreProducto(producto), admite_codigo_universal: admite }
      return (editando
        ? await api.patch<Categoria>(`/categorias/${categoria.id}`, datos)
        : await api.post<Categoria>('/categorias', datos)).data
    },
    onSuccess: (guardada) => {
      qc.setQueryData<Categoria[]>(['categorias'], (lista) => [...(lista ?? []).filter((c) => c.id !== guardada.id), guardada].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es')))
      qc.invalidateQueries({ queryKey: ['categorias'] })
      if (editando) onGuardada?.(guardada)
      else onCreada?.(guardada)
    },
  })

  const errores = guardar.isError ? erroresCampo(guardar.error) : {}
  const existente = guardar.isError ? existenteDe(guardar.error) : null
  const general = guardar.isError && Object.keys(errores).length === 0 ? mensajeError(guardar.error) : null
  const listo = nombre.trim() !== '' && producto.trim() !== '' && !guardar.isPending
  const cambia = <T,>(poner: (v: T) => void) => (v: T) => { poner(v); guardar.reset() }

  return (
    <DialogoApilado
      titulo={editando ? 'Editar categoría' : 'Nueva categoría'}
      onCerrar={onCerrar}
      onEnviar={() => { if (listo) guardar.mutate() }}
      pie={(
        <>
          <BotonCancelar />
          <button type="submit" className="primario" disabled={!listo}>{guardar.isPending ? 'Guardando…' : editando ? 'Guardar' : textoCrear}</button>
        </>
      )}
    >
      <label className="campo-modal">
        <span className="etiqueta-campo">Nombre<span className="obligatorio" aria-hidden="true">*</span></span>
        <input
          required
          autoFocus
          maxLength={100}
          value={nombre}
          aria-invalid={!!errores.nombre}
          aria-describedby={errores.nombre ? 'categoria-nombre-error' : undefined}
          onChange={(e) => cambia(setNombre)(e.target.value)}
        />
        {errores.nombre && <small id="categoria-nombre-error" className="ayuda error">{errores.nombre}</small>}
      </label>
      {existente && (
        <div className="aviso atencion" role="alert">
          Ya existe la categoría <strong>{existente.nombre}</strong>.{' '}
          {onUsar && <button type="button" className="enlace" onClick={() => onUsar(existente.id)}>{textoUsar}</button>}
        </div>
      )}
      <label className="campo-modal">
        <span className="etiqueta-campo">Nombre del producto (singular)<span className="obligatorio" aria-hidden="true">*</span></span>
        <input
          required
          maxLength={60}
          autoComplete="off"
          value={producto}
          aria-invalid={!!errores.nombre_producto}
          aria-describedby="categoria-producto-ayuda"
          onChange={(e) => cambia(setProducto)(e.target.value)}
        />
        <small id="categoria-producto-ayuda" className={errores.nombre_producto ? 'ayuda error' : 'ayuda'}>{errores.nombre_producto ?? AYUDA_NOMBRE_PRODUCTO}</small>
      </label>
      <div className="campo-modal">
        <label className="casilla campo-casilla">
          <input
            type="checkbox"
            checked={admite}
            aria-invalid={!!errores.admite_codigo_universal}
            aria-describedby="categoria-universal-ayuda"
            onChange={(e) => cambia(setAdmite)(e.target.checked)}
          />
          Admite código universal
        </label>
        <small id="categoria-universal-ayuda" className={errores.admite_codigo_universal ? 'ayuda error' : 'ayuda'}>{errores.admite_codigo_universal ?? AYUDA_UNIVERSAL}</small>
      </div>
      {general && <AvisoPagina tono="error">{general}</AvisoPagina>}
    </DialogoApilado>
  )
}
