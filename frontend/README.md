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
