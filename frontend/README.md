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
    admin/      Referencias (RF-01), Universales y su desglose (RF-02), Proveedores y categorías (`Catalogos.tsx`), Usuarios, Auditoría (RF-11)
    Agotados    común a todos los roles (RF-08)
  App.tsx       rutas protegidas por rol (el backend vuelve a validar cada endpoint)
```

Reglas:

- **Estado del servidor solo con TanStack Query**: nada de copiar respuestas de la API a estados globales.
- **Toda llamada HTTP pasa por `api/cliente.ts`**, y los tipos de respuesta viven en `api/tipos.ts`.
- **El frontend no decide reglas de negocio** (existencias, permisos, reversos): las muestra. Quien manda es el backend.
- **La configuración del dominio no se duplica**: se pide a la API (por ejemplo, `GET /api/etiquetas/tamanos`).

## Estilos y tokens

El sistema visual (S-70, S-119) vive al final de `src/index.css`; lo anterior en el archivo es la base que ese bloque sobrescribe.

- **Tokens principales:** `--acento*` (color de la paleta elegida; por defecto rojo logo), `--titulo` (azul del rótulo, no cambia con la paleta), `--resalte` (amarillo) y `--alto-barra` (59 px). Todo `calc` de alto de pantalla usa `--alto-barra`, nunca `4rem`.
- **Fuentes** (locales, sin CDN): Inter variable en `src/fuentes.css`; Barlow Semi Condensed (`--fuente-titulo`) se importa en `src/main.tsx`.
- **Gráficos:** `GraficoAreas` dibuja cada serie como barras o línea punteada según `SerieArea.forma`; si falta, la primera serie es barras y las demás línea.
- **Añadir una paleta:** agrégala en `src/preferencias/paletas.json` y en `PreferenciasService::ACENTOS` del backend (`rojo` es la excepción: solo existe en el frontend y se guarda como `null`), y corre `npm run test:contraste`.

## Alertas

Centro de alertas (S-120): una campana abajo a la derecha con contador y un panel flotante con todas las alertas vivas. Lo monta `AvisosProvider` (en `main.tsx`, con el id del usuario como `sesion`: al cambiar de usuario o cerrar sesión se descarta todo).

- **Usa `<Alerta tono="error|atencion|info|ok">`** (`componentes/CentroAlertas.tsx`) en el mismo sitio donde antes iba el aviso; para resultados de una acción, `useAviso` o `AvisoPagina`. No escribas un `div.aviso` nuevo, salvo las excepciones de abajo.
- **Llegan al panel:** estados del mostrador (caja cerrada, días sin cierre, ventas abiertas, venta vieja, sin precio, descuentos), resultados de guardar, errores de un envío y filtros activos de un informe.
- **Se quedan en su sitio** (`div.aviso`): errores de carga que sustituyen la pantalla y llevan «Reintentar» (`ErrorCarga`, `ErrorPantalla`, `CajaMes`, `Configuracion`, `Panel`, `CarteraCliente`, `EmpleadosCaja`); errores o avisos ligados a un campo o con acción propia (`DialogoCategoria`, `DialogoProveedor`, `SelectorCliente`, `FormularioCierre`, `DialogoMovimiento`, `DialogoEmpleados`, el saldo previsto de `Ajustes`, la elección ambigua); estados vacíos; el estado de un filtro con su acción («Ver todo» en Productos); `role="note"`; y el error del Login (`role="alert"` y `aria-describedby`, junto al formulario).
- **Se abren solas** un error nuevo y una alerta de atención persistente nueva (sin `alCerrar`) al montarse la pantalla o el diálogo; una sola vez por texto. Con un diálogo abierto (`[data-dialogo]`) no se abren: salen en una vista previa de 5 s. Se anuncian una vez, por id, tono y texto, en regiones vivas persistentes.
- **`espera`** se acota (`acotarEspera`: NaN toma el valor por defecto; tope de 2^31-1 ms).
- **`data-escape-local`**: el centro lo lleva, así Esc dentro de él cierra el panel y no el diálogo de debajo. Con un diálogo, Tab recorre sus controles y luego la campana y el panel (`componentes/foco.ts`).
- **`--base-centro`** (en `.centro-alertas`) es la distancia de la campana al borde inferior: sube con una barra fija (`.ingreso-barra`) o un diálogo abierto. `.contenido` reserva 72 px abajo para que la campana no tape las acciones del fondo.
