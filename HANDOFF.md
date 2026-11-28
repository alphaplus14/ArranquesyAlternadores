# HANDOFF — Arranques (28-nov-2026)

**Objetivo:** integrar en `cesar` la rama `agente/backend-s88-tests` de Franklin.

**Hecho:** merge de `origin/agente/backend-s88-tests` en `cesar`: cartera con período (S-102), desglose del universal fijo en Inventario (S-103), avisos que se cierran solos con barra de tiempo y `AvisoPagina` (S-65), dueño de las billeteras oculto al mostrador (S-88), menú del admin desplegado (S-70), historial de ajustes y ajustes de Compras, Agotados y Costos. El S-102 de César (anular abonos de hoy) pasó a **S-104**.

**Decisión de César (28-nov-2026):** se conserva **S-100**: el motivo de la apertura de caja es obligatorio solo si el valor difiere del arrastre o si se modifica un cambio manual; opcional el primer día; igual al arrastre sin cambio previo no crea fila. Se revirtió el «motivo siempre obligatorio» de S-84 (commits 0a046fe y 7bf4a34 de Franklin) en `CajaService::fijarApertura`, `CierreDia.tsx` (`DialogoApertura`), las pruebas (`S100MotivoAperturaTest` vuelve; se quita `S84MotivoAperturaSiempreTest`), `CLAUDE.md`, la adenda v1.2 (criterio 5) y `docs/supuestos.md` (S-49, S-84, S-100).

**Archivos:** los del merge; `HANDOFF.md`.

**Verificar:** `cd backend && php artisan test --parallel`; `cd frontend && npm run lint && npm run build && npx vitest run`.

**Siguiente paso:** avisar a Franklin de que S-100 se mantiene y de la renumeración (S-104).
