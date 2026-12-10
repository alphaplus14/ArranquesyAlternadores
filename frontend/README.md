# Frontend — SPA de inventario (React + Vite + TypeScript)

Consume la API del [backend](../backend/README.md). Ver el [README raíz](../README.md) para el panorama general.

## Puesta en marcha

```bash
npm install
cp .env.example .env     # opcional: BACKEND_URL si el backend no está en http://localhost:8000
npm run dev              # http://localhost:5173
npm run build            # tsc + build de producción en dist/
npm run lint
npm test                # Vitest: pruebas unitarias de lógica pura y hooks (jsdom), *.test.ts(x) junto al código
```

En desarrollo, Vite hace proxy de `/api` y `/sanctum` hacia el backend. Así, frontend y API comparten origen y las cookies de sesión de Sanctum funcionan sin CORS.

## Arquitectura

```
src/
  api/          cliente.ts (axios + CSRF de Sanctum, mensajeError) y tipos.ts (contratos de la API)
  auth/         AuthProvider: sesión actual y tieneRol()
  hooks/        useScanner (RF-12: ráfaga < 30 ms + Enter = escaneado; modo multilínea para el QR, RF-04), catálogos en caché, debounce
  componentes/  piezas compartidas: Layout (menú por rol) y Paginacion
  paginas/      una carpeta por módulo, igual que los roles del backend
    mostrador/  Venta (RF-06, RF-07, RF-12)
    logistica/  Ingresos, IngresoDetalle (RF-05, RF-09, RF-10), IngresoQr (RF-04), Etiquetas (RF-03)
    admin/      Referencias (RF-01), Universales y su desglose (RF-02), Proveedores y categorías (`Catalogos.tsx`), Usuarios, Auditoría (RF-11), Actividad (S-168: historial de lo que hacen los usuarios; también en la pestaña «Actividad» de la campana, `componentes/actividad/`)
    Agotados    común a todos los roles (RF-08)
  App.tsx       rutas protegidas por rol (el backend vuelve a validar cada endpoint)
```

Reglas:

- **Estado del servidor solo con TanStack Query**: nada de copiar respuestas de la API a estados globales.
- **Toda llamada HTTP pasa por `api/cliente.ts`**, y los tipos de respuesta viven en `api/tipos.ts`.
- **El frontend no decide reglas de negocio** (existencias, permisos, reversos): las muestra. Quien manda es el backend.
- **La configuración del dominio no se duplica**: se pide a la API (por ejemplo, `GET /api/etiquetas/tamanos`).

## Tema claro / oscuro (S-151)

El tema es global y vive en `src/tema/tema.ts` (interruptor en el menú del usuario; `localStorage`, por dispositivo; roles en `ROLES_CON_TEMA`, hoy contable, mostrador y logística; el admin sigue en claro).

**No se escriben colores a mano** (`#fff`, `rgb(…)`, `white`) en CSS ni en estilos en línea: se usan las variables semánticas de `index.css`:

- Superficies: `--fondo-app`, `--fondo-tarjeta`, `--fondo-elevado` (modales, listas, tooltips), `--fondo-hover`, `--campo-fondo` (inputs), `--boton-fondo`.
- Texto: `--texto`, `--texto-suave`, `--texto-tenue`; sobre un relleno de marca o de peligro, `--sobre-relleno`.
- Bordes: `--borde`, `--borde-fuerte`, `--borde-campo`.
- Marca: `--marca-texto` (= `--primario`) para texto, enlaces y bordes; `--marca` (= `--primario-relleno`) solo para rellenos con texto blanco.
- Estado: `--exito`, `--alerta`, `--peligro` (texto) y `--peligro-relleno` (relleno), con sus fondos suaves; no depender solo del color.
- Gráficos: `--grafico-*` (las series se distinguen también por rayas o trazo).

Una variable nueva se define en el bloque `:root` (claro) y en `html[data-tema='oscuro']`. Los pares texto/fondo deben cumplir AA (4.5:1 texto, 3:1 bordes e iconos). Las etiquetas en PDF no cambian de tema.

### Logo según el tema

Se usa siempre el componente `componentes/Logo.tsx` (nunca un `<img>` suelto): muestra `assets/logo-claro.png` en claro (el logo original, 776×506) y `assets/logo-oscuro.png` en oscuro: un logo horizontal (1280×280, 64:14) con su propia placa azul y fondo transparente alrededor, entregado por el dueño (no se genera en el build ni con script; no se le pone placa, padding ni borde en el CSS). Las proporciones son distintas: el CSS fija solo la altura de cada variante (`.logo-empresa`: 3,25 rem el claro; 2,9 rem ≈ 44 px el oscuro) y el ancho sale solo; ambas imágenes declaran su `width`/`height`.

