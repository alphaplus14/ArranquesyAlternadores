import { defineConfig, loadEnv, searchForWorkspaceRoot } from 'vite'
import react from '@vitejs/plugin-react'

// Sanctum SPA: el proxy deja API y frontend en el mismo origen, así las cookies de sesión viajan solas.
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const backend = env.BACKEND_URL || 'http://localhost:8000'

  return {
    plugins: [react()],
    server: {
      port: 5173,
      // S-159: los textos legales viven en docs/legal/ (fuera de frontend/) y se importan con `?raw`. Al fijar
      // fs.allow, Vite ya no agrega solo la raíz del proyecto: se pone a mano, y de afuera solo docs/legal (no todo
      // el repositorio, ni backend/). `vite build` no usa esta opción: incrusta el texto en el paquete.
      fs: { allow: [searchForWorkspaceRoot(process.cwd()), '../docs/legal'] },
      proxy: {
        '/api': { target: backend, changeOrigin: false },
        '/sanctum': { target: backend, changeOrigin: false },
      },
    },
  }
})
