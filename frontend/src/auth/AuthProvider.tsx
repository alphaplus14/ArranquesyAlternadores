import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import { api, pedirCsrf } from '../api/cliente'
import { limpiarCache } from '../api/queryClient'
import type { Rol, Usuario } from '../api/tipos'
import { iniciarPreferencias } from '../preferencias/preferencias'
import { iniciarTema } from '../tema/tema'

interface AuthContexto {
  usuario: Usuario | null
  cargando: boolean
  entrar: (usuario: string, password: string) => Promise<void>
  salir: () => Promise<void>
  /** Refleja en la sesión los datos que devolvió el backend tras editar la cuenta propia. */
  actualizarUsuario: (usuario: Usuario) => void
  tieneRol: (...roles: Rol[]) => boolean
  /** S-122: la sesión acaba de iniciarse (no al recargar): la primera pantalla muestra la franja de días sin cerrar. */
  inicioDeSesion: boolean
  terminarInicioDeSesion: () => void
}

const Contexto = createContext<AuthContexto | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [usuario, setUsuario] = useState<Usuario | null>(null)
  const [cargando, setCargando] = useState(true)
  const [inicioDeSesion, setInicioDeSesion] = useState(false)

  useEffect(() => {
    // S-70: las preferencias de pantalla vienen en la misma respuesta (sin peticiones nuevas).
    api.get<Usuario>('/me')
      .then((r) => { iniciarPreferencias(r.data.rol, r.data.preferencias); iniciarTema(r.data.rol); setUsuario(r.data) })
      .catch(() => { iniciarPreferencias(null); iniciarTema(null); setUsuario(null) })
      .finally(() => setCargando(false))
  }, [])

  const entrar = useCallback(async (usuario: string, password: string) => {
    await pedirCsrf()
    const r = await api.post<Usuario>('/login', { usuario, password })
    limpiarCache() // C1: nada de lo que dejó la sesión anterior
    iniciarPreferencias(r.data.rol, r.data.preferencias)
    iniciarTema(r.data.rol)
    setUsuario(r.data)
    setInicioDeSesion(true)
  }, [])

  const salir = useCallback(async () => {
    try {
      await api.post('/logout')
    } finally {
      // Aunque el servidor responda 401/419 (sesión ya vencida), el cliente no conserva nada de la sesión.
      limpiarCache()
      iniciarPreferencias(null)
      iniciarTema(null)
      setUsuario(null)
      setInicioDeSesion(false)
    }
  }, [])

  const terminarInicioDeSesion = useCallback(() => setInicioDeSesion(false), [])

  // Igual que el backend: el admin entra a todos los módulos.
  const tieneRol = useCallback(
    (...roles: Rol[]) => !!usuario && (usuario.rol === 'admin' || roles.includes(usuario.rol)),
    [usuario],
  )

  return <Contexto.Provider value={{ usuario, cargando, entrar, salir, actualizarUsuario: setUsuario, tieneRol, inicioDeSesion, terminarInicioDeSesion }}>{children}</Contexto.Provider>
}

export function useAuth(): AuthContexto {
  const ctx = useContext(Contexto)
  if (!ctx) throw new Error('useAuth fuera de AuthProvider')
  return ctx
}
