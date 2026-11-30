# HANDOFF — Arranques (29-nov-2026)

**Objetivo:** dejar documentado y cerrado el estado tras el rediseño visual.

**Hecho:** rediseño con la paleta del logo (S-119, solo frontend, integrado en la rama principal). Migraciones con guardas; bcmath en cartera. Push hasta a782acf, sin el rediseño.

**Pendiente:**
- QA final en navegador.
- Decidir selectores de Inventario (S-91 frente a S-116/S-109) y si el mostrador ve el costo (S-71).
- Revisar `App\Support\Antiguedad` (usa float).
- Borrar worktrees de agentes ya integrados.
- Push del rediseño.

**Decisiones:** rojo logo es la paleta por defecto (se guarda `null`; backend con 6 claves). Aspecto exacto: presentación, sin supuesto nuevo.

**Archivos:** `docs/supuestos.md` (S-119, S-70), `CLAUDE.md` (regla 16), `frontend/README.md`.

**Verificar:** `npm run test:contraste`; `git log --oneline a782acf..HEAD`.

**Siguiente paso:** QA, luego push.
