# HANDOFF — Arranques (8-dic-2026, noche)

**Objetivo:** integrar la campana con actividad, traer `origin/cesar` y ordenar la numeración.

**Hecho (local en `rf-21-modulo-contable`, sin push):**
- Campana del admin con actividad integrada como **S-168** (era S-166; César ya usaba S-165 y S-166). Correcciones de la revisión: tope «99+», `default` en caja, rótulos `solo-lector`.
- Merge de `origin/cesar` (`3b2005e`): Agotados, Estado de cuenta, `admin.css` y supuestos resueltos. Servicio de torno pasa a **S-167**; la S-162 duplicada («Registrar ingreso») pasa a **S-169**. Equivalencias con César en `CLAUDE.md` (nota de numeración).
- Suites: Pest 1244 en verde (1 omitido); Vitest 890/891 (falla `FiltroMovimientosUnaLinea`, previa); lint 0 errores; build y contraste OK.
- Worktrees integrados borrados.
- **S-170** una sola fuente (Segoe UI) en todos los roles y barra del admin sin líneas; regla 23 y `tipografia.test.ts`. **S-171** «Agregar usuario/cliente» en modal. Vitest 912/913.

**Pendiente:**
- Push de `rf-21` y avisar a César de S-167, S-168, S-169 y la tabla de equivalencias.
- Probar en navegador: campana y Actividad, Configuración, Comparativo, Agotados, Panel (cifras con Segoe UI), barra superior y las modales de Usuarios y Clientes.
- Quitar `@fontsource*` de `package.json` (sin uso) y la cabecera fija de Costos por producto (previa).
- Menores anotados: rehash de contraseña deja evento; «papelito anterior» no filtra anulados a mano.
- Arreglar `FiltroMovimientosUnaLinea.test.tsx`.

**Siguiente paso:** pruebas en navegador y decidir el push.
