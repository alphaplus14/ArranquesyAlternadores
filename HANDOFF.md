# HANDOFF — Arranques (28-nov-2026)

**Objetivo:** documentar lo que el código ya citaba o hacía sin fila en `docs/supuestos.md`.

**Hecho (solo docs, sin push):** filas S-109 (orden por edición y filtros), S-110 (cuentas que pagan a proveedores), S-111 (DV del NIT; S-29 marca el reemplazo), S-112 a S-117 (tablas con scroll, barras en una línea, `q` en Agotados, Movimientos, Inventario sin IVA, logout). CLAUDE.md: reglas 6, 16 y 17 y pendientes 8 y 9.

**Pendiente:**
- Confirmar S-86 y S-95 con el contador; S-105 y S-106 (hoy S-108) con el usuario; S-109 a S-111 son provisionales.
- Pruebas en navegador de esta ronda: no hechas.
- Consulta externa del nombre por NIT: no implementada, decide el dueño.

**Decisiones:** numeración desde S-111 (último de César: S-108); no se duplicó S-102 ni S-103.

**Aviso:** `origin/cesar` (58d47e2) quita de Inventario los selectores Orden, Existencia y Tipo. Choca con S-116 y S-109; al integrar, decidir y ajustar esas filas.

**Verificar:** `git log -12 --oneline`; `grep -c "^| S-" docs/supuestos.md`.

**Siguiente paso:** integrar con `origin/cesar` resolviendo `docs/supuestos.md`.
