import { useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { api, erroresCampo, mensajeError } from '../../api/cliente'
import type { Rol } from '../../api/tipos'
import { normalizarUsuario, USUARIO_MAX, USUARIO_MIN } from '../../auth/nombreUsuario'
import { AvisoPagina } from '../../componentes/AvisoPagina'
import BotonCancelar from '../../componentes/BotonCancelar'
import Dialogo, { DialogoSeccion } from '../../componentes/Dialogo'
import { ROL, ROLES } from './rolesUsuario'

interface Datos { name: string; usuario: string; password: string; rol: Rol }

/**
 * S-171: alta de una cuenta en modal, desde el botón «Agregar usuario» de Usuarios del admin.
 * Mismo POST /usuarios y mismos datos de antes (nombre, usuario, contraseña y rol). «Repita la
 * contraseña» solo se compara aquí: si no coincide, se avisa y no se envía. Un 422 se muestra junto a
 * su campo y la modal sigue abierta; al guardar bien, quien la abrió la cierra y refresca el listado.
 */
export default function DialogoAgregarUsuario({ onCerrar, onCreado }: {
  onCerrar: () => void
  /** Recibe el nombre guardado, para la confirmación. */
  onCreado: (nombre: string) => void
}) {
  const [f, setF] = useState<Datos>({ name: '', usuario: '', password: '', rol: 'mostrador' })
  const [repetida, setRepetida] = useState('')
  const [intento, setIntento] = useState(false)
  const crear = useMutation({
    mutationFn: (datos: Datos) => api.post('/usuarios', datos),
    onSuccess: (_r, datos) => onCreado(datos.name.trim()),
  })
  const errores = crear.isError ? erroresCampo(crear.error) : {}
  const general = crear.isError && Object.keys(errores).length === 0 ? mensajeError(crear.error) : null
  const distintas = repetida !== f.password
  const listo = f.name.trim() !== '' && f.usuario !== '' && f.password !== '' && repetida !== '' && !crear.isPending
  const cambiar = (datos: Partial<Datos>) => { setF({ ...f, ...datos }); crear.reset() }
  const ayuda = (k: keyof Datos) => errores[k] ? `usuario-${k}-error` : undefined

  return (
    <Dialogo
      titulo="Agregar usuario"
      onCerrar={onCerrar}
      pendiente={crear.isPending}
      onEnviar={() => {
        if (!listo) return
        setIntento(true)
        if (!distintas) crear.mutate(f)
      }}
      pie={(
        <>
          <BotonCancelar />
          <button type="submit" className="primario" disabled={!listo}>{crear.isPending ? 'Guardando…' : 'Agregar usuario'}</button>
        </>
      )}
    >
      <DialogoSeccion>
        <p className="nota-obligatorio">Los campos con <span className="obligatorio">*</span> son obligatorios.</p>
        <label>
          <span className="etiqueta-campo">Nombre<span className="obligatorio" aria-hidden="true">*</span></span>
          <input required autoFocus maxLength={255} autoComplete="off" value={f.name} aria-invalid={!!errores.name} aria-describedby={ayuda('name')} onChange={(e) => cambiar({ name: e.target.value })} />
          {errores.name && <small id="usuario-name-error" className="ayuda error">{errores.name}</small>}
        </label>
        <label>
          <span className="etiqueta-campo">Usuario<span className="obligatorio" aria-hidden="true">*</span></span>
          <input
            required
            maxLength={USUARIO_MAX}
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            value={f.usuario}
            aria-invalid={!!errores.usuario}
            aria-describedby={ayuda('usuario') ?? 'usuario-usuario-ayuda'}
            onChange={(e) => cambiar({ usuario: normalizarUsuario(e.target.value) })}
          />
          {errores.usuario
            ? <small id="usuario-usuario-error" className="ayuda error">{errores.usuario}</small>
            : <small id="usuario-usuario-ayuda" className="ayuda">Con este nombre inicia sesión: de {USUARIO_MIN} a {USUARIO_MAX} caracteres; solo letras sin tilde, números, punto, guion o guion bajo.</small>}
        </label>
        <label>
          <span className="etiqueta-campo">Contraseña<span className="obligatorio" aria-hidden="true">*</span></span>
          <input
            type="password"
            required
            minLength={8}
            autoComplete="new-password"
            value={f.password}
            aria-invalid={!!errores.password}
            aria-describedby={ayuda('password') ?? 'usuario-password-ayuda'}
            onChange={(e) => cambiar({ password: e.target.value })}
          />
          {errores.password
            ? <small id="usuario-password-error" className="ayuda error">{errores.password}</small>
            : <small id="usuario-password-ayuda" className="ayuda">Mínimo 8 caracteres.</small>}
        </label>
        <label>
          <span className="etiqueta-campo">Repita la contraseña<span className="obligatorio" aria-hidden="true">*</span></span>
          <input
            type="password"
            required
            autoComplete="new-password"
            value={repetida}
            aria-invalid={intento && distintas}
            aria-describedby={intento && distintas ? 'usuario-repetida-error' : undefined}
            onChange={(e) => { setRepetida(e.target.value); crear.reset() }}
          />
          {intento && distintas && <small id="usuario-repetida-error" className="ayuda error">Las dos contraseñas no coinciden. Escríbalas de nuevo, iguales.</small>}
        </label>
        <label>
          <span className="etiqueta-campo">Rol<span className="obligatorio" aria-hidden="true">*</span></span>
          <select required value={f.rol} aria-invalid={!!errores.rol} aria-describedby={ayuda('rol')} onChange={(e) => cambiar({ rol: e.target.value as Rol })}>
            {ROLES.map((r) => <option key={r} value={r}>{ROL[r]}</option>)}
          </select>
          {errores.rol && <small id="usuario-rol-error" className="ayuda error">{errores.rol}</small>}
        </label>
        {general && <AvisoPagina tono="error">{general}</AvisoPagina>}
      </DialogoSeccion>
    </Dialogo>
  )
}
