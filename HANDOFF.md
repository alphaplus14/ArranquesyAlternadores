# HANDOFF — Arranques (11-dic-2026)

**Objetivo:** merge con `origin/cesar` y corrección de lo que encontró la revisión móvil.

**Hecho (en `rf-21-modulo-contable`, subido):**
- S-186 la letra del admin con la escala del contable; reportes de revisión en `docs/revisiones/`.
- Merge de `origin/cesar` (11-dic): su layout de lista y su Caja del 4-dic reemplazan nuestros S-172, S-173 (alto) y S-178 (Caja y Cartera); su Venta sin scroll de ventana; limpieza de S-164 en el backend.
- Suites: Pest 1311 (1 omitido), Vitest 1014/1014, lint, build y contraste OK.

**Pendiente:**
- Corregir lo móvil (`docs/revisiones/2026-12-11-responsive-*.md`): aviso de días sin cerrar en Venta, «Registrar abono», «Cerrar venta» en horizontal, letra de casillas en iPhone.
- **S-185** (ventas del Panel = ventas reales de la Caja): rama `agente/panel-ventas-s185`, en espera de confirmar con Natalia cómo cuentan los recaudos. César quitó de la Caja el total «ventas reales del papelito» que esa rama reutilizaba.
- Avisar a César: S-179 a S-181, S-182 a S-186 y los frenos de las cargas.
- Llenar los `[PENDIENTE]` de `docs/legal/`.
