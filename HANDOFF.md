# HANDOFF — Arranques (3-dic-2026)

**Objetivo:** dejar en verde y documentada la rama tras mezclar `origin/cesar` (d579bc6).

**Hecho:** documentación del centro de alertas restaurada como S-158 (fila, regla 21, sección del README; César ya usaba S-120). Tab de los diálogos vuelve a alcanzar el centro. Tests de Layout, S-123 y Recaudo arreglados; setup de Vitest para Node 25. Ramas `panel-*` y `diseno-logi` descartadas (panel en pestañas: 5ba7255).

**Pendiente:**
- Alinear con la regla 21 lo que el merge devolvió a `div.aviso` (Productos, Cartera, IngresoDetalle) y las pantallas nuevas de César (FranjaDiasSinCerrar, IngresoRapido, ResultadoDia, Configuración, Catálogos, diálogos de abono). La franja S-122 es diseño de César: acordarlo con él.
- `agente/legal-datos` sin decidir. 33 worktrees integrados por borrar.
- Push y aviso a César: 50 commits tuyos (28-nov a hoy) no están en `cesar`.

**Archivos:** CLAUDE.md, docs/supuestos.md, frontend/README.md, Dialogo.tsx, foco.ts, index.css, 5 tests, configuracionPruebas.ts, vitest.config.ts.

**Verificar:** backend `bash .claude/scripts/agentes.sh tests --parallel` (1166 ✓, 1 saltado); en `frontend/` `npm run lint && npm run build && npm test && npm run test:contraste` (643 ✓).

**Siguiente paso:** decidir la alineación de alertas.
