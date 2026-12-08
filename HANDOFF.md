# HANDOFF — Arranques (7-dic-2026, noche)

**Objetivo:** campana del admin con todas las alertas + historial de actividad (S-166); rediseño de Configuración y del Comparativo.

**Hecho (local en `rf-21-modulo-contable`, sin push):**
- Configuración rediseñada (`f2388ff`): grupos, índice, valor actual, confirmación en base y cuadre.
- Comparativo rediseñado (`1934580`): leyenda de meses, icono/acento por bloque, jerarquía; variación neutra (S-147).
- Frontend: 838/839 (falla solo `FiltroMovimientosUnaLinea`, previo). Lint 0 errores, build OK, contraste OK.

**Pendiente:**
- Revisar e integrar `agente/campana-actividad` (7 commits, S-166; reporte en `C:\dev\arranques-wt\campana-actividad-REPORTE.md`). Rebase sobre `rf-21`, correr Pest + Vitest, `revisor-reglas`.
- S-162 duplicada en `docs/supuestos.md` (merge con César).
- Probar en navegador Configuración y Comparativo (también Devoluciones, comparte CSS).
- Borrar worktrees integrados (39 viejos + `config-diseno`, `comparativo-diseno`).

**Ojo:** paginación subida a 10 GB; memoria justa con varios agentes.

**Siguiente paso:** revisar el reporte de la campana e integrarla.
