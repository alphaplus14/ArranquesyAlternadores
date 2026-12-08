# HANDOFF — Arranques (8-dic-2026, noche)

**Objetivo:** campana con actividad, merge de `origin/cesar`, numeración, tipografía y altas en modal.

**Hecho (local en `rf-21-modulo-contable`, sin push):**
- Campana con actividad: **S-168** (César ya usaba S-165 y S-166).
- Merge de `origin/cesar` (`3b2005e`). Torno pasa a **S-167**; la S-162 duplicada, a **S-169**. Equivalencias con César en `CLAUDE.md`.
- **S-170** una sola fuente (Segoe UI) en todos los roles y barra del admin sin líneas; regla 23 y `tipografia.test.ts`. **S-171** «Agregar usuario/cliente» en modal.
- Suites: Pest 1244 (1 omitido); Vitest 912/913 (falla `FiltroMovimientosUnaLinea`, previa); lint, build y contraste OK.

**Pendiente:**
- Push de `rf-21` y avisar a César de S-167, S-168, S-169 y la tabla de equivalencias.
- Probar en navegador: campana y Actividad, Configuración, Comparativo, Agotados, Panel (cifras con Segoe UI), barra superior y las modales de Usuarios y Clientes.
- Quitar `@fontsource*` de `package.json` (sin uso) y la cabecera fija de Costos por producto (previa).
- Menores anotados: rehash de contraseña deja evento; «papelito anterior» no filtra anulados a mano.
- Arreglar `FiltroMovimientosUnaLinea.test.tsx`.

**Siguiente paso:** pruebas en navegador y decidir el push.