El original del logo claro, sin modificar, es `assets/logoArranquesyAlternadores.png` (1552×1013; no se importa en la app). `scripts/generar_logo_oscuro.py` generaba la variante «sticker» anterior (ya no se usa; queda de referencia). Para regenerar el claro: `python -c "from PIL import Image; Image.open('src/assets/logoArranquesyAlternadores.png').convert('RGB').resize((776, 506), Image.LANCZOS).save('src/assets/logo-claro.png', optimize=True)"`.

## Tipografía (S-170)

Una sola familia de letra para todos los roles: `--fuente` (`'Segoe UI', sans-serif`, la de logística), definida una vez en el `:root` de `index.css`. Títulos, cifras, tablas, diálogos y códigos de referencia la usan (los códigos se distinguen por color y peso, no por una monoespaciada).

- En CSS se escribe `font-family: var(--fuente)` o `inherit` (o nada, porque `body`, `button`, `input`, `select` y `textarea` ya la llevan). Nunca un nombre de fuente, una variable nueva con fuente propia ni `fontFamily` en línea; `--fuente-nombre` (S-142) es solo un alias de `var(--fuente)`.
- `admin.css` cambia colores, bordes y espaciado del admin, pero no la familia ni la barra superior: es la misma de los demás roles (alto, logo, botón de menú, campana y pastilla del usuario de `index.css`; `admin.css` no le pone reglas y su `--alto-barra` vale lo mismo, 4rem).
- No se cargan fuentes propias: sin `@font-face`, `@fontsource` ni CDN.
- `src/tipografia.test.ts` recorre todas las hojas de `src` y falla si algo de lo anterior se rompe.

## Alertas

Centro de alertas (S-158; nació como S-120 en la rama de Franklin): una campana en la barra superior, junto a la pastilla del usuario y siempre visible, con contador y un panel desplegable con todas las alertas vivas (`BotonCentroAlertas`, que pinta `Layout`; fuera del Layout, Login y páginas legales, queda un botón flotante abajo a la derecha). Lo monta `AvisosProvider` (en `main.tsx`, con el id del usuario como `sesion`: al cambiar de usuario o cerrar sesión se descarta todo).

- **Usa `<Alerta tono="error|atencion|info|ok">`** (`componentes/CentroAlertas.tsx`) en el mismo sitio donde antes iba el aviso; para resultados de una acción, `useAviso` o `AvisoPagina`. No escribas un `div.aviso` nuevo, salvo las excepciones de abajo.
- **Llegan al panel:** estados del mostrador (caja cerrada, días sin cierre, ventas abiertas, venta vieja, sin precio, descuentos), resultados de guardar, errores de un envío y filtros activos de un informe.
- **Se quedan en su sitio** (`div.aviso`): errores de carga que sustituyen la pantalla y llevan «Reintentar» (`ErrorCarga`, `ErrorPantalla`, `CajaMes`, `Configuracion`, `Panel`, `CarteraCliente`, `EmpleadosCaja`); errores o avisos ligados a un campo o con acción propia (`DialogoCategoria`, `DialogoProveedor`, `SelectorCliente`, `FormularioCierre`, `DialogoMovimiento`, `DialogoEmpleados`, el saldo previsto de `Ajustes`, la elección ambigua); estados vacíos; el estado de un filtro con su acción («Ver todo» en Productos); `role="note"`; y el error del Login (`role="alert"` y `aria-describedby`, junto al formulario). También: la franja de días sin cerrar (S-122), los errores y advertencias de la revisión en `PanelCorreccion` y las notas de `DialogoCerrarVenta` y `DialogoReverso` (S-157).
- **Se abren solas** un error nuevo y una alerta de atención persistente nueva (sin `alCerrar`) al montarse la pantalla o el diálogo; una sola vez por texto. Con un diálogo abierto (`[data-dialogo]`) no se abren: salen en una vista previa de 5 s. Se anuncian una vez, por id, tono y texto, en regiones vivas persistentes.
- **`espera`** se acota (`acotarEspera`: NaN toma el valor por defecto; tope de 2^31-1 ms).
- **`data-escape-local`**: el centro lo lleva, así Esc dentro de él cierra el panel y no el diálogo de debajo. Con un diálogo, Tab recorre sus controles y luego la campana y el panel (`componentes/foco.ts`).
- **Tokens de título** (`--titulo`, `--titulo-suave`…) viven en `:root` de `index.css`, con su valor para el tema oscuro; `admin.css` redefine sus colores para el admin. No hay fuente de título: los títulos usan `--fuente` (S-170).
