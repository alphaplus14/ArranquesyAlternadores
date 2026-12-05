import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { QueryClientProvider } from '@tanstack/react-query'
import { queryClient } from './api/queryClient'
import { AuthProvider, useAuth } from './auth/AuthProvider'
import { AvisosProvider } from './componentes/Avisos'
import App from './App'
import '@fontsource/barlow-semi-condensed/latin-500.css'
import '@fontsource/barlow-semi-condensed/latin-600.css'
import '@fontsource/barlow-semi-condensed/latin-700.css'
import './fuentes.css'
import './index.css'
// S-119: aspecto del administrador (solo bajo html.app-admin). Va después de index.css para ganar en el orden.
import './admin.css'

// Cada pantalla es un paquete aparte (App.tsx) y `vite build` borra los del despliegue anterior: una
// pestaña abierta desde antes ya no encuentra el de la pantalla que abre. Se recarga para traer la
// versión vigente, a lo sumo una vez cada 10 s para no entrar en un ciclo si el paquete de verdad falta.
const CLAVE_RECARGA = 'recarga-por-paquete'
window.addEventListener('vite:preloadError', (evento) => {
  const ahora = Date.now()
  let ultima = 0
  try {
    ultima = Number(sessionStorage.getItem(CLAVE_RECARGA)) || 0
    sessionStorage.setItem(CLAVE_RECARGA, String(ahora))
  } catch { /* sin sessionStorage se recarga igual */ }
  if (ahora - ultima < 10_000) return
  evento.preventDefault()
  window.location.reload()
})

/** Las alertas y avisos son de la sesión: al cambiar de usuario o cerrar sesión se descartan. */
function ConAvisos() {
  const { usuario } = useAuth()
  return <AvisosProvider sesion={usuario?.id ?? null}><App /></AvisosProvider>
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <AuthProvider>
          <ConAvisos />
        </AuthProvider>
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
)
