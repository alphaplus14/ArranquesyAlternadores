# HANDOFF — Arranques (10-dic-2026, noche)

**Objetivo:** revisión senior, correcciones, cebra en el admin y merge con `origin/cesar`.

**Hecho (en `rf-21-modulo-contable`, subido):**
- S-182 cebra en todas las tablas del admin.
- Correcciones de la revisión Opus (`C:\dev\arranques-wt\revision-opus-REPORTE.md`): `datos:reiniciar` y su suite `Comandos` (B-01/B-02), filtro de Movimientos (B-04), S-183 saldo cargado fuera de «Ventas a crédito», S-184 frenos de `terceros:importar`/`cartera:importar`, actividad sin ruido en cargas y seeders, pruebas reforzadas y detalles de pantalla (B-10 a B-17).
- Merge de `origin/cesar` (`30cde7f`): en los choques quedó el diseño de César (Cartera, listas del contable, «Ver» con modal); se restauraron el tono de los botones de icono y los avisos por el centro de alertas.
- Suites: Pest 1311 (1 omitido), Vitest 1004/1004, lint, build y contraste OK. Sin fallas.

**Pendiente:**
- Avisar a César: renumeración S-179 a S-181, S-183, S-184 y la restauración de alertas tras su merge.
- Llenar los `[PENDIENTE]` de `docs/legal/`.
- Decidir con el contador: calidad de la carga de cartera (reporte, sección 5).
- Sugerencias del reporte: peso de logos e `index.css`, filtros de Actividad en móvil, Comparativo con backend.

**Siguiente paso:** avisar a César y probar en navegador con datos reales.
