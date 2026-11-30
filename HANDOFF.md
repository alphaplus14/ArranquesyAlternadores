# HANDOFF — Arranques (29-nov-2026)

**Objetivo:** corregir el centro de alertas (S-120) tras la revisión de 3 revisores.

**Hecho:** anuncios sin pérdidas, cambio de texto/tono, `espera` acotada, limpieza al cambiar de usuario, Tab y Escape con diálogos, campana que sube, apertura automática de atención persistente, regiones vivas, contraste de la campana, Login inline, Filtro activo y Agotados a `<Alerta>`. Docs: S-120, regla 21, README «Alertas».

**Pendiente:** QA humano; revisar Ajustes (saldo previsto, se queda); mezclar y renumerar.

**Decisiones:** con diálogo abierto no se abre el panel solo (vista previa). Agotados: una alerta resumen más la marca por fila.

**Archivos:** `CentroAlertas.tsx`, `Avisos.tsx`, `foco.ts`, `useAutoCierre.ts`, `Login.tsx`, `index.css`, `main.tsx`, tests nuevos.

**Verificar:** `npm run lint && npm run build && npm test && npm run test:contraste` en `frontend/`.

**Siguiente paso:** integrar rama `agente/alertas-correcciones`.
