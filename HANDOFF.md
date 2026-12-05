# HANDOFF — Arranques (5-dic-2026, tarde)

**Objetivo:** rediseñar el admin según el boceto y hacer los ajustes que salieran al revisarlo.

**Hecho (en `origin/rf-21-modulo-contable`, `0c92b7f`):**
- Rediseño del admin (S-119): estilos en `admin.css`, bajo `html.app-admin`; menú agrupado; Panel, Caja y listados.
- Campana de alertas (S-158): en la barra, siempre visible, para todos los roles. Tokens `--titulo*` en `:root`.
- Tamaño de las tablas igual en todas según la preferencia (S-70): `--letra-tabla`, `--letra-tabla-sec` y `--letra-tabla-th` en `index.css`.
- Manual del admin en PDF en el escritorio, con el diseño anterior al rediseño. Fuentes en `C:\dev\manual-admin`.

**Pendiente:**
- 2 tests rotos desde el merge de César: `CuadrePorRegistro` y `FiltroMovimientosUnaLinea`.
- Manual: volver a sacar las capturas con el rediseño. Confirmar el cuadre por registro con el dueño.
- Probar en el navegador el mostrador con datos y la campana con un diálogo abierto (el velo la tapa).
- Avisar a César.
- Borrar los worktrees `rediseno-admin`, `campana` y `manual-admin` cuando no hagan falta.

**Verificar:** en `frontend/`, lint, build, test (735/737) y contraste.

**Ojo:** que Cursor no levante Vite mientras haya agentes, porque se pelean por el 5173. `backend/.env` tiene `localhost:5180` en Sanctum.

**Siguiente paso:** revisar en el celular (http://192.168.1.86:5173).
