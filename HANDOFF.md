# HANDOFF — Arranques (8-dic-2026, tarde)

**Objetivo:** integrar la campana con actividad, traer `origin/cesar` y ordenar la numeración.

**Hecho (local en `rf-21-modulo-contable`, sin push):**
- Campana del admin con actividad integrada como **S-168** (era S-166; César ya usaba S-165 y S-166). Correcciones de la revisión: tope «99+», `default` en caja, rótulos `solo-lector`.
- Merge de `origin/cesar` (`3b2005e`): Agotados, Estado de cuenta, `admin.css` y supuestos resueltos. Servicio de torno pasa a **S-167**; la S-162 duplicada («Registrar ingreso») pasa a **S-169**. Equivalencias con César en `CLAUDE.md` (nota de numeración).
- Suites: Pest 1244 en verde (1 omitido); Vitest 890/891 (falla `FiltroMovimientosUnaLinea`, previa); lint 0 errores; build y contraste OK.
- Worktrees integrados borrados.

**Pendiente:**
- Push de `rf-21` y avisar a César de S-167, S-168, S-169 y la tabla de equivalencias.
- Probar en navegador: campana y pantalla Actividad (admin), Configuración, Comparativo, Agotados agrupado.
- Menores anotados: rehash de contraseña deja evento; «papelito anterior» no filtra anulados a mano.
- Arreglar `FiltroMovimientosUnaLinea.test.tsx`.

**Siguiente paso:** pruebas en navegador y decidir el push.
