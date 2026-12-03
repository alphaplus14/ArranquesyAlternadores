import { useSyncExternalStore } from 'react'
import type { Rol } from '../api/tipos'

/**
 * S-151 (provisional): tema claro / oscuro / sistema de la interfaz. Es global del frontend y vive en el navegador
 * (localStorage, por dispositivo): no hay endpoint ni columna. Se escribe `data-tema="oscuro"` en <html> y las
 * variables de index.css hacen el resto. Para habilitarlo a otro rol, agréguelo a ROLES_CON_TEMA (nada más).
 * El admin sigue en claro: su menú no muestra el interruptor y se ignora lo guardado. Sin sesión (pantalla de inicio de
 * sesión) se respeta la preferencia guardada en el dispositivo (por defecto «sistema»); no hay interruptor ahí.
 */
export type PreferenciaTema = 'claro' | 'oscuro' | 'sistema'
export type TemaAplicado = 'claro' | 'oscuro'

export const ROLES_CON_TEMA: Rol[] = ['contable', 'mostrador', 'logistica']
export const PREFERENCIAS_TEMA: PreferenciaTema[] = ['claro', 'oscuro', 'sistema']
/** Misma clave que lee el script de index.html (evita el parpadeo claro → oscuro al cargar). */
export const CLAVE_TEMA = 'tema_ui'
/** «0» si la última sesión era del admin (siempre claro): el script de index.html no aplica el oscuro con él. */
export const CLAVE_TEMA_HABILITADO = 'tema_habilitado'
const CONSULTA_OSCURO = '(prefers-color-scheme: dark)'

export function admiteTema(rol: Rol | null | undefined): boolean {
  return !!rol && ROLES_CON_TEMA.includes(rol)
}

function leer(clave: string): string | null {
  try { return localStorage.getItem(clave) } catch { return null }
}
function escribir(clave: string, valor: string | null) {
  try {
    if (valor === null) localStorage.removeItem(clave)
    else localStorage.setItem(clave, valor)
  } catch { /* sin almacenamiento (modo privado, cuota): el tema vale solo para esta carga */ }
}

export function preferenciaGuardada(): PreferenciaTema {
  const v = leer(CLAVE_TEMA)
  return PREFERENCIAS_TEMA.includes(v as PreferenciaTema) ? (v as PreferenciaTema) : 'sistema'
}

function sistemaOscuro(): boolean {
  try { return typeof matchMedia === 'function' && matchMedia(CONSULTA_OSCURO).matches } catch { return false }
}

/** Qué tema se ve: el elegido; «sistema» sigue la preferencia del sistema operativo. */
export function temaAplicado(p: PreferenciaTema, oscuroDelSistema: boolean): TemaAplicado {
  return p === 'oscuro' || (p === 'sistema' && oscuroDelSistema) ? 'oscuro' : 'claro'
}

/* ───────────── Store ───────────── */

let rolActual: Rol | null = null
let preferencia: PreferenciaTema = 'sistema'
let aplicado: TemaAplicado = 'claro'
const oyentes = new Set<() => void>()
let vigilando = false

function ponerEnHtml(t: TemaAplicado) {
  aplicado = t
  if (t === 'oscuro') document.documentElement.setAttribute('data-tema', 'oscuro')
  else document.documentElement.removeAttribute('data-tema')
}

function resolver() {
  ponerEnHtml(rolActual === null || admiteTema(rolActual) ? temaAplicado(preferencia, sistemaOscuro()) : 'claro')
  oyentes.forEach((fn) => fn())
}

function vigilarSistema() {
  if (vigilando || typeof matchMedia !== 'function') return
  try {
    matchMedia(CONSULTA_OSCURO).addEventListener('change', () => { if (preferencia === 'sistema') resolver() })
    vigilando = true
  } catch { /* navegador sin matchMedia.addEventListener */ }
}

/** Al entrar (/me o login) y al salir: el tema se vuelve a resolver según el rol (el admin, claro; sin sesión, la preferencia). */
export function iniciarTema(rol: Rol | null) {
  rolActual = rol
  preferencia = preferenciaGuardada()
  escribir(CLAVE_TEMA_HABILITADO, rol === null || admiteTema(rol) ? null : '0')
  vigilarSistema()
  resolver()
}

export function elegirTema(p: PreferenciaTema) {
  // Sin sesión (login) también se puede elegir; el admin, no.
  if ((rolActual !== null && !admiteTema(rolActual)) || !PREFERENCIAS_TEMA.includes(p)) return
  preferencia = p
  escribir(CLAVE_TEMA, p)
  resolver()
}

const suscribir = (fn: () => void) => { oyentes.add(fn); return () => { oyentes.delete(fn) } }

/** Interruptor del menú del usuario: `disponible` es false para el admin (no se muestra). */
export function useTema() {
  const pref = useSyncExternalStore(suscribir, () => preferencia)
  const efectivo = useSyncExternalStore(suscribir, () => aplicado)
  const rol = useSyncExternalStore(suscribir, () => rolActual)
  return { preferencia: pref, efectivo, disponible: admiteTema(rol), elegir: elegirTema }
}
