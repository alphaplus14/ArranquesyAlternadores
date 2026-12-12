# HANDOFF — Arranques (12-dic-2026)

**Hecho (en `rf-21-modulo-contable`, subido):**
- Correcciones móviles: S-189 (mostrador, Cartera, contable) y S-190 (comunes, admin, logística). Reportes en `docs/revisiones/`.
- Merge de `origin/cesar` (12-dic): novedades del contable en la campana (S-185 de César), saldos iniciales sin contar como compras (S-183) y su confirmación de que el recaudo no suma a la meta (S-164).
- Tuyo en paralelo: S-187 información legal detrás de un escudo y actividad por páginas (S-180).
- Suites: Pest 1317 (1 omitido), Vitest 1021/1021, lint, build y contraste OK.

**Pendiente:**
- **Ventas del Panel = ventas reales de la Caja:** rama `agente/panel-ventas-s185`. César ya usa S-185 para otro tema: renumerarla (S-191) antes de integrar. Ya está confirmado que el recaudo no suma.
- Móvil sin corregir: Inventario con tarjetas de alto fijo y segmentos que se desplazan; probar en iPhone y Android reales.
- `backend/database/seeders/ActividadSeeder.php` sin guardar (tuyo).
- Avisar a César de S-179 a S-181, S-182 a S-186, S-189, S-190 y los frenos de las cargas.
- Llenar los `[PENDIENTE]` de `docs/legal/`.
