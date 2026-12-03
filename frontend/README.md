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

Se usa siempre el componente `componentes/Logo.tsx` (nunca un `<img>` suelto): muestra `assets/logo-claro.png` en claro y `assets/logo-oscuro.png` en oscuro (los colores originales con un contorno claro #F4F6FB y fondo transparente, estilo «sticker»). Las dos tienen el mismo lienzo (776×506), así que se alternan sin tocar el CSS de tamaño. El original, sin modificar, es `assets/logoArranquesyAlternadores.png` (1552×1013); no se importa en la app (solo es la fuente).

Las variantes se generan a partir del original con scripts que **no corren en el build**; solo hay que ejecutarlos si cambia el logo:

```
pip install pillow numpy scipy
# desde frontend/
python scripts/generar_logo_oscuro.py src/assets/logoArranquesyAlternadores.png src/assets/logo-oscuro.png --ancho 776 --contorno 10
python -c "from PIL import Image; Image.open('src/assets/logoArranquesyAlternadores.png').convert('RGB').resize((776, 506), Image.LANCZOS).save('src/assets/logo-claro.png', optimize=True)"
```

El tamaño visible lo fija el CSS de quien lo usa (`.logo-empresa`: 3,25 rem de alto en la cabecera; `.login-logo`); no se pone placa ni padding al enlace.
