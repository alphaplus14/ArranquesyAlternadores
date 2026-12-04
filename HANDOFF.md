# HANDOFF — Arranques (4-dic-2026)

**Objetivo:** rediseñar el frontend del admin (Panel de gestión y su navegación). Va en dos fases: propuesta y después implementación.

**Hecho (3-dic, integrado en `rf-21-modulo-contable`):**
- S-158: alertas por el centro de alertas y Tab de los diálogos.
- S-159: páginas legales públicas, borradores por revisar con abogado.
- S-160: mensajes para personal no técnico; validación en español en `backend/lang/es`; regla 22.

**En curso:** agente en `C:\dev\arranques-wt\diseno-admin` (rama `agente/diseno-admin`, base 442213b), en fase de propuesta, sin código. Deja diagnóstico, dirección A y B y capturas en la carpeta `propuesta-admin` del scratchpad de la sesión. El dueño elige una dirección y luego se implementa. Lo que molesta: los gráficos, que se ve anticuado y que no se lee rápido.

**Pendiente:**
- Decidir «ingreso» o «compra» en los mensajes.
- Fechas de caja en dd/mm/aaaa.
- Franja S-122 y S-128: acordarlas con César.
- 33 worktrees viejos (se dejan).
- Push y aviso a César: 78 commits.

**Verificar:** backend `bash .claude/scripts/agentes.sh tests --parallel` (1181 ✓, 1 saltado). En `frontend/`: `npm run lint && npm run build && npm test && npm run test:contraste` (681 ✓).

**Siguiente paso:** revisar la propuesta y elegir la dirección.
