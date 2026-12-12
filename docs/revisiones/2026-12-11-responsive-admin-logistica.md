# Revisión responsive en celulares y tablet: administrador y logística

Rama `rf-21-modulo-contable` en `f95f361`, front `http://localhost:5173`, base `inventario_verificacion` (datos de demostración). Fecha: 11-dic-2026. Solo lectura: no se editó código, no se hicieron commits y no se creó ni modificó ningún dato (el bloqueo de escrituras no tuvo que frenar ninguna petición: 0 bloqueadas, 0 errores de consola y 0 respuestas de error de la API en las 903 mediciones).

## 1. Resumen para el dueño

1. El programa **se puede abrir y recorrer en el celular**: ninguna pantalla se corre de lado, el menú se abre como un cajón y todos los formularios caben en la pantalla.
2. Pero **todavía no está listo para trabajar a diario desde el celular**. Hay una función que no se puede usar: en **Caja › Cuentas y categorías** no aparecen los botones para cambiar el nombre de una cuenta o categoría, y el de desactivar se ve cortado.
3. En **Compras**, **Caja › Mes** y en las pantallas de cartera, cuentas por pagar e informes, las tablas son más anchas que el celular: solo se ve la primera columna y hay que deslizar de lado, sin ninguna señal de que se pueda hacer. En Compras, por ejemplo, no se ve ni el número del documento ni el proveedor.
4. En el **iPhone**, cada vez que se toca un campo para escribir, la pantalla se acerca sola (zoom), porque la letra de los campos es pequeña. Esto pasa en casi todos los formularios.
5. Hay textos o botones montados o cortados: en el detalle de una compra, el botón «Imprimir etiquetas» tapa el número del documento; en «Ver documento» se corta el precio de los ítems, y en Preferencias se corta el botón «Restablecer».
6. En logística, en **Movimientos › Salidas** con un iPhone pequeño, la barra «Registrar salida» tapa el campo donde se escanea.
7. Lo más urgente: arreglar los botones de Caja › Cuentas y categorías, quitar el zoom del iPhone y cambiar a tarjetas las listas de Compras y Caja › Mes. Las correcciones son de presentación: no tocan datos ni reglas del negocio.
8. En la tablet (iPad) se usa bien en horizontal; en vertical funciona, pero varias tablas también hay que deslizarlas de lado.

## 2. Dispositivos y método

**Motores.** Playwright 1.49.1 (`C:\dev\verificacion-navegador`) con WebKit (el motor de Safari) para iPhone y iPad, y con el Chrome del equipo para Android. Se usaron los perfiles de Playwright (viewport, `deviceScaleFactor`, `isMobile`, `hasTouch`, userAgent), con idioma `es-CO`.

| Perfil | Motor | Viewport (px) | Notas |
|---|---|---|---|
| iPhone SE | WebKit | 320 × 568 | El más angosto de iOS |
| iPhone 15 | WebKit | 393 × 659 | |
| iPhone 15 Pro Max | WebKit | 430 × 739 | |
| iPad Mini vertical | WebKit | 768 × 1024 | |
| iPad Mini horizontal | WebKit | 1024 × 768 | |
| iPhone 15 horizontal | WebKit | 734 × 343 | Celular en horizontal (iOS) |
| Moto G4 | Chromium | 360 × 640 | |
| Galaxy S8 | Chromium | 360 × 740 | |
| Pixel 7 | Chromium | 412 × 839 | |
| Galaxy S9+ | Chromium | 320 × 658 | El más angosto de Android |
| Pixel 7 horizontal | Chromium | 863 × 360 | Celular en horizontal (Android) |
| Plegable cerrado | Chromium | 280 × 653 | Ancho extremo |

**Recorrido.** 61 estados del admin y 15 de logística por perfil (cada pantalla del menú lateral confirmado en `componentes/Layout.tsx`, sus pestañas, filtros, desplegables, el menú de fila y todos los diálogos: Filtros del Panel, ficha de producto, Nueva referencia, Nuevo universal, Editar referencia, detalle de Agotados, Ver documento desde Vencimientos y desde el estado de cuenta, Nuevo proveedor, Agregar cliente, Agregar usuario, Cambiar contraseña, Editar mi cuenta, Preferencias y Nuevo ingreso). En total, **903 mediciones** y **1 437 capturas**. El panel de la campana se reinició antes de cada pantalla, porque queda abierto entre pantallas (ver H-12).

**Medidas (todas con código).** Por pantalla se midió `scrollWidth` frente a `innerWidth`, elementos que pasan el borde, elementos que se salen de su tarjeta, contenido cortado por un contenedor sin scroll (incluido lo que queda a la izquierda del inicio de un scroll, inalcanzable), texto tapado por un botón (rangos de texto reales + `elementFromPoint`), tamaño y separación de cada objetivo táctil, `font-size`, `type` e `inputmode` de cada campo, letra menor de 12 px, elementos fijos y pegajosos, zonas con contenido recortado en vertical y el ancho de cada tabla frente a su contenedor. En los diálogos: si caben, si se desplazan, si la X y los botones del pie se alcanzan (también después de desplazar) y si Escape los cierra. En el cajón: abrir, último ítem alcanzable, cierre con el velo, cierre al navegar, Escape y bloqueo del fondo.

**Letra.** Recorrido principal con `html { --escala-letra: 1 !important }`. Muestra con la letra guardada del admin: resultó ser **«grande» (112,5 %, raíz de 16,875 px)**, no «muy grande». Se midió en iPhone SE, 16 pantallas del admin.

**Pruebas puntuales** (iPhone SE y Galaxy S9+): ayuda «?» del margen con un toque, Atrás con un diálogo abierto, campana abierta al cambiar de pantalla, menú de fila al desplazar, botones de Caja › Cuentas y categorías, y lector de Movimientos al cargar.

**Lo que no se pudo hacer.** El sistema detuvo la tarea de fondo por memoria baja **después** de terminar los 12 perfiles. No alcanzaron a correr: (a) la repetición de los seis primeros perfiles (iPhone SE, 15, 15 Pro Max, iPad Mini ×2 e iPhone 15 horizontal) con las dos últimas medidas que agregué a mitad del barrido («contenido cortado» y «texto tapado»); en esos perfiles esos hallazgos salen de las capturas y de las pruebas puntuales, y la matriz lo marca; (b) la muestra de letra grande en otros perfiles. No relancé nada para no forzar la memoria. Además, **no hay borradores de compra** en la base, así que el detalle con el lector no se pudo abrir (crearlo exige escribir). Lo que Playwright no emula (barra del navegador de Safari, teclado en pantalla, zoom al enfocar) va marcado «a confirmar en un equipo real».

## 3. Hallazgos

