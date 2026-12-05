# HANDOFF — Arranques (5-dic-2026)

**Objetivo:** rediseñar el frontend del admin (Panel de gestión y su navegación).

**Hecho (todo en `origin/rf-21-modulo-contable`; no existe rama `frank`):**
- `5ba8289`: tablas del panel paginadas (más vendidos, reabastecer, rotación) y variación de unidades en el resumen; panel, caja y listados con el diseño nuevo.
- `356ff5a`: merge de `origin/cesar` (cuadre de caja nuevo, S-161 y S-162; su S-160 quedó como S-162) sin perder el frontend de esta rama.
- `0096bc2`: `.cursor/rules/design-rules.mdc` con las reglas de diseño del admin: botones sólidos, tablas paginadas, íconos en «Acciones», bordes redondeados y responsive.

**Pendiente:**
- Correr las dos suites tras el merge: no se verificó y MySQL 3307 estaba apagado.
- Aplicar las reglas de diseño al resto del admin. Falta confirmar el detalle del botón «Ver informe».
- Decidir si los mensajes dicen «ingreso» o «compra».
- Fechas de caja en dd/mm/aaaa.
- Franja S-122 y S-128: acordarla con César.
- Worktree `inventario-linea`: tiene `index.css` sin commit; parecen restos.

**Verificar:** `C:\mysql8\iniciar-mysql.cmd`; backend `bash .claude/scripts/agentes.sh tests --parallel` (antes 1181 ✓); en `frontend/`: `npm run lint && npm run build && npm test && npm run test:contraste` (antes 681 ✓).

**Siguiente paso:** correr las suites y seguir con el rediseño.
