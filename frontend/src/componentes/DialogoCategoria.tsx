import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { AvisoPagina } from './AvisoPagina'
import { AxiosError } from 'axios'
import { api, erroresCampo, mensajeError } from '../api/cliente'
import type { Categoria } from '../api/tipos'
import DialogoApilado from './DialogoApilado'
import BotonCancelar from './BotonCancelar'
import { AYUDA_NOMBRE_PRODUCTO, normalizarNombreProducto, sugerirNombreProducto } from '../utilidades/descripcionCategoria'

/** Categoría existente que devuelve el 422 por nombre repetido (S-24). */
function existenteDe(error: unknown): { id: number; nombre: string } | null {
  if (!(error instanceof AxiosError)) return null
  const datos = error.response?.data as { categoria_existente_id?: number; categoria_existente?: string } | undefined
  return datos?.categoria_existente_id ? { id: datos.categoria_existente_id, nombre: datos.categoria_existente ?? '' } : null
}

/**
 * S-24: "Nueva categoría" encima del formulario de referencia. Logística y admin la crean; nace
 * sin código universal (si la crea logística, el backend lo fuerza; activarlo es del admin).
 * S-123: pide el «nombre del producto» en singular (inicio de la descripción de sus referencias); se sugiere a partir del
 * nombre (quitando la «s» o «es» final) y es editable. Lo fijan logística y admin al crear.
 */
export default function DialogoCategoria({ onCreada, onUsar, onCerrar }: {
  onCreada: (categoria: Categoria) => void
  onUsar: (id: number) => void
  onCerrar: () => void
}) {
  const qc = useQueryClient()
  const [nombre, setNombre] = useState('')
  const [producto, setProducto] = useState('')
  /** Mientras no se escriba a mano, el nombre del producto sigue la sugerencia del nombre de la categoría. */
  const [productoEditado, setProductoEditado] = useState(false)

  const crear = useMutation({
    mutationFn: async () => (await api.post<Categoria>('/categorias', { nombre: nombre.trim(), nombre_producto: normalizarNombreProducto(producto) })).data,
    onSuccess: (nueva) => {
      qc.setQueryData<Categoria[]>(['categorias'], (lista) => [...(lista ?? []), nueva].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es')))
      qc.invalidateQueries({ queryKey: ['categorias'] })
      onCreada(nueva)
    },
  })

  const errores = crear.isError ? erroresCampo(crear.error) : {}
  const existente = crear.isError ? existenteDe(crear.error) : null
  const general = crear.isError && Object.keys(errores).length === 0 ? mensajeError(crear.error) : null
  const listo = nombre.trim() !== '' && producto.trim() !== '' && !crear.isPending

  return (
    <DialogoApilado
      titulo="Nueva categoría"
      onCerrar={onCerrar}
      onEnviar={() => { if (listo) crear.mutate() }}
      pie={(
        <>
          <BotonCancelar />
          <button type="submit" className="primario" disabled={!listo}>{crear.isPending ? 'Creando…' : 'Crear y usar'}</button>
        </>
      )}
    >
      <label>
        <span className="etiqueta-campo">Nombre<span className="obligatorio" aria-hidden="true">*</span></span>
        <input
          required
          autoFocus
          maxLength={100}
          value={nombre}
          aria-invalid={!!errores.nombre}
          aria-describedby={errores.nombre ? 'categoria-nombre-error' : 'categoria-nota'}
          onChange={(e) => {
            setNombre(e.target.value)
            if (!productoEditado) setProducto(sugerirNombreProducto(e.target.value))
            crear.reset()
          }}
        />
        {errores.nombre && <small id="categoria-nombre-error" className="ayuda error">{errores.nombre}</small>}
      </label>
      <label>
        <span className="etiqueta-campo">Nombre del producto (singular)<span className="obligatorio" aria-hidden="true">*</span></span>
        <input
          required
          maxLength={60}
          autoComplete="off"
          value={producto}
          aria-invalid={!!errores.nombre_producto}
          aria-describedby="categoria-producto-ayuda"
          onChange={(e) => { setProducto(e.target.value); setProductoEditado(true); crear.reset() }}
        />
        <small id="categoria-producto-ayuda" className={errores.nombre_producto ? 'ayuda error' : 'ayuda'}>{errores.nombre_producto ?? AYUDA_NOMBRE_PRODUCTO}</small>
      </label>
      <p id="categoria-nota" className="ayuda">La categoría nace sin código universal; lo activa el administrador.</p>
      {existente && (
        <div className="aviso atencion" role="alert">
          Ya existe la categoría <strong>{existente.nombre}</strong>.{' '}
          <button type="button" className="enlace" onClick={() => onUsar(existente.id)}>Usar esa categoría</button>
        </div>
      )}
      {general && <AvisoPagina tono="error">{general}</AvisoPagina>}
    </DialogoApilado>
  )
}