Capturas en `C:\dev\verificacion-navegador\movil-admin\capturas\` (nombre: `<perfil>-<rol>-<pantalla>[-detalle].png`). «Ambos» = WebKit y Chromium.

### Lo que funciona bien (verificado)

- **Sin scroll horizontal de página** en las 903 mediciones, incluso a 280 px (`scrollWidth = innerWidth` en todas).
- **Diálogos:** los 215 que se abrieron caben en la pantalla, se desplazan por dentro, la X y los botones del pie se alcanzan y Escape los cierra (215 de 215). A 639 px o menos, «Nuevo ingreso» y «Nuevo proveedor» pasan a pantalla completa con pie de 44 px.
- **Menú lateral en cajón** en todos los celulares: abre, el último ítem se alcanza, el velo lo cierra y se cierra solo al navegar.
- **Teclado:** todos los campos de montos y cantidades traen `inputmode` numérico o decimal (0 sin teclado adecuado).
- La ayuda «?» del margen abre con un toque y se cierra tocando fuera, en ambos motores.
- **Configuración** es el modelo a seguir: campos de `max(1rem, 16px)` y 44 px (`paginas/admin/configuracion.css:184`).

### Crítico

| ID | Pantalla y rol | Qué pasa (medida) | Dispositivos / motor | Captura | Causa | Corrección |
|---|---|---|---|---|---|---|
| H-01 | Caja › Cuentas y categorías (admin) | En cada tarjeta, «Renombrar» queda **fuera de la tarjeta, a la izquierda del inicio del scroll** (left −25, right 19 px; 0 px visibles; `elementFromPoint` no lo encuentra). «Desactivar» se ve a medias (24 de 44 px). Imposible renombrar cuentas o categorías desde el celular. | Ambos, ≤ 639 px: 320, 360, 393, 412, 430 y 280 | `iphone-se-admin-caja-cuentas-acciones.png`, `galaxy-s9p-admin-caja-cuentas-acciones.png`, `iphone-se-admin-caja-cuentas-completa.png` | `index.css:2315` `.tabla-caja td.acciones-fila { width: 1%; white-space: nowrap }` le gana a `.tabla-apilable td { width: 100% }` (más específica); con `justify-content: flex-end` (`index.css:2325`) los botones se desbordan hacia la izquierda de una celda de 20 px. | En `@media (max-width: 639px)`: `.tabla-caja.tabla-apilable td.acciones-fila { width: 100%; }` |

### Alto

| ID | Pantalla y rol | Qué pasa (medida) | Dispositivos / motor | Captura | Causa | Corrección |
|---|---|---|---|---|---|---|
| H-02 | Todos los formularios (admin y logística) | **Zoom automático de Safari al tocar un campo**: 421 de los 439 estados con campos en WebKit tienen campos de menos de 16 px: 15 px (232 casos), 12,75 px (90), 12,3 px (20) y 14,25 px (11). Con la letra «grande» del admin siguen por debajo de 16 px los campos que van dentro de una etiqueta (14,3 px). | Solo WebKit (iPhone/iPad). Android no hace zoom. **A confirmar** el zoom en un iPhone real (la medida de letra es exacta). | `iphone-se-admin-inventario-ficha.png`, `iphone-se-logistica-nuevo-ingreso.png` | `index.css:137` (raíz de 15 px) + `index.css:575-577` (`input, select, textarea { font: inherit }`) + `index.css:579` (`label { font-size: 0.85rem }`: el campo hereda 12,75 px). En la ficha de referencia, `.referencia-grilla label { font-size: 0.82rem }` (`index.css:3390`). | `@media (pointer: coarse) { input, select, textarea { font-size: max(16px, 1rem); } }`, como en `configuracion.css:184`. No usar `maximum-scale=1` (quita el zoom a quien lo necesita). |
| H-03 | Compras, lista (admin y logística) | La tabla mide 830–841 px en una caja de 248–340 px (3,4× a 320 px): solo se ven Fecha, Creado (cortada) y «Abrir». **Documento, proveedor, unidades y estado quedan fuera**, sin indicio de que se pueda deslizar. Todas las filas se ven iguales. | Ambos, todos los celulares; también 768 y 734 (836/696) | `iphone-se-admin-compras-completa.png`, `pixel-7-admin-compras.png` | `logistica/Ingresos.tsx:240-241` (tabla sin `tabla-apilable`); `index.css:3044-3054` (`min-width: 72rem` y columnas en px) y `index.css:3063-3068` (Acciones fija a la derecha). | A 639 px o menos, tarjetas: Documento + tipo, proveedor, fecha, estado y «Abrir» (patrón `.tabla-apilable` con `data-etiqueta`). |
| H-04 | Caja › Mes (admin) | Tabla de 16 columnas de 1 736–1 763 px en 248–340 px (**7× el ancho a 320 px**), y «Billeteras por dueño» de 640 px. Solo se ven Acciones, Día y el inicio de «Apertura»; la fila de Totales no muestra cifras. | Ambos, todos los celulares; también 768 (1736/696) | `iphone-se-admin-caja-mes-completa.png` | `paginas/admin/CajaMes.tsx:64` (`.tabla-mes-scroll`, sin versión móvil). | En celular: una tarjeta por día (Día, Total, Meta, Faltante, Diferencia, «Ver») más una tarjeta de totales; billeteras apiladas. |
| H-05 | «Ver documento», desde Vencimientos y desde el estado de cuenta (admin) | La columna **Precio/Costo de los ítems se corta** y no se puede desplazar: 16 px fuera a 320 px con letra normal y 40 px con la letra «grande» («$ 120.00…»). Los códigos se parten en el guion («DE-/IM204-A»). | Ambos: 320 (iPhone SE, Galaxy S9+) y 280; con letra grande, también 320 WebKit | `iphone-se-admin-vencimientos-ver-documento-final.png`, `galaxy-s9p-admin-vencimientos-ver-documento-final.png`, `iphone-se-admin-vencimientos-ver-documento-final-letra-grande.png` | `componentes/documentos/documento.css:13-15` (`.documento-items { width: 100% }` + cifras `nowrap`) dentro de `.cuenta-modal { overflow: hidden }` (`index.css:1010`), que solo desplaza en vertical (`index.css:1015`). | Envolver la tabla en un contenedor con `overflow-x: auto`, o apilarla a 480 px o menos (código y descripción arriba; cantidad y precio en una fila). `white-space: nowrap` en el código. |
| H-06 | Detalle de compra (admin y logística) | **«Imprimir etiquetas» tapa el título** («REM-2001-20») y la insignia «Confirmada»; en 360 px también el proveedor (área 152–635 px²). A 280 px, «Corregir» también tapa el título. Con 412 px o más no pasa. | Ambos, ≤ ~400 px: iPhone SE, iPhone 15, Moto G4, Galaxy S8, Galaxy S9+ y 280 | `iphone-15-admin-compra-detalle.png`, `iphone-se-logistica-compra-detalle.png`, `moto-g4-logistica-compra-detalle.png` | `index.css:3430` (`.encabezado-volver { display: flex }`, sin `flex-wrap`) + `index.css:4180` (`.ingreso-acciones { margin-left: auto }`); el h1 es una sola palabra larga que no se parte (`IngresoDetalle.tsx:302`). | A 639 px o menos: `.encabezado-volver { flex-wrap: wrap }` y `.encabezado-volver > .ingreso-acciones { flex-basis: 100%; justify-content: flex-start; margin-left: 0 }`; `overflow-wrap: anywhere` en el h1. |
| H-07 | Movimientos › Salidas (logística) | Al cargar, el lector recibe el foco y Safari desplaza lo justo: el campo (530–581 px) queda **tapado por la barra fija «Registrar salida»** (495–568 px). `elementFromPoint` devuelve la barra. En Chromium no pasa, porque centra el campo (304–355 px con la barra en 585). En Entradas no hay barra. | Solo WebKit, verificado en iPhone SE; **a confirmar** en otros iPhone. En Chromium la barra tapa la ayuda y el texto «El lote está vacío» hasta que se desplaza. | `iphone-se-logistica-movimientos-salidas-al-cargar.png`, `galaxy-s9p-logistica-movimientos-salidas-al-cargar.png` | `index.css:1940` (`.barra-lote { position: sticky; bottom: 0 }`) + foco del lector (`logistica/Ajustes.tsx:368` y `:442`). | `scroll-margin-bottom` en `.escaner` igual al alto de la barra (≈ 5 rem), o `scrollIntoView({ block: 'center' })` al enfocar, o la barra sin `sticky` a 639 px o menos. |

### Medio

| ID | Pantalla y rol | Qué pasa (medida) | Dispositivos / motor | Captura | Causa | Corrección |
|---|---|---|---|---|---|---|
| H-08 | Vencimientos, Cuentas por pagar, Cartera de clientes, Estado de cuenta, los 7 Informes y Usuarios (admin) | Las tablas no se apilan: 2,1–4,6× el ancho de su caja (Vencimientos 898/260, Cartera de clientes 996/260, Devoluciones 1 135/248, estado de cuenta 832/244 y Usuarios 595/248 a 320 px). En Usuarios, el rol y las acciones quedan fuera. Se usan deslizando de lado. | Ambos, todos los celulares (y 768/734 en las del contable) | `iphone-se-admin-usuarios.png`, `iphone-se-admin-vencimientos.png` | Tablas sin `tabla-apilable`: `contable/Vencimientos.tsx:129-130`, `contable/VentasYRemisiones.tsx:33,60`, `contable/RecaudoCartera.tsx:49`, `admin/Usuarios.tsx:101-102`. | Pasar a tarjetas a 639 px o menos, como Clientes y Cartera. Los informes pueden quedarse con scroll, con una sombra en el borde que indique que hay más. |
| H-09 | Tablas apilables a 640–768 px (iPad vertical, celulares en horizontal) | Las `.tabla-apilable` se apilan solo a **639 px o menos**, no a 768: a 768 y 734 px se ven como tabla con scroll interno (Panel Reabastecer y Rotación 741–790/701, Cartera › cliente 989/692 con Estado y acciones cortados, Auditoría 1 100/696, líneas del detalle de compra 860/696). | Ambos, a 734, 768 y 863 px | `ipad-mini-admin-cartera-cliente.png` | `index.css:1954-1977` (`@media (max-width: 639px)`), mientras que las páginas pasan al flujo móvil a 768 (`index.css:2951`) y Auditoría quita su mínimo a 767 (`index.css:2019`). | Apilar a 768 px o menos, o mejor con *container queries* sobre el ancho real de la tarjeta (como hace Inventario). |
| H-10 | Inventario en tarjetas (admin y logística) | Tarjetas de **alto fijo** (224 + 28 px): huecos de 80–250 px en universales y referencias; la página mide 25 850–25 900 px (**39–46 pantallas** por página de 100 filas). La descripción, que es lo que identifica el producto, se corta sin «…» («Regulador IM204 (c»). Con letra grande el texto no se montó en la muestra, pero el alto en px no crece con la letra. | Ambos, < 760 px de ancho de tarjeta | `iphone-15-admin-inventario-desglose.png`, `iphone-se-admin-inventario-desglose-letra-grande.png` | `paginas/inventario/listado.ts:24` (`ALTO_TARJETA = { conAcciones: 224, otro: 164 }`, en px) y `:6` (`POR_PAGINA = 100`); `index.css:1856` (`.una-linea { white-space: nowrap }` sin `text-overflow`). | Alto medido o en rem (que crezca con «Tamaño de letra»), descripción en 2 líneas con «…» y página de 25–30 tarjetas en celular. |
| H-11 | Campana (admin) | El panel **queda abierto al cambiar de pantalla** (se guarda en `sessionStorage`) y **no se cierra al tocar fuera**. Al abrir el menú del usuario con la campana abierta, la campana (capa 90) tapa el nombre, el rol y «Editar mi cuenta» (capa 35). | Ambos, todos | `iphone-se-admin-campana-y-menu-usuario.png`, `iphone-se-admin-campana-persistente-usuarios.png` | `componentes/CentroAlertas.tsx:28,78-81,297-306` (estado persistente, sin cierre por toque fuera); `index.css:772` (z-index 90) frente a `index.css:322` (panel de usuario, 35). | A menos de 860 px: cerrar al navegar y al tocar fuera; abrir el menú de usuario cierra la campana, y viceversa. |
| H-12 | Atrás con un diálogo abierto (admin) | El botón Atrás de Android, o el gesto de iOS, **no cierra el diálogo: sale de la pantalla** (Agregar cliente, Nueva referencia y Ver documento volvieron a `/admin/panel`). Si había datos escritos se pierden sin la pregunta «¿Salir sin guardar?» (*a confirmar con datos escritos*). | Ambos | (prueba puntual: `resultados/especiales-*.json`) | `componentes/Dialogo.tsx`: el diálogo no se registra en el historial. | Al abrir, `history.pushState`; en `popstate`, `solicitarCierre()` (el mismo camino de la X, con su pregunta). |
| H-13 | Panel (admin) | (a) La mini gráfica de tendencia (84 px fija) **se sale 40–46 px de su tarjeta** y cruza el espacio entre tarjetas en la cuadrícula de 2 columnas. (b) **«Ventas por día» se corta abajo**: el contenido mide 292 px en una caja de 256 px con `overflow: hidden`; se pierden el eje 0 y las fechas. (c) «2 ventas · ticket…» y «Sin base para comparar» en 3 líneas. | (a) Ambos, 280–430 px; (b) ambos, todos los celulares | `iphone-se-admin-panel.png`, `iphone-se-admin-panel-completa.png` | (a) `panel.css:294-296` (`.panel-tendencia { width: 84px; flex: none }` en `.panel-kpi-fila`); (b) `Panel.tsx:715,722` (`ALTO_LEYENDA = 30`, pero la leyenda ocupa 3 líneas, ≈ 66 px) + `panel.css:316`. | (a) `width: min(84px, 40%)` o la tendencia en su propia fila; (b) medir la leyenda real (ResizeObserver) o `height: auto` con mínimo. |
| H-14 | Nueva referencia / Editar referencia (admin y logística) | Al desplazar, **el contenido se ve por encima de la cabecera fija** («Descripción…» detrás del título) y por debajo del pie, porque la caja tiene 12 px de relleno arriba y abajo y la cabecera se pega dentro del relleno. Además, el alto máximo usa `92vh`: en Safari con la barra visible, el pie puede quedar bajo la barra (*a confirmar en iPhone real*). | Ambos cuando el diálogo desplaza (alto ≤ ~740): iPhone SE, Moto G4 | `iphone-se-admin-inventario-ficha-final.png`, `moto-g4-admin-inventario-nueva-referencia-final.png` | `index.css:3372` (`.ficha-modal.referencia-modal { max-height: 92vh; padding: 12px 20px }`), que pisa `max-height: min(760px, calc(100dvh - 48px))` de `index.css:1020`. | `max-height: min(760px, calc(100dvh - 48px))` y el relleno vertical en las secciones, no en la caja que desplaza (o `top: -12px` en la cabecera y `bottom: -12px` en el pie). |
| H-15 | Cartera › cliente (admin) | (a) **Hueco vertical de ≈ 130 px arriba y abajo del campo «Buscar»**. (b) «Estado de cuenta» cortado en el selector de sección. (c) El título del cliente queda tapado por «Registrar abono» a 280 px y, con letra grande, a 320 px. (d) Campos de 34 px de alto. | (a, b) Ambos, ≤ 639 px; (c) 280, y 320 con letra grande | `iphone-15-admin-cartera-cliente-completa.png`, `moto-g4-admin-cartera-cliente.png`, `iphone-se-admin-cartera-cliente-letra-grande.png` | (a) `index.css:2070` (`.filtros-ventas-cartera .busca { flex: 1 1 14rem }`): dentro de `.campo-buscar`, que es columna (`index.css:4290`), los 14 rem se vuelven **alto**. (d) `index.css:4288`. | (a) `.campo-buscar .busca { flex: none }`; (b) segmentos con `flex-wrap` o texto corto; (c) misma solución que H-06; (d) 44 px en `pointer: coarse`. |
| H-16 | Objetivos táctiles de menos de 24 px (incumplen WCAG 2.2, 2.5.8) | Códigos del Panel (140 × 20, uno con separación 0), códigos de Costos (45–91 × 20), último costo en Inventario (83 × 20), «+ Crear categoría» (98 × **14**, separación 0), «Crear código universal» (157 × 20, separación 0), «Ver todo el historial» de la campana (139 × 20, separación 0), «Ver todas las compras» (153 × 20), códigos de Agotados a 768 y más (51–64 × 20), títulos de grupo del menú del admin (196 × 23, separación 5). | Ambos, todos | `iphone-se-admin-panel.png`, `iphone-se-admin-inventario-ficha.png` | `panel.css:330` excluye `.enlace` de los 44 px; `index.css:3397` (`.accion-campo { min-height: 0; position: absolute }`); `admin.css:249-252` (`.menu-grupo`). | En `pointer: coarse`: `.enlace` con `min-height: 44px` y `display: inline-flex`, o un `::after` que amplíe el área (como `.ayuda-icono`, `panel.css:331-332`). |
| H-17 | Filtros que ocupan la primera pantalla (Compras, Inventario, Agotados, Cartera › cliente) | En el iPhone SE, Compras muestra ≈ 1,5 pantallas de filtros antes de la primera fila (buscador, proveedor, estado, tipo, orden, mes, período y «Solo corregidas»). En Inventario, la primera pantalla es solo resumen y filtros. En horizontal (343 px de alto) no se ve ninguna fila sin desplazar. | Ambos, todos los celulares | `iphone-se-admin-compras.png`, `iphone-se-admin-inventario.png`, `iphone-15-h-admin-compras.png` | Barras de filtros siempre abiertas en móvil (`index.css:2990-3008`). | En celular, botón «Filtros (n)» que abra un panel o diálogo (como en el Panel), con el buscador visible. |
| H-18 | `100vh` en Safari (logística y admin) | Alto máximo del menú de logística: `calc(100vh - 4rem - 40px)` (468 px en el iPhone SE). Con la barra de Safari visible, `100vh` es más alto que lo que se ve y los últimos ítems pueden quedar debajo. Lo mismo en el detalle de Agotados (`100vh - 4rem`) y en el panel de la campana (`60vh` y `70vh`). | Solo WebKit; **a confirmar en iPhone real** (Playwright no emula la barra de Safari) | `iphone-se-logistica-menu-cajon.png` | `index.css:374`, `paginas/detalleProducto.css:10`, `index.css:815`, `admin.css:419`. | Cambiar a `dvh` (como ya hacen `.pagina-tabla-fija`, los diálogos y el menú del admin, `admin.css:240`). |

### Bajo

| ID | Pantalla y rol | Qué pasa (medida) | Dispositivos / motor | Captura | Causa | Corrección |
|---|---|---|---|---|---|---|
| H-19 | Objetivos de 24 a 43 px | Hamburguesa 36 × 36; X de los diálogos 36 × 36; paginación de 32 px de ancho (separación 4 px); ítems del menú de 37 px de alto; Guardar y Cancelar de 38; pestañas de 34–41; flecha del universal 36 × 36. | Ambos | `iphone-se-admin-menu-cajon.png` | `index.css:293` (`.icono-boton` 2,4 rem), `index.css:885` (`.paginacion button` 2,1 rem), `admin.css:257` (ítems con 9 px de relleno). | 44 px en `pointer: coarse`. |
| H-20 | Menú lateral en cajón | Escape no lo cierra; el fondo no se bloquea (`body` sigue `overflow: visible` y la página de atrás se desplaza); el foco no entra al cajón. A 280 px en logística el velo visible mide 13 px y casi no se puede cerrar tocando fuera. En horizontal a 863 px, el admin ve el menú fijo abierto (236 de 863 px). | Ambos | `iphone-se-admin-menu-cajon.png` | `componentes/Layout.tsx:87-89` (solo se cierra al cambiar de pantalla); `index.css:1362-1371`, `admin.css:284-293`. | Escape y bloqueo del fondo mientras el cajón está abierto; ancho máximo `calc(100vw - 48px)`. |
| H-21 | Pestañas y segmentos que se desplazan sin aviso | Caja: «Empleados» oculto a 393 px o menos y «Día» cortado a 320; en Caja › Día, los segmentos «Recaudos» y «Empleados» quedan fuera; en Preferencias a 280, «Aa» y «Compacta» cortados. Segmentados que se salen 8–19 px de su tarjeta a 320 (Agotados «Informe» y Compras «Período»). | Ambos, ≤ 393 px | `galaxy-s8-admin-caja-dia-completa.png`, `iphone-se-logistica-agotados.png`, `plegable-280-admin-preferencias-final.png` | `index.css:1220-1227` (`.pestanas { overflow-x: auto }`, sin sombra en el borde). | Sombra o degradado en el borde con scroll, o pestañas en dos filas. Segmentados con `max-width: 100%`. |
| H-22 | Preferencias (admin y logística) | El pie no cabe: **«Restablecer» cortado** 26–27 px a 320 px y 50 px con letra grande; a 280 px queda fuera del alcance (`elementFromPoint` no lo encuentra). | Ambos, 320 y 280 | `iphone-se-admin-preferencias-final.png`, `plegable-280-admin-preferencias-final.png` | `index.css:1048` (`.modal-pie`, flex sin `wrap`) + `index.css:2784` (`margin-right: auto`). | `.modal-pie { flex-wrap: wrap }` y, a 480 px o menos, «Restablecer» en su propia fila. |
| H-23 | Letra pequeña con letra normal | Encabezados de tabla 11,25 px, chips 10,8–11,25 px, ayudas de 11,7 px, ejes del gráfico 11 px y «1 abono» 10,6 px. | Ambos | `iphone-se-admin-caja-mes-completa.png` | Tokens `--letra-tabla-th: 0.75rem`, `--letra-tabla-sec: 0.8rem` (`index.css:140-142`). | Mínimo de 12 px en celular (`max(12px, 0.75rem)`). |
| H-24 | Celulares en horizontal | La barra superior fija ocupa 60 de 343 px (18 %). Dentro de los diálogos quedan 129–145 px útiles (detalle de Agotados, Nuevo proveedor, Nuevo ingreso). | Ambos, 734 × 343 y 863 × 360 | `iphone-15-h-admin-catalogos-nuevo-proveedor.png` | `index.css:276-285` (barra pegajosa de 4 rem). | A 500 px de alto o menos: barra no pegajosa o de 3 rem. |
| H-25 | Panel: códigos de las tablas en WebKit | Playwright no pudo tocar los códigos de las tablas del Panel en WebKit («esperando a que el elemento esté estable»; se usó un clic por código). En Chromium funcionan. Las tablas tienen `content-visibility: auto`. **A confirmar en un iPhone real.** | Solo WebKit | — | `panel.css:129` (`.panel-tabla { content-visibility: auto }`). | Si se confirma, quitar `content-visibility` en `pointer: coarse`. |
| H-26 | Detalles menores | A 280 px, «N registros» de la paginación se sale 6 px. El foco automático del lector desplaza Movimientos y deja el título bajo la barra superior. Los botones solo con icono de las filas (Inventario, Caja) explican su función con `title`, que no aparece al tocar (sí tienen `aria-label`). En iOS el resaltado amarillo de `:hover` queda pegado después de tocar una fila. | Ambos | `plegable-280-logistica-compras.png` | `index.css:883`; `componentes/BotonFila.tsx:58`; `admin.css:170`. | Paginación con `flex-wrap`; `@media (hover: hover)` alrededor de los `:hover` de fila. |

## 4. Matriz de pantalla × dispositivo

✓ = sin problemas medidos · ⚠ = se usa, con fallas · ✗ = algo no se ve, no se alcanza o queda tapado · — = sin datos.
Letras: **C** contenido cortado sin poder desplazar · **O** texto tapado por un botón · **P** botón del pie inalcanzable · **L** lector tapado (H-07) · **F** elemento que se sale de su tarjeta · **S** tabla con scroll horizontal interno · **T** objetivo táctil de menos de 24 px · **Z** campos de menos de 16 px (zoom de Safari, solo WebKit) · **D** elemento que pasa el borde de la pantalla · **B** barra fija que tapa contenido hasta desplazar · **c** corte menor (≤ 15 px o un texto) · **V** cajón con detalle menor o menú fijo.
En los seis perfiles WebKit y en el iPhone 15 horizontal no se midieron C ni O de forma automática (ver §2); los ✗ de esas columnas salen de capturas y pruebas puntuales.

| Pantalla | SE 320 | 15 393 | PM 430 | iPad 768 | iPad 1024 | 15 hz 734 | G4 360 | S8 360 | P7 412 | S9+ 320 | P7 hz 863 | 280 |
|---|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|
| Admin · Panel (y Filtros, ficha) | ⚠ FTZ | ⚠ FTZ | ⚠ FTZ | ⚠ STZ | ⚠ STZ | ⚠ STZ | ⚠ FT | ⚠ FT | ⚠ FT | ⚠ FT | ⚠ ST | ⚠ FT |
| Admin · Inventario (lista, desglose, menú de fila) | ⚠ TZ | ⚠ TZ | ⚠ TZ | ⚠ TZ | ⚠ TZ | ⚠ TZ | ⚠ T | ⚠ T | ⚠ T | ⚠ T | ⚠ T | ⚠ FTc |
| Admin · Nueva referencia / Nuevo universal / Editar | ⚠ TZ | ⚠ TZ | ⚠ TZ | ⚠ TZ | ⚠ TZ | ⚠ TZ | ⚠ T | ⚠ T | ⚠ T | ⚠ T | ⚠ T | ⚠ FTc |
| Admin · Compras (lista) | ⚠ SZ | ⚠ SZ | ⚠ SZ | ⚠ SZ | ⚠ SZ | ⚠ SZ | ⚠ S | ⚠ S | ⚠ S | ⚠ S | ⚠ S | ⚠ FS |
| Admin · Detalle de compra | ✓ | ✗ O | ✓ | ⚠ S | ⚠ S | ⚠ S | ✗ O | ✗ O | ✓ | ✓ | ⚠ S | ✗ O |
| Admin · Caja › Día | ⚠ Z | ⚠ Z | ⚠ Z | ⚠ Z | ⚠ Z | ⚠ Z | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Admin · Caja › Mes | ⚠ SZ | ⚠ SZ | ⚠ SZ | ⚠ SZ | ⚠ SZ | ⚠ SZ | ⚠ S | ⚠ S | ⚠ S | ⚠ S | ⚠ S | ⚠ S |
| Admin · Caja › Cuentas y categorías | ✗ FTZ | ✗ FTZ | ✗ FTZ | ⚠ Z | ⚠ Z | ⚠ Z | ✗ CFT | ✗ CFT | ✗ CFT | ✗ CFT | ⚠ S | ✗ CDFT |
| Admin · Caja › Empleados | ⚠ Z | ⚠ Z | ⚠ Z | ⚠ Z | ⚠ Z | ⚠ Z | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Admin · Cartera (lista) | ⚠ Z | ⚠ Z | ⚠ Z | ⚠ SZ | ⚠ SZ | ⚠ SZ | ✓ | ✓ | ✓ | ✓ | ⚠ S | ⚠ F |
| Admin · Cartera › cliente | ⚠ Z | ⚠ Z | ⚠ Z | ⚠ SZ | ⚠ SZ | ⚠ SZ | ✓ | ✓ | ✓ | ✓ | ⚠ S | ✗ FOS |
| Admin · Historial y «Por producto» | ⚠ Z | ⚠ Z | ⚠ Z | ⚠ Z | ⚠ Z | ⚠ Z | ✓ | ✓ | ✓ | ✓ | ⚠ S | ⚠ F |
| Admin · Agotados y mínimos (y detalle) | ⚠ Z | ⚠ Z | ⚠ Z | ⚠ TZ | ⚠ TZ | ⚠ TZ | ✓ | ✓ | ✓ | ✓ | ⚠ T | ⚠ F |
| Admin · Costos (lista e historial) | ⚠ TZ | ⚠ TZ | ⚠ TZ | ⚠ TZ | ⚠ TZ | ⚠ TZ | ⚠ T | ⚠ T | ⚠ T | ⚠ T | ⚠ Tc | ⚠ FT |
| Admin · Actividad | ⚠ Z | ⚠ Z | ⚠ Z | ⚠ Z | ⚠ Z | ⚠ Z | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Admin · Campana (Alertas y Actividad) | ⚠ FTZ | ⚠ FTZ | ⚠ FTZ | ⚠ STZ | ⚠ STZ | ⚠ STZ | ⚠ FT | ⚠ FT | ⚠ FT | ⚠ FT | ⚠ ST | ⚠ FT |
| Admin · Auditoría (y «Ver detalle») | ⚠ Z | ⚠ Z | ⚠ Z | ⚠ SZ | ⚠ SZ | ⚠ Z | ✓ | ✓ | ✓ | ✓ | ⚠ S | ⚠ F |
| Admin · Correcciones de ingresos | ⚠ Z | ⚠ Z | ⚠ Z | ⚠ Z | ⚠ Z | ⚠ Z | ✓ | ✓ | ✓ | ✓ | ⚠ S | ⚠ F |
| Admin · Vencimientos | ⚠ SZ | ⚠ SZ | ⚠ SZ | ⚠ SZ | ⚠ SZ | ⚠ SZ | ⚠ S | ⚠ S | ⚠ S | ⚠ S | ⚠ S | ⚠ S |
| Admin · «Ver documento» (modal) | ✗ CSZ | ⚠ SZ | ⚠ SZ | ⚠ SZ | ⚠ SZ | ⚠ SZ | ⚠ S | ⚠ S | ⚠ S | ✗ CS | ⚠ S | ✗ CDFS |
| Admin · Cuentas por pagar | ⚠ SZ | ⚠ SZ | ⚠ SZ | ⚠ SZ | ⚠ SZ | ⚠ SZ | ⚠ S | ⚠ S | ⚠ S | ⚠ S | ⚠ S | ⚠ FS |
| Admin · Cartera de clientes y estado de cuenta | ⚠ SZ | ⚠ SZ | ⚠ SZ | ⚠ SZ | ⚠ SZ | ⚠ SZ | ⚠ S | ⚠ S | ⚠ S | ⚠ S | ⚠ S | ⚠ DFS |
| Admin · Informes (7 pestañas) | ⚠ SZ | ⚠ SZ | ⚠ SZ | ⚠ SZ | ⚠ SZ | ⚠ SZ | ⚠ S | ⚠ S | ⚠ S | ⚠ S | ⚠ S | ⚠ FS |
| Admin · Comparativo | ⚠ Z | ⚠ Z | ⚠ Z | ⚠ Z | ⚠ Z | ⚠ Z | ✓ | ✓ | ✓ | ✓ | ✓ | ⚠ F |
| Admin · Recaudos de cartera SAS | ⚠ Z | ⚠ Z | ⚠ Z | ⚠ Z | ⚠ Z | ⚠ Z | ✓ | ✓ | ✓ | ✓ | ✓ | ⚠ F |
| Admin · Proveedores y categorías | ⚠ Z | ⚠ Z | ⚠ Z | ⚠ Z | ⚠ Z | ⚠ Z | ✓ | ✓ | ✓ | ✓ | ✓ | ⚠ c |
| Admin · Clientes («Agregar cliente») | ⚠ Z | ⚠ Z | ⚠ Z | ⚠ Z | ⚠ Z | ⚠ Z | ✓ | ✓ | ✓ | ✓ | ⚠ S | ⚠ F |
| Admin · Usuarios (Agregar, contraseña) | ⚠ SZ | ⚠ SZ | ⚠ SZ | ⚠ Z | ⚠ Z | ⚠ Z | ⚠ S | ⚠ S | ⚠ S | ⚠ S | ⚠ S | ⚠ FS |
| Admin · Configuración | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Admin · Menú de usuario y «Editar mi cuenta» | ⚠ FTZ | ⚠ FTZ | ⚠ FTZ | ⚠ STZ | ⚠ STZ | ⚠ STZ | ⚠ FT | ⚠ FT | ⚠ FT | ⚠ FT | ⚠ ST | ⚠ FT |
| Admin · Preferencias | ✗ CFTZ | ⚠ FTZ | ⚠ FTZ | ⚠ STZ | ⚠ STZ | ⚠ STZ | ⚠ FT | ⚠ FT | ⚠ FT | ✗ CFT | ⚠ ST | ✗ CFPT |
| Logística · Inventario (y Nueva referencia) | ⚠ TZ | ⚠ TZ | ⚠ TZ | ⚠ TZ | ⚠ TZ | ⚠ TZ | ⚠ T | ⚠ T | ⚠ T | ⚠ T | ⚠ FT | ⚠ DFT |
| Logística · Compras (y Nuevo ingreso) | ⚠ FSZ | ⚠ SZ | ⚠ SZ | ⚠ SZ | ⚠ SZ | ⚠ SZ | ⚠ S | ⚠ S | ⚠ S | ⚠ FS | ⚠ S | ⚠ DFS |
| Logística · Detalle de compra | ✗ O | ✗ O | ✓ | ⚠ S | ⚠ S | ⚠ S | ✗ O | ✗ O | ✓ | ✗ O | ⚠ S | ✗ O |
| Logística · Borrador con lector | — | — | — | — | — | — | — | — | — | — | — | — |
| Logística · Etiquetas | ⚠ Z | ⚠ Z | ⚠ Z | ⚠ Z | ⚠ Z | ⚠ Z | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Logística · Movimientos | ✗ LZ | ⚠ Z | ⚠ Z | ⚠ Z | ⚠ Z | ⚠ Z | ✓ | ⚠ B | ⚠ B | ⚠ B | ⚠ B | ⚠ BDF |
| Logística · Agotados | ⚠ FZ | ⚠ Z | ⚠ Z | ⚠ TZ | ⚠ TZ | ⚠ TZ | ✓ | ✓ | ✓ | ⚠ F | ⚠ T | ⚠ F |
| Logística · Costos | ⚠ TZ | ⚠ TZ | ⚠ TZ | ⚠ TZ | ⚠ TZ | ⚠ TZ | ⚠ T | ⚠ T | ⚠ T | ⚠ T | ⚠ T | ⚠ DFT |
| Logística · Proveedores y categorías | ⚠ Z | ⚠ Z | ⚠ Z | ⚠ Z | ⚠ Z | ⚠ Z | ✓ | ✓ | ✓ | ✓ | ✓ | ⚠ c |
| Logística · Preferencias | ✗ CTZ | ⚠ TZ | ⚠ TZ | ⚠ TZ | ⚠ TZ | ⚠ TZ | ⚠ T | ⚠ T | ⚠ T | ✗ CT | ⚠ FT | ✗ CDFPT |
| Admin · Menú lateral (cajón) | ✓ | ✓ | ✓ | ✓ | ⚠ V | ✓ | ✓ | ✓ | ✓ | ✓ | ⚠ V | ✓ |
| Logística · Menú lateral (cajón) | ✓ | ✓ | ✓ | ✓ | ⚠ V | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ⚠ V |

Cómo leerla: la «Z» de toda la mitad WebKit es un solo problema (H-02); con esa corrección la mayoría de esas celdas pasa a ✓. Las «S» de las columnas de celular son las tablas anchas (H-03, H-04, H-08) y las de 734–863 px son el corte en 639 px (H-09).

**Veredicto.** El frontend es **parcialmente responsive**. La base está bien hecha: no hay desborde de página en ningún ancho (ni a 280 px), el menú pasa a cajón, los diálogos caben y se cierran, y los campos traen el teclado correcto. **No es plenamente usable en el celular** por cuatro grupos de fallas: (1) una función bloqueada (H-01); (2) contenido tapado o cortado que no se puede leer (H-05, H-06, H-07, H-22); (3) las tablas de dinero (Compras, Caja › Mes, cartera, cuentas e informes) no tienen versión de celular (H-03, H-04, H-08); (4) en iPhone, el zoom en cada campo (H-02). Para declararlo responsive faltan las recomendaciones 1 a 6; las demás pulen la experiencia.

## 5. Revisión estática

**Meta viewport** (`frontend/index.html:7`): `width=device-width, initial-scale=1.0`, sin `viewport-fit=cover`. Hoy no hace falta: la app no es PWA (no hay `manifest` ni `apple-mobile-web-app-capable`), y en Safari el propio navegador deja el contenido fuera del notch y de la barra de inicio. Por eso `env(safe-area-inset-*)` (`index.css:772-773, 869, 873`) vale 0 y no hace daño. Si algún día se instala como app (modo `standalone`), habrá que agregar `viewport-fit=cover` y `padding: env(safe-area-inset-*)` en la barra superior (`index.css:275`), en las barras fijas (`.ingreso-barra`, `.barra-lote` en `index.css:1940`) y en el pie de los diálogos de pantalla completa (≤ 639 px). No conviene agregar `maximum-scale=1` ni `user-scalable=no` para quitar el zoom: le quita el zoom a quien lo necesita (ver H-02).

**Puntos de quiebre.** Hay 22 valores distintos: 479/480, 520, 540, 560, 600, 639/640, 699/700, 719/720/721, 760, 767/768/769, 799/800, 859/860/861, 899/900, 960/961, 1000, 1099/1100, 1279 y 1699. Las incoherencias que causan fallas son tres: las tablas se apilan a 639 px pero las páginas pasan al flujo móvil a 768 (H-09); el cajón del admin aparece a 860 px y el de los demás roles a 960, y el admin, entre 861 y 959 (Pixel 7 en horizontal), ve el menú fijo abierto; Inventario cambia a tarjetas a 760 px de ancho de tarjeta. Propuesta: cuatro cortes con nombre (480, 640, 768 y 1100) y, para listas, *container queries* sobre el ancho real.

**Anchos y altos fijos en px que no se adaptan.** `listado.ts:24` (tarjetas de 224/164 px, H-10); `panel.css:296` (tendencia de 84 px, H-13); `index.css:3044-3054` (Compras, `min-width: 72rem` y columnas en px); `index.css:2315` (`width: 1%` en la celda de acciones de Caja, H-01); `index.css:2480-2481` (columna triple de 360 px y botones de fila de mínimo 104 px); `index.css:1268` (buscador de catálogos de mínimo 320 px; se corrige a 699 px o menos); `index.css:531` (buscador de mínimo 280 px; se corrige a 639 px o menos); `index.css:2010` (Auditoría de mínimo 1 100 px; se corrige a 767 px o menos, no a 768).

**`100vh` frente a `dvh`/`svh`.** Bien: `.pagina-tabla-fija`, `.detalle-compra`, los diálogos `cuenta`, `ficha`, `ingreso` y apilado, y el menú del admin usan `dvh`. Pendientes: `index.css:374` (menú de logística), `paginas/detalleProducto.css:10` (detalle de Agotados), `index.css:3372` (`92vh` en la ficha de referencia), `index.css:815` y `admin.css:419` (campana, `60vh`/`70vh`). `index.css:274` (`.marco { min-height: 100vh }`) no hace daño. `index.css:2708` es solo de escritorio (≥ 1 100 px). Pantallas de alto fijo en celulares bajos y en horizontal: `.pagina-tabla-fija` vuelve al scroll normal a 768 px de ancho o 600 px de alto (`index.css:2951-2954`), y no se encontraron zonas sin poder desplazarse, salvo el gráfico del Panel (H-13b).

**`hover` sin alternativa táctil.** La burbuja del margen (`panel.css:207`, `:hover` y `:focus-within`) sí abre con un toque en ambos motores (verificado). Los botones solo con icono de las filas llevan su texto en `title` (`BotonFila.tsx:58`), que no se ve al tocar. Los `:hover` de fila (`admin.css:170`, `index.css:639`) quedan pegados en iOS después del toque. Ninguna hoja usa `@media (hover: hover)`.

**`position: fixed` dentro de contenedores con `transform`.** No hay casos rotos. El menú de fila (`.menu-fila`, `index.css:1855`) y los diálogos se pintan en un portal en `body`; el cajón (`.menu`, con `transform`) no tiene descendientes fijos; `.menu-usuario-panel` (fijo a 479 px o menos) vive en la barra pegajosa, que no tiene `transform`. Hay que tener cuidado con `content-visibility: auto` (`panel.css:129,131`; `index.css:2846`): crea contención de pintado y recortaría cualquier elemento fijo o absoluto que se agregue dentro. `container-type` (`panel.css:112,289`; `comparativo.css:190,233,286`) crea bloque contenedor para los fijos, pero no recorta.

**Bloqueo del fondo.** Los diálogos ponen `body { overflow: hidden }` (`hooks/useBloquearScroll.ts:7-12`). En iOS 16 o más eso basta; en versiones anteriores el fondo se seguía desplazando (*a confirmar si el local tiene iPhone con iOS 15 o anterior*). El cajón no bloquea el fondo (H-20).

**Contraste.** No se midió en móvil. Ninguna regla de color de `index.css` ni de `admin.css` depende del ancho de la pantalla, así que no debería cambiar; queda *a confirmar* con `test:contraste`.

## 6. Recomendaciones priorizadas

1. **H-01, una línea de CSS:** `@media (max-width: 639px) { .tabla-caja.tabla-apilable td.acciones-fila { width: 100%; } }`. Devuelve «Renombrar» y «Desactivar».
2. **H-02, sin zoom en iPhone:** `@media (pointer: coarse) { input, select, textarea { font-size: max(16px, 1rem); } }`. Revisar las reglas que bajan la letra de campos dentro de etiquetas y de la ficha de referencia (`index.css:3390-3391`).
3. **H-05 y H-22, contenido cortado en diálogos:** `overflow-x: auto` alrededor de `.documento-items` y `flex-wrap: wrap` en `.modal-pie`.
4. **H-06 y H-15c, encabezados que se montan:** `flex-wrap` en `.encabezado-volver` y en `.cuenta-encabezado` a 639 px o menos, con las acciones en su propia fila.
5. **H-03 y H-04, Compras y Caja › Mes en tarjetas** a 639 px o menos.
6. **H-07, lector de Movimientos visible:** `scroll-margin-bottom` en el lector o la barra sin `sticky` en celular.
7. **H-08 y H-09:** apilar a 768 px o menos (o con *container queries*) y dar versión de tarjeta a Vencimientos, Saldos, Estado de cuenta y Usuarios.
8. **H-12:** cerrar los diálogos con Atrás (historial) y la misma pregunta de «¿Salir sin guardar?».
9. **H-11:** la campana se cierra al tocar fuera y al navegar en celular, y no convive con el menú del usuario.
10. **H-13 y H-14:** tendencia del Panel que se adapte, leyenda medida, y ficha de referencia con `dvh` y sin relleno en la caja que desplaza.
11. **H-10:** tarjetas de Inventario de alto variable o en rem, descripción con «…» y menos filas por página en celular.
12. **H-16 y H-19:** objetivos de 44 px en `pointer: coarse` (enlaces de códigos, «+ Crear categoría», paginación, hamburguesa, X y grupos del menú).
13. **H-17:** filtros plegables en celular.
14. **H-18:** `100vh` → `100dvh` en los cuatro lugares listados.
15. **H-20, H-21, H-23, H-24 y H-26:** Escape y bloqueo del fondo en el cajón, sombras en pestañas con scroll, letra mínima de 12 px, barra superior más baja en horizontal y `@media (hover: hover)`.
16. Unificar los puntos de quiebre (§5).
17. Repetir esta batería tras las correcciones, probar en un iPhone y un Android reales (zoom, barra de Safari, teclado, Atrás) y abrir un borrador de compra con el lector cuando exista uno en la base.

## 7. Anexo: capturas, datos y scripts

**Carpeta:** `C:\dev\verificacion-navegador\movil-admin\` (1 437 capturas, 324 MB).

**Capturas clave (ruta completa):**
- H-01: `C:\dev\verificacion-navegador\movil-admin\capturas\iphone-se-admin-caja-cuentas-acciones.png`, `C:\dev\verificacion-navegador\movil-admin\capturas\galaxy-s9p-admin-caja-cuentas-acciones.png`, `C:\dev\verificacion-navegador\movil-admin\capturas\iphone-se-admin-caja-cuentas-completa.png`
- H-02: `C:\dev\verificacion-navegador\movil-admin\capturas\iphone-se-admin-inventario-ficha.png`
- H-03: `C:\dev\verificacion-navegador\movil-admin\capturas\iphone-se-admin-compras-completa.png`, `C:\dev\verificacion-navegador\movil-admin\capturas\pixel-7-admin-compras.png`
- H-04: `C:\dev\verificacion-navegador\movil-admin\capturas\iphone-se-admin-caja-mes-completa.png`
- H-05: `C:\dev\verificacion-navegador\movil-admin\capturas\iphone-se-admin-vencimientos-ver-documento-final.png`, `C:\dev\verificacion-navegador\movil-admin\capturas\galaxy-s9p-admin-vencimientos-ver-documento-final.png`, `C:\dev\verificacion-navegador\movil-admin\capturas\iphone-se-admin-vencimientos-ver-documento-final-letra-grande.png`
- H-06: `C:\dev\verificacion-navegador\movil-admin\capturas\iphone-15-admin-compra-detalle.png`, `C:\dev\verificacion-navegador\movil-admin\capturas\iphone-se-logistica-compra-detalle.png`, `C:\dev\verificacion-navegador\movil-admin\capturas\moto-g4-logistica-compra-detalle.png`
- H-07: `C:\dev\verificacion-navegador\movil-admin\capturas\iphone-se-logistica-movimientos-salidas-al-cargar.png`, `C:\dev\verificacion-navegador\movil-admin\capturas\galaxy-s9p-logistica-movimientos-salidas-al-cargar.png`
- H-08: `C:\dev\verificacion-navegador\movil-admin\capturas\iphone-se-admin-usuarios.png`
- H-09: `C:\dev\verificacion-navegador\movil-admin\capturas\ipad-mini-admin-cartera-cliente.png`
- H-10: `C:\dev\verificacion-navegador\movil-admin\capturas\iphone-15-admin-inventario-desglose.png`, `C:\dev\verificacion-navegador\movil-admin\capturas\iphone-se-admin-inventario-desglose-letra-grande.png`
- H-11: `C:\dev\verificacion-navegador\movil-admin\capturas\iphone-se-admin-campana-y-menu-usuario.png`
- H-13: `C:\dev\verificacion-navegador\movil-admin\capturas\iphone-se-admin-panel.png`, `C:\dev\verificacion-navegador\movil-admin\capturas\iphone-se-admin-panel-completa.png`
- H-14: `C:\dev\verificacion-navegador\movil-admin\capturas\iphone-se-admin-inventario-ficha-final.png`, `C:\dev\verificacion-navegador\movil-admin\capturas\moto-g4-admin-inventario-nueva-referencia-final.png`
- H-15: `C:\dev\verificacion-navegador\movil-admin\capturas\iphone-15-admin-cartera-cliente-completa.png`, `C:\dev\verificacion-navegador\movil-admin\capturas\iphone-se-admin-cartera-cliente-letra-grande.png`
- H-17: `C:\dev\verificacion-navegador\movil-admin\capturas\iphone-se-admin-compras.png`, `C:\dev\verificacion-navegador\movil-admin\capturas\iphone-15-h-admin-compras.png`
- H-20: `C:\dev\verificacion-navegador\movil-admin\capturas\iphone-se-admin-menu-cajon.png`
- H-21: `C:\dev\verificacion-navegador\movil-admin\capturas\galaxy-s8-admin-caja-dia-completa.png`
- H-22: `C:\dev\verificacion-navegador\movil-admin\capturas\iphone-se-admin-preferencias-final.png`, `C:\dev\verificacion-navegador\movil-admin\capturas\plegable-280-admin-preferencias-final.png`
- H-24: `C:\dev\verificacion-navegador\movil-admin\capturas\iphone-15-h-admin-catalogos-nuevo-proveedor.png`
- Ayuda «?» con un toque (funciona): `C:\dev\verificacion-navegador\movil-admin\capturas\iphone-se-admin-panel-ayuda-margen-toque.png`

Nota sobre las capturas de página completa: los bloques inferiores del Panel salen en blanco porque usan `content-visibility: auto` y no se pintan fuera de la pantalla; al desplazar normalmente sí se ven. En WebKit, la de Inventario superó el límite de 32 767 px y no se generó.

**Datos:**
- `resultados\<perfil>.json`: las 903 mediciones, con detalle por pantalla.
- `resultados\especiales-iphone-se.json` y `resultados\especiales-galaxy-s9p.json`: pruebas puntuales.
- `resultados\iphone-se-admin-parcial-letra-grande.json`: muestra con la letra guardada del admin.
- `analisis.json`: agregado por hallazgo.
- `matriz.md` y `matriz.txt`: la matriz.
- `registros-*.txt`: salida de cada corrida.

**Scripts** (Node + `playwright-core`; toda petición a `/api` o `/sanctum` que no sea GET se aborta, salvo `/api/login` y `/sanctum/csrf-cookie`):
- `comun.mjs`: perfiles, sesión (un inicio de sesión por rol, que se reutiliza mientras siga viva), bloqueo de escrituras y la función `medir()` con todas las medidas.
- `recorrer.mjs <perfil> [rol] [--letra-real] [--solo=ids]`: recorrido de 76 estados, diálogos y cajón.
- `especiales.mjs <perfil>`: Atrás, ayuda táctil, campana persistente, menú de fila, botones de Caja › Cuentas y lector de Movimientos.
- `explorar.mjs`: inventario de botones y pestañas por pantalla.
- `depurar.mjs`: evaluación puntual en una pantalla.
- `analizar.mjs` y `matriz-md.mjs`: agregado y matriz.
- `correr-todo.sh` (12 perfiles en serie, un navegador a la vez) y `correr-extra.sh` (repeticiones y extras; no llegó a correr completo, ver §2).
