# Revisión responsive en celulares y tablet: mostrador, contable, páginas públicas y componentes comunes

Rama `rf-21-modulo-contable` en `f95f361`, servida en http://localhost:5173 con la base `inventario_verificacion`. Revisión hecha el 11-dic-2026, **solo lectura**: no se editó código y no se creó ni cambió ningún dato. Ningún recorrido llegó a intentar una petición de escritura (0 peticiones bloqueadas en los 44 archivos de resultados).

---

## 1. Resumen para el dueño

1. **Consultar** desde el celular sí funciona: Cartera, Inventario, Vencimientos, Informes, Comparativo y Recaudos cargan, no se salen de la pantalla y se manejan con el dedo. Las tablas del contable, eso sí, se ven a pedazos y hay que deslizarlas de lado.
2. **Vender, cobrar y cerrar caja desde un celular todavía no es confiable.** Hay tres fallas que bloquean el trabajo:
   - **Venta con el aviso «Hay días sin cerrar».** Cuando aparece el aviso, la pantalla de Venta se monta encima de sí misma y el campo para escanear queda tapado.
   - **«Registrar abono».** En la mayoría de los celulares no deja ver ni elegir las facturas a las que se aplica el abono.
   - **«Cerrar venta» con el celular acostado.** Quedan unos 40 px para escribir cómo pagó el cliente.
3. **En iPhone,** al tocar casi cualquier casilla la pantalla se agranda sola (la letra de las casillas es pequeña) y luego hay que alejarla con los dedos.
4. **En la venta,** el total y «Cerrar venta» quedan tres pantallas más abajo, y varios botones («Quitar», la papelera, la flecha) son muy pequeños para el dedo.
5. **En la Caja,** la tabla de movimientos corta los textos y hasta el total en pesos («+$ …»).
6. **En Android,** el botón «atrás» con una ventana abierta saca de la pantalla y se pierde lo escrito.
7. **En la tablet** (iPad) funciona bien en vertical y es aceptable en horizontal.
8. **Lo más urgente,** en este orden: el aviso de días sin cerrar en Venta, «Registrar abono», «Cerrar venta» en horizontal y la letra de las casillas en iPhone. Son arreglos de presentación (CSS), sin tocar datos ni reglas.

---

## 2. Dispositivos y método

| Perfil (archivo) | Equipo emulado | Ventana | Motor |
|---|---|---|---|
| `iphone-se` | iPhone SE | 320×568, dpr 2 | WebKit (Safari) |
| `iphone-15` | iPhone 15 | 393×659, dpr 3 | WebKit |
| `iphone-15-pro-max` | iPhone 15 Pro Max | 430×739, dpr 3 | WebKit |
| `ipad-mini` | iPad Mini vertical | 768×1024, dpr 2 | WebKit |
| `ipad-mini-h` | iPad Mini horizontal | 1024×768, dpr 2 | WebKit |
| `iphone-15-h` | iPhone 15 horizontal | 734×343, dpr 3 | WebKit |
| `moto-g4` | Moto G4 | 360×640, dpr 3 | Chromium (Chrome del equipo) |
| `galaxy-s8` | Galaxy S8 | 360×740, dpr 3 | Chromium |
| `pixel-7` | Pixel 7 | 412×839, dpr 2,625 | Chromium |
| `galaxy-s9p` | Galaxy S9+ | 320×658, dpr 4,5 | Chromium |
| `pixel-7-h` | Pixel 7 horizontal | 863×360, dpr 2,625 | Chromium |
| `plegable-280` | Plegable cerrado | 280×653 (perfil del Pixel 7) | Chromium |

**Método**
- **Herramienta.** Playwright 1.49 (`playwright-core`) con los perfiles de `devices[...]`: viewport, `deviceScaleFactor`, `isMobile`, `hasTouch` y userAgent. Un solo navegador a la vez.
- **Letra.** Normal, inyectando `html { --escala-letra: 1 !important }`. Muestra con letra «muy grande» (`1.25`) en el contable, en iPhone SE, iPhone 15, Moto G4 y Pixel 7. El mostrador no tiene preferencias de letra.
- **Sesión.** Se inició una vez por rol (`mostrador`, `contable`) y se reutilizó en todos los contextos. Las páginas públicas se revisaron sin sesión.
- **Solo lectura.** Una regla de red aborta toda petición a `/api` que no sea GET, salvo `/api/login` y `/sanctum/csrf-cookie`. Se abrieron diálogos y se escribió en campos, pero nunca se envió nada.
- **Estados simulados.** Para ver estados que la base de demostración no tiene, se interceptaron **respuestas GET** solo dentro del navegador:
  - una venta de contado abierta con 7 unidades en 4 referencias y una a crédito abierta;
  - un documento por pagar en Vencimientos;
  - días sin cerrar (`/caja/dias-pendientes`) y una venta abierta desde ayer.

  En la venta simulada, «Base» e «IVA» salen en $ 0 por cómo se armó la simulación: no es una falla.
- **Qué se midió, con código** (`getBoundingClientRect`, `getComputedStyle`, `scrollWidth` y `elementFromPoint`):
  - scroll horizontal de la página y elementos que se salen;
  - scroll lateral interno;
  - objetivos táctiles de menos de 44 y de 24 px, y vecinos pegados;
  - `font-size` e `inputMode` de cada campo;
  - texto cortado;
  - letra mínima;
  - elementos fijos y lo que tapan;
  - tablas apilables;
  - por cada diálogo: si cabe, quién desplaza, si la X y el pie se alcanzan, el cierre con Escape y con «atrás».
- **Capturas.** 1.273, de la pantalla visible y, cuando aporta, de la página completa.
- **Teclado del celular (aproximado).** Se redujo el alto de la ventana con el foco en la clave: −47 % en vertical y −55 % en horizontal.
- **Fuera del alcance de la emulación (a confirmar en un equipo real):**
  - las barras dinámicas de Safari (`100vh`);
  - el teclado real;
  - el gesto de atrás de iOS;
  - el agrandado de texto al girar el iPhone;
  - el comportamiento del lector de códigos Bluetooth.

---

## 3. Hallazgos

La severidad va de **crítico** (no se puede usar) a **bajo**. «WK» es WebKit (Safari en iPhone/iPad) y «Cr», Chromium (Android). Las rutas son relativas a `frontend/src/`; las capturas están en `C:\dev\verificacion-navegador\movil-operacion\`.

### 3.1 Críticos

| ID | Pantalla (rol) | Dónde | Medida que lo prueba | Capturas | Causa probable | Corrección sugerida |
|---|---|---|---|---|---|---|
| **C-01** | Venta con el aviso «Hay N días sin cerrar» (mostrador). También afecta Cartera del cliente y la Caja, que usan el mismo patrón. | **Ambos motores.** Medido en iPhone SE, Pixel 7 y 280 px. Por el CSS, alcanza a todo ancho ≤ 899 px o alto ≤ 600 px cuando hay una venta abierta. | `.pagina-venta` queda forzada a **374 px** de alto (SE) con **598 px** de contenido. `elementFromPoint` en el centro del escáner y de «Nueva venta a crédito» devuelve otro elemento: la lista de «Ventas cerradas recientes» los tapa. En Pixel 7 la lista tapa el selector «Venta abierta» y el escáner; la cantidad (− 1 +) flota sobre la lista. | `iphone-se-sonda-franja-mostrador-venta.png`, `iphone-se-alertas-venta.png`, `pixel-7-alertas-venta-panel.png` | `index.css:3798` `.contenido:has(> .franja-caja) .pagina-venta { height: calc(100dvh … - var(--alto-franja)) }` tiene más especificidad (`:has`) que la regla móvil `index.css:3813-3815` `.pagina-venta { height: auto; overflow: visible }`. El alto fijo vuelve en celular y el contenido se desborda sobre lo que sigue. Igual en `index.css:3414` (`.pagina-tabla-fija`) frente a `index.css:2951-2952`, y en `index.css:3413` (`.detalle-compra`). | Dentro de `@media (max-width: 899px), (max-height: 600px)`, agregar `.contenido:has(> .franja-caja) .pagina-venta { height: auto; max-height: none; }`. Lo mismo para `.pagina-tabla-fija` y `.detalle-compra` en sus cortes de 768/600. Otra opción: mover las reglas con `:has(> .franja-caja)` dentro de las media queries de escritorio (`min-width: 900px and min-height: 601px`). |
| **C-02** | «Registrar abono»: recibo repartido en facturas, desde la lista y desde el detalle (mostrador). | **Ambos motores**, en todo celular vertical de menos de 720 px de ancho y en los dos horizontales. | Lista de facturas `.aplicaciones-lista`: **0 px** de alto (con 100–106 px de contenido) en iPhone SE, Moto G4, Galaxy S9+, 280 px, iPhone 15 horizontal y Pixel 7 horizontal; **41 px** en iPhone 15. El cuerpo tiene `overflow: hidden`, así que no se puede desplazar hasta la lista, ni marcar o desmarcar facturas, ni cambiar el valor por factura. Además, el diálogo mide el 100 % del alto pero arranca a 16 px: se sale **16 px** por abajo en todos los celulares verticales (SE 584/568, iPhone 15 675/659, Pro Max 755/739, Pixel 7 855/839…) y recorta el pie («Registrar abono» cortado). Con letra 12,75 px en todos sus campos. | `iphone-se-mostrador-cartera-recibo-escrito.png`, `iphone-15-mostrador-cartera-recibo-escrito.png`, `iphone-15-h-mostrador-cartera-recibo-escrito.png`, `galaxy-s9p-mostrador-cartera-recibo-escrito.png` | `index.css:3605` `.modal.modal-amplio { overflow: hidden; padding: 16px; }` le gana a `index.css:1867` `.modal-apilado { padding: 0 }` (≤ 639). `index.css:3657` da al diálogo `height: 100dvh`. `index.css:3602` `.dialogo-amplio .dialogo-apilado-cuerpo { overflow: hidden }` y `index.css:3622` `.aplicaciones-lista { flex: 1 1 auto; min-height: 0 }` dejan a la lista solo el alto sobrante, que en celular es 0. | En `@media (max-width: 719px), (max-height: 500px)`: `.modal.modal-amplio { padding: 0 }`; `.dialogo-amplio .dialogo-apilado-cuerpo { overflow-y: auto }`; `.aplicaciones-lista { flex: none; min-height: 0; max-height: none; overflow: visible }`, con un solo scroll en el cuerpo y el pie fijo. Agregar un caso de prueba a 320×568 y 734×343. |
| **C-03** | «Cerrar venta» con el celular en horizontal (mostrador). | **Ambos motores**: iPhone 15 horizontal y Pixel 7 horizontal. | El cuerpo desplazable (ítems y forma de pago) mide **36 px** (iPhone 15 horizontal, con 454 de contenido) y **40 px** (Pixel 7 horizontal, con 559). Cabecera y pie con totales y botones ocupan el resto de un diálogo de 274 px. No se ve ningún ítem y la cuenta y el valor del pago no se alcanzan con comodidad: la venta de contado no cierra sin pagos que sumen el total (S-48). | `iphone-15-h-mostrador-venta-cerrar.png`, `pixel-7-h-mostrador-venta-cerrar.png` | `index.css:2193` `.cierre-modal { max-height: 80dvh }`. La versión de pantalla completa (`index.css:2207-2209`) solo se activa con `max-width: 480px`, no con pantallas bajas. El pie de totales (`DialogoCerrarVenta.tsx`) es alto: base, IVA, total y botones, unos 200 px. | Agregar `, (max-height: 500px)` a la media query de `index.css:2207`. En pantallas bajas, dejar en el pie solo el total y los botones (base e IVA dentro del cuerpo), o que el diálogo completo se desplace con el pie fijo. |

### 3.2 Altos

| ID | Pantalla (rol) | Dónde | Medida | Capturas | Causa probable | Corrección sugerida |
|---|---|---|---|---|---|---|
| **A-01** | Todos los campos de todas las pantallas (todos los roles), incluido el Login. | **Solo WebKit** (Safari en iPhone y iPad): con letra menor de 16 px hace zoom al enfocar y queda acercado. En Android no pasa. | Letra medida en todos los dispositivos con letra normal: campos dentro de etiqueta o de diálogo, **12,75 px**; Login, **12,3 px**; cantidad de la venta y buscadores, **15 px**. Solo el escáner pasa (18,75 px). Con «muy grande» suben a 18,75 px y el problema desaparece. | `iphone-se-mostrador-cartera-recibo-escrito.png` (también en cualquier diálogo) | `index.css:137` raíz de 15 px; `index.css:575-577` `input, select, textarea { font: inherit }`; `index.css:579` `label { font-size: 0.85rem }`, que los campos heredan; `index.css:1114` `.login label { font-size: 0.82rem }`. | `@media (pointer: coarse) { input, select, textarea { font-size: max(16px, 1rem); } }`. No bloquear el zoom con `maximum-scale`, que hoy está bien permitido. |
| **A-02** | Caja › Movimientos (mostrador). | **Ambos motores**, en celulares verticales. iPad y horizontales se ven bien. | La tabla **no se apila** (no es `.tabla-apilable`). Con `table-layout: fixed` y anchos en %, en iPhone SE la columna Valor mide **41 px**: el total «+$ 110.000» necesita 94 y se ve «+…». En Moto G4 se muestra 49 de 94 px y en Pro Max, 61 de 94 px. Cabeceras «CONCEPTC», «CUENT/» cortadas sin «…». Tipo, Concepto y Cuenta quedan en «Recaud…», «Taller El …», «Banc…». | `iphone-15-mostrador-caja-0912-completa.png`, `moto-g4-mostrador-caja-0912.png` | `paginas/mostrador/cierre/ListaMovimientos.tsx:162` (`tabla-caja caja-tabla-movimientos`, sin `tabla-apilable` ni `data-etiqueta`). `index.css:3963-3968` (anchos fijos a cualquier ancho). `index.css:3976` (`td { overflow: hidden; text-overflow: ellipsis }`), que también alcanza al `tfoot`: la excepción de `index.css:3983` es solo para `tbody`. | Hacerla apilable en ≤ 639 px (`tabla-apilable` y `data-etiqueta` en cada celda, como Cartera). Como mínimo: `.caja-tabla-movimientos tfoot td.col-numero { overflow: visible; text-overflow: clip; white-space: nowrap }` y dejar que Tipo y Concepto partan línea en celular. |
| **A-03** | Venta abierta (mostrador). | **Ambos motores**, en todos los celulares. | Con solo 4 referencias, la barra «Total / Cerrar venta» empieza a **1.762–1.802 px** (pantallas de 568 a 839 px): unas 3 pantallas más abajo. No es fija (`position: static`). Tras cada escaneo no se ve el total y para cerrar hay que bajar hasta el final. Cada tarjeta de ítem mide unos 300 px. | `iphone-15-mostrador-venta-abierta-completa.png` | `index.css:3813-3820`: en ≤ 899 px todo vuelve al flujo normal y `.barra-total` (`index.css:2150`) no se fija. | En ≤ 899 px: `.pagina-venta .barra-total { position: sticky; bottom: 0; background: var(--panel); box-shadow: var(--sombra-barra-fija); z-index: 2 }`, como ya hace Compras en `index.css:989`. Compactar la tarjeta del ítem: código y chevron en la misma línea que la referencia y sin la fila «Código» aparte. |
| **A-04** | Vencimientos, Cuentas por pagar, Cartera de clientes, detalle de cuenta de cliente o proveedor, Informes (contable). | **Ambos motores**: en todos los celulares y también en iPad. | Las tablas no se apilan: se ven por una ventana con scroll lateral sin pista visual (en iOS la barra no se ve). Visible/total: Vencimientos **233/1170 px** (SE), 306/1170 (iPhone 15), 681/1170 (iPad vertical); Cartera 233/990; detalle de cliente 217/787; Informes › Devoluciones 221/1110. En iPhone SE se ven 2 de unas 9 columnas (Estado, Tipo): quién, cuánto y los botones «Ver» y «Pagar» quedan a más de 800 px a la derecha. | `iphone-se-contable-vencimientos-completa.png`, `ipad-mini-contable-vencimientos.png`, `iphone-se-contable-informes-compras.png` | `paginas/contable/Vencimientos.tsx:130`, `Saldos.tsx:189`, `Informes.tsx:371`, `CuentaContable.tsx:205` y `:308`, `EstadoCuenta.tsx:64`: tablas `tabla-desplazable tabla-viva` sin versión apilada. `index.css:2951-2954` solo cambia a `overflow-x: auto`. | En ≤ 639 px, tarjetas (`tabla-apilable` y `data-etiqueta`) con lo esencial arriba (titular, documento, pendiente, vence) y las acciones visibles. En tablet: fijar la primera columna (`position: sticky; left: 0`), poner las acciones al inicio y agregar un degradado o sombra que indique que hay más a la derecha. |
| **A-05** | Todos los diálogos (todos los roles). | **Ambos motores.** Medido con «atrás» del historial; equivale al botón atrás de Android y al gesto de iOS. | Recorrido Cartera → (menú) Venta → «Nueva venta a crédito» → atrás: la aplicación **sale a /cartera** y el diálogo desaparece sin preguntar «¿Salir sin guardar?», aunque haya algo escrito. Pasa igual en los 12 perfiles. | `moto-g4-mostrador-atras-con-dialogo.png` | `componentes/Dialogo.tsx` y `componentes/dialogoCierre.ts` no agregan una entrada al historial ni escuchan `popstate`. | Al montar un diálogo, `history.pushState({ dialogo: id }, '')`. En `popstate`, llamar a `solicitarCierre()` (si hay cambios, la misma pregunta de salida) y, al cerrar con la X, hacer `history.back()` para no dejar entradas sueltas. |
| **A-06** | Venta abierta y otros controles frecuentes (mostrador; también contable y comunes). | **Ambos motores.** En iPad (táctil y ancho) varios controles conservan el tamaño de escritorio. | Por debajo de 44 px:<br>• papelera «Quitar todas las unidades»: **17×44** en todos los celulares, aplastada en la tarjeta;<br>• chevron del grupo: **24×24** (18×24 a 280 px);<br>• «Quitar» y «Quitar 1»: **73–83×28**;<br>• «Sí/No» de quitar: 31×28 y 38×28 en iPad (44×44 en ≤ 720 px);<br>• «Abrir la venta #N» de recientes: 54×28;<br>• X de los diálogos y botón del menú: 36×36;<br>• botones del pie de los diálogos: 38 px de alto;<br>• paginación: 32×32;<br>• «Ver cuenta de …» (Vencimientos) y «Ver el detalle del costo» (Inventario): 20 px de alto;<br>• botones de la Caja en iPad horizontal: 36 px; pestañas: 34 px. | `iphone-se-mostrador-venta-quitar.png`, `ipad-mini-h-mostrador-venta-abierta.png` | `index.css:3869` (`.tabla-venta .icono-accion` de 28 px, que la tarjeta flex encoge a 17); `index.css:3823` (`.chevron-fila` 1,6 rem); `index.css:2470` y `:3852` (28 px); `index.css:292-293` (`.icono-boton` 2,4 rem); `index.css:885` (paginación 2,1 rem); `paginas/mostrador/cierre/caja.css:15-18` (36 px en 769–1099 px). Los cortes van por ancho y `(pointer: coarse)` casi no se usa (7 veces). | Un bloque `@media (pointer: coarse)` que lleve a 44 px como mínimo botones, chevron, X, paginación y enlaces de fila, y `flex: none` en `.icono-accion` dentro de las tarjetas. Separar «Quitar» de la papelera al menos 8 px. |

### 3.3 Medios

| ID | Pantalla (rol) | Dónde | Medida | Capturas | Causa probable | Corrección sugerida |
|---|---|---|---|---|---|---|
| **M-01** | «Cerrar venta» en celular vertical (mostrador). | Ambos motores. | El cuerpo útil mide 277 px (SE), 362 (Moto G4) y 412 (iPhone 15). La tabla de ítems no se apila y desborda: **501 px en 360** (Moto G4) y 545 en 430 (Pro Max), con «PRECIO UNITA» cortado. La forma de pago queda debajo de la tabla y el select muestra «Efectivo (Efec». | `iphone-se-mostrador-venta-cerrar.png`, `iphone-se-mostrador-venta-cerrar-escrito.png` | `paginas/mostrador/venta/DialogoCerrarVenta.tsx:172` (`tabla-cierre`, sin versión apilada) y el pie alto (ver C-03). | Apilar la tabla en ≤ 639 px, o mostrar solo «N unidades de M referencias» con un «Ver ítems» plegable. Poner la forma de pago arriba. |
| **M-02** | Cartera del cliente (mostrador). | Ambos motores, < 640 px. | Hueco de **210 px** entre el rótulo «Buscar» y su campo: `.busca` mide 210 px de alto con `flex: 1 1 210px` dentro de una columna. Además, el nombre del cliente se corta («Taller El …», «Doc. 900555111 · …») y el selector «Ventas a crédito \| Estado de cuenta» se corta en «Estado de cu» (290/339 px). | `iphone-15-mostrador-cartera-cliente.png`, `iphone-15-pro-max-sonda-cartera-buscar.png` | `index.css:2070` `.filtros-ventas-cartera .busca { flex: 1 1 14rem }` dentro de `.campo-buscar` en columna (`index.css:4290`); la corrección (`flex: none`) solo existe en ≥ 640 px (`index.css:4296`). Nombre: `index.css:3455-3456` (`white-space: nowrap; text-overflow: ellipsis`). | Mover `.fila-detalle .filtros-ventas-cartera .campo-buscar .busca { flex: none }` fuera de la media query. En ≤ 639 px, dejar que `h1` y `.cuenta-datos` partan línea (`white-space: normal`) y que el segmentado ocupe el ancho (`flex-wrap: wrap` u opciones iguales). |
| **M-03** | Texto completo solo en `title` (mostrador y contable). | Ambos motores: en táctil no hay tooltip. | Descripción del ítem en la venta («DE-IM204-A REGULADO…»), proveedor («Distribuidora E…»), nombre del cliente, Concepto y Cuenta en Caja. Hay 191 usos de `title=` en 65 componentes. | `iphone-15-mostrador-venta-abierta-completa.png`, `ipad-mini-h-mostrador-venta-abierta.png` | `index.css:3863-3864` (`.ref-linea1/2` en una línea), `index.css:3455`, `index.css:3985`. | En ≤ 639 px o `(pointer: coarse)`, permitir 2–3 líneas (`-webkit-line-clamp: 2`) o mostrar el texto completo en la tarjeta. No depender de `title` para información que hace falta. |
| **M-04** | Controles segmentados con scroll lateral escondido (mostrador y contable). | Ambos motores. | Informes: **7 pestañas en 223 px** (1.142 de contenido) en iPhone SE; en iPhone 15 se ven 2. Filtros de la Caja: 302/560 px; «Ingresos (0)» cortado y «Recaudos» y «Empleados» fuera de vista. Detalle de cuenta del contable: «Facturas con saldo \| Historial» 217/468. | `iphone-15-mostrador-caja-0912-completa.png`, `iphone-se-contable-informes-compras.png` | `index.css:1478` `.segmentado { overflow-x: auto; scrollbar-width: thin }`; `paginas/mostrador/cierre/caja.css:79-80`. | En ≤ 639 px: que el segmentado parta en dos filas (`flex-wrap: wrap`), o usar un `select` para Informes. Si se mantiene el scroll, agregar un degradado al borde y llevar la opción elegida a la vista (`scrollIntoView`). |
| **M-05** | Foco automático del escáner (mostrador). | Sobre todo Chromium (Android): el foco por código puede abrir el teclado virtual. **A confirmar en un equipo real** con y sin lector Bluetooth. | El campo nace enfocado y **recupera el foco tras cualquier toque**: al tocar texto o al responder «No» en Quitar, `document.activeElement` vuelve a ser `input.escaner` (iPhone 15 Pro Max y Moto G4). Además, la página salta hasta el campo (`scrollY` cambió a 491). En un Android sin lector físico, el teclado taparía media pantalla tras cada acción. | (medida en `scripts/sonda-promax.json`, `scripts/sonda-motog4.json`) | `paginas/mostrador/Venta.tsx:342-347` (`reenfocar` en `onBlur`, `Venta.tsx:497`) y `Venta.tsx:150`. | En `(pointer: coarse)`: no reenfocar en `onBlur`, o usar `inputMode="none"` cuando haya un lector físico, con un botón «Teclado» para digitar. Reenfocar con `preventScroll: true`. |
| **M-06** | Centro de alertas con la alerta fija de «venta de un día anterior» (mostrador). | Ambos motores, en celulares. | En Venta el panel se abre solo (`centro-alertas abierto`) y **tapa la franja «Ir a cerrar» y su X** (`elementFromPoint` sobre esos botones devuelve el panel). Tocar fuera no lo cierra; solo se cierra con su X. | `iphone-se-alertas-venta.png`, `pixel-7-alertas-venta-panel.png` | `index.css:779` y `:872-874` (`.centro-alertas.en-barra` fijo bajo la barra, a lo ancho); la franja va arriba del contenido. | En celular, mostrar el panel como hoja inferior, o desplazar el contenido mientras está abierto. Cerrar al tocar fuera (como el menú de usuario). |
| **M-07** | Páginas legales: índice plegable y anclas (públicas). | Ambos motores, < 960 px (todos menos el iPad horizontal). | Tras tocar una sección del índice, el título queda **214–446 px por encima** de la pantalla (`#marco-legal` top = −446 en iPhone SE). El índice se pliega después de que empezó el desplazamiento y todo sube. En iPad horizontal, top = 84 (correcto). | `iphone-se-publico-legal-datos-ancla.png` | `paginas/legal/PaginaLegal.tsx:39-49`: `scrollIntoView` y luego `setAbierto(false)`. | Plegar primero y desplazar en el cuadro siguiente (`requestAnimationFrame` o un `useEffect` con la sección pendiente), o no plegar al navegar. |
| **M-08** | Preferencias (contable). | Ambos motores, a 320 y 280 px. | Los tres botones del pie no caben: **«Restablecer» queda cortado por la izquierda** (`dentro: false`) en iPhone SE y a 280 px. | `iphone-se-contable-preferencias-abajo.png` | `index.css:1048-1051` `.modal-pie { display: flex; justify-content: flex-end }` sin `flex-wrap`. | `.modal-pie { flex-wrap: wrap }` y, en ≤ 360 px, `button { flex: 1 1 auto }`. |
| **M-09** | Venta en iPad horizontal (mostrador). | WebKit, iPad Mini horizontal. | El menú lateral está abierto por defecto (≥ 960 px). Con la columna de acciones de 180 px fijos, «Referencia» solo muestra «DE-IM204…» y «Distribuidora E…»; entre la intro, las acciones, las fichas y el escáner, la tabla deja ver **1–2 ítems**. | `ipad-mini-h-mostrador-venta-abierta.png` | `componentes/Layout.tsx:96` (cajón solo por debajo de 960); `index.css:3841-3846` (`col-acc` de 180 px, números con `clamp`). | En la Venta, con `(pointer: coarse)` o menos de 1280 px, plegar el menú por defecto. Esconder el párrafo de introducción en tablet y reducir `col-acc`. |
| **M-10** | Alturas con `100vh` (comunes). | **Solo WebKit** (barras dinámicas de Safari). **A confirmar en un iPhone real**: la emulación no las reproduce. | Usan `100vh`:<br>• `.menu-interior` (`index.css:374`, máximo del cajón): el final del menú puede quedar bajo la barra inferior de Safari;<br>• el modal de detalle de producto (`paginas/detalleProducto.css:10`, `max-height: calc(100vh - 4rem)`), que se abre desde Inventario;<br>• `.login` (`index.css:1060`);<br>• `.legal` y su índice (`paginas/legal/legal.css:4`, `:58`). | — | Ver la columna anterior. | Cambiar por `100dvh` (con `100vh` de respaldo antes), como ya se hace en los diálogos. |

### 3.4 Bajos

| ID | Pantalla | Dónde | Medida / evidencia | Causa | Corrección |
|---|---|---|---|---|---|
| B-01 | Menú lateral como cajón (comunes) | Ambos motores | Cierra bien con el velo (toque). **No cierra con Escape**, y con el cajón abierto la página de fondo sigue desplazándose: rueda medida en Chromium; `body` sin bloqueo. | `componentes/Layout.tsx:265` (velo) sin manejador de teclado ni bloqueo de scroll | `useEscape` y `useBloquearScroll` mientras el cajón está abierto en < 960 px |
| B-02 | Menú de usuario (comunes) | Ambos motores | No se cierra con Escape (12/12 perfiles). El panel cabe en todos. | `componentes/MenuUsuario.tsx` | Cerrar con Escape |
| B-03 | Letra mínima (comunes) | Ambos motores | Títulos de grupo del menú: **10,8 px**. Segunda línea de los ítems de la venta y enlaces legales: 11,25 px. Contador de la campana: 0,75 rem. | `index.css:379` (0,72 rem), `index.css:3864` | Mínimo 12 px (0,8 rem) |
| B-04 | Ancho extremo de 280 px | Chromium | Sin scroll horizontal de página, pero:<br>• los botones de la Venta se salen unos 18 px de su tarjeta;<br>• «N registros» de la paginación sobresale 2–8 px;<br>• el segmentado «Estado» del detalle de cuenta contable, +29 px;<br>• chevron de 18×24. | Anchos mínimos de botones y segmentados | `flex-wrap` y `min-width: 0` en esas filas |
| B-05 | Letra «muy grande» a 320 px (contable) | WebKit (iPhone SE) | **Comparativo con scroll horizontal de toda la página** (345 > 320): el segmento «Mismo mes del año pasado» sobresale +25 px. «N registros», +17 a +25 px. «Estado», +37 px. En 360–412 px no hay desborde. | Segmentado de `paginas/contable/comparativo` sin partir línea | `flex-wrap: wrap` en el segmentado del Comparativo |
| B-06 | Celular en horizontal (comunes) | Ambos motores | La barra superior fija ocupa **60 de 343 px** (17 %) en todas las pantallas; los diálogos se reducen a 311 px con scroll interno. | `index.css:275-285` | En `(max-height: 500px)`, barra de 48 px o que se oculte al desplazar |
| B-07 | Inventario en solo lectura (mostrador) | Ambos motores | Tarjetas de alto fijo en px: quedan unos 100 px en blanco con letra normal y riesgo de recorte con textos largos. El costo es un enlace de 20 px de alto. | `paginas/inventario/listado.ts:24` (`ALTO_TARJETA`), `paginas/Productos.tsx:171-173` | Medir el alto real de la tarjeta (virtualizador con medición) o calcularlo en `rem` |
| B-08 | Vencimientos con muchos filtros en celular (contable) | Ambos motores | En iPhone SE los 5 filtros apilados empujan la tabla a unos 590 px de la parte de arriba. | Barra de filtros sin plegar | En ≤ 639 px, plegar los filtros tras un botón «Filtros (N)» |
| B-09 | Agrandado de texto al girar (comunes) | **Solo WebKit.** A confirmar en un iPhone real | No hay `-webkit-text-size-adjust` en ninguna hoja: Safari puede agrandar el texto al pasar a horizontal. | `index.css` (ausente) | `html { -webkit-text-size-adjust: 100%; text-size-adjust: 100%; }` |
| B-11 | Caja › Por cuenta (mostrador) | Ambos motores, en todos los celulares verticales | Las cabeceras «Entradas», «Salidas» (y «Neto» a 280 px) se cortan sin «…»; las cifras sí se ven. | `index.css:3952` (`.tabla-por-cuenta th, td { overflow: hidden }` con `table-layout: fixed`) | Abreviar en ≤ 639 px («Entra», «Sale») o permitir dos líneas en `th` |
| B-10 | Escape en «Nueva venta a crédito» (mostrador) | Ambos motores | El primer Escape lo consume el buscador de clientes; hace falta un segundo. Es aceptable. | `componentes/mostrador/SelectorCliente.tsx` | Opcional |

### 3.5 Lo que funciona bien (verificado)

- **Sin scroll horizontal de página** en ninguna pantalla ni dispositivo con letra normal, incluido 280 px. La única excepción es B-05, con letra muy grande.
- **Diálogos genéricos** (Registrar gasto, Recaudo SAS, Recaudo Henry, Empleados con préstamo y abono, Efectivo esperado y cierre, Nueva venta a crédito, y «Ver» y «Pagar» del contable): caben; la X y los botones del pie quedan dentro de la pantalla y libres; el cuerpo se desplaza por dentro; no quedan detrás de la barra superior (z 40 sobre 30); cierran con la X y con Escape (en el contable, al primer Escape).
- **«¿Salir sin guardar?»** aparece al cerrar con cambios y cabe en los 12 perfiles: botones de 38 px de alto, que pasan a 58 px al apilarse en ≤ 360 px.
- **Cajón del menú:** abre y cierra; el velo cubre bajo la barra y cierra al tocarlo; al cerrarlo no queda la página corrida (`scrollX = 0`, menú en −294 px). En horizontal el menú se desplaza por dentro (243/323 px) y el final queda alcanzable.
- **Menú de usuario y campana:** el panel cabe a lo ancho (16 px por lado) en todos; la campana mide 44×44.
- **Login con teclado (aproximado):** con la ventana reducida, la clave y «Entrar» quedan visibles y alcanzables en los 12 perfiles, también en iPhone SE (301 px visibles) e iPhone horizontal (154 px).
- **Tablas apilables:** Cartera, el detalle de Cartera y la venta abierta se apilan en tarjetas con etiqueta y valor, sin valores encimados. Las páginas legales desplazan sus tablas dentro de su recuadro (254/510 px en SE) sin romper la página.
- **Comparativo:** los gráficos se ajustan a su contenedor (223 px en SE) y la tabla de datos se abre y cabe con scroll propio. «Otro mes» y «Mismo mes del año pasado» funcionan.
- **Teclados numéricos:** los montos usan `CampoMoneda` (`inputMode` decimal o numérico) y las cantidades, `inputMode="numeric"`. El teléfono usa `inputMode="tel"`.
- **En iPad vertical,** el mostrador funciona bien: el abono cabe, «Cerrar venta» cabe y la Caja usa botones de 44 px.

---

## 4. Matriz pantalla × dispositivo

✓ = se usa bien · ⚠ = se usa con problemas · ✗ = no se puede usar o tapa una acción necesaria · · = no medido en ese perfil.
La zoom de iOS al tocar campos (A-01) afecta a **todas** las filas con campos en iPhone e iPad; no se repite en cada celda.

| Pantalla (rol) | SE | 15 | 15 PM | iPad V | iPad H | 15 horiz. | G4 | S8 | P7 | S9+ | P7 horiz. | 280 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Login (público) | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Páginas legales (índice y anclas) | ⚠ | ⚠ | ⚠ | ⚠ | ✓ | ⚠ | ⚠ | ⚠ | ⚠ | ⚠ | ⚠ | ⚠ |
| Barra superior y menú de usuario | ✓ | ✓ | ✓ | ✓ | ✓ | ⚠ | ✓ | ✓ | ✓ | ✓ | ⚠ | ✓ |
| Menú lateral (cajón) | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Campana sin alertas | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Alerta fija y franja de días sin cerrar | ⚠ | · | · | · | · | ⚠ | · | · | ⚠ | · | · | ⚠ |
| Venta sin venta abierta (mostrador) | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Venta abierta, filas agrupadas | ⚠ | ⚠ | ⚠ | ⚠ | ⚠ | ⚠ | ⚠ | ⚠ | ⚠ | ⚠ | ⚠ | ⚠ |
| Venta con días sin cerrar (C-01) | ✗ | ✗¹ | ✗¹ | ✗¹ | ✓¹ | ✗¹ | ✗¹ | ✗¹ | ✗ | ✗¹ | ✗¹ | ✗ |
| Quitar (confirmación en fila) | ⚠ | ⚠ | ⚠ | ⚠ | ⚠ | ⚠ | ⚠ | ⚠ | ⚠ | ⚠ | ⚠ | ⚠ |
| Nueva venta a crédito (diálogo) | ✓ | ✓ | ✓ | ✓ | ✓ | ⚠ | ✓ | ✓ | ✓ | ✓ | ⚠ | ✓ |
| Cerrar venta (diálogo) | ⚠ | ⚠ | ⚠ | ✓ | ✓ | ✗ | ⚠ | ⚠ | ⚠ | ⚠ | ✗ | ⚠ |
| Ventas recientes | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Cartera, lista (mostrador) | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Cartera del cliente y saldo a favor | ⚠ | ⚠ | ⚠ | ✓ | ✓ | ✓ | ⚠ | ⚠ | ⚠ | ⚠ | ✓ | ⚠ |
| Registrar abono, recibo repartido (C-02) | ✗ | ✗ | ⚠ | ✓ | ✓ | ✗ | ✗ | ⚠ | ⚠ | ✗ | ✗ | ✗ |
| Caja: encabezado, botones y resumen plegable | ✓ | ✓ | ✓ | ✓ | ⚠ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Caja › Movimientos y filtros | ✗ | ⚠ | ⚠ | ✓ | ✓ | ✓ | ⚠ | ⚠ | ⚠ | ✗ | ✓ | ✗ |
| Caja › Por cuenta | ⚠ | ⚠ | ⚠ | ✓ | ✓ | ✓ | ⚠ | ⚠ | ⚠ | ⚠ | ✓ | ⚠ |
| Caja: diálogos de gasto, SAS, Henry, empleados y cierre | ✓ | ✓ | ✓ | ✓ | ✓ | ⚠ | ✓ | ✓ | ✓ | ✓ | ⚠ | ✓ |
| «¿Salir sin guardar?» | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Inventario, solo lectura (mostrador) | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ⚠ |
| Vencimientos (contable) | ⚠ | ⚠ | ⚠ | ⚠ | ⚠ | ⚠ | ⚠ | ⚠ | ⚠ | ⚠ | ⚠ | ⚠ |
| «Ver» (modal) y «Pagar» (contable) | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Cuentas por pagar y Cartera de clientes | ⚠ | ⚠ | ⚠ | ⚠ | ⚠ | ⚠ | ⚠ | ⚠ | ⚠ | ⚠ | ⚠ | ⚠ |
| Detalle de cuenta de cliente o proveedor | ⚠ | ⚠ | ⚠ | ⚠ | ⚠ | ⚠ | ⚠ | ⚠ | ⚠ | ⚠ | ⚠ | ⚠ |
| Informes (7 pestañas) | ⚠ | ⚠ | ⚠ | ⚠ | ⚠ | ⚠ | ⚠ | ⚠ | ⚠ | ⚠ | ⚠ | ⚠ |
| Comparativo (mes, «Comparar con», tabla y gráficos) | ✓² | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Recaudos de cartera SAS | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Preferencias (contable) | ⚠ | · | · | · | · | ✓ | · | · | ✓ | · | · | ⚠ |
| Atrás con un diálogo abierto (A-05) | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ |

¹ Medido en iPhone SE, Pixel 7 y 280 px (✗). En los demás se deduce del CSS (`index.css:3798` frente a `:3813`): ocurre en todo ancho ≤ 899 px o alto ≤ 600 px en cuanto el contenido supera el alto forzado, que es lo normal con una venta abierta. El iPad horizontal (1024×768) no entra en esa media query.
² Con letra «muy grande» a 320 px hay scroll horizontal de página (B-05).

---

## 5. Revisión estática

**Meta viewport.** `index.html` trae `width=device-width, initial-scale=1.0`. Está bien:
- no bloquea el zoom (sin `maximum-scale` ni `user-scalable=no`), y conviene mantenerlo así;
- no tiene `viewport-fit=cover`, así que Safari deja el contenido dentro del área segura: en horizontal aparecen franjas a los lados del notch y nada queda debajo;
- los `env(safe-area-inset-*)` de `.centro-alertas` (`index.css:772-773`, `:869`, `:873`) valen 0 y no hacen daño.

Solo hará falta agregar `viewport-fit=cover` y los insets en barra, cajón, diálogos de pantalla completa y pies fijos si algún día se instala como app de pantalla completa (PWA). Hoy no hay manifiesto.

**Puntos de quiebre.** Hay unos 40 valores distintos en `@media`. Los más usados:

| Corte | Usos |
|---|---|
| `max-width: 639px` | 29 |
| `max-width: 768px` | 15 |
| `min-width: 1100px` | 14 |
| `min-width: 769px` | 8 |
| `max-width: 899px` | 7 |
| `max-width: 720px` | 6 |

Además: 480, 479, 520, 540, 560, 600, 699, 700, 719, 721, 760, 767, 799, 800, 859, 860, 861, 960, 961, 1000, 1099, 1279, 1440, 1599 y 1699. En alto: 560, 600/601, 700 y 720. En JS hay otros cortes que deben coincidir con el CSS:

| Archivo | Corte |
|---|---|
| `Layout.tsx:96` | 960 y 861 |
| `Venta.tsx:96-97` | 1279 y 899 |
| `BarraVentasAbiertas.tsx:61` | 480 |
| `FiltroCategoria.tsx:9` | 639 |

**Riesgos de esta dispersión:**
- el tablero de la tabla apilable cambia en 639, pero «tablet» empieza en 768 y el cajón en 960: entre 640 y 768 (iPad Mini partido, plegables abiertos) las tablas del contable y de la Caja se ven en modo escritorio comprimido;
- `(pointer: coarse)` se usa solo 7 veces, así que una tablet ancha recibe objetivos de escritorio (A-06);
- **container queries** solo en el Comparativo y Vencimientos: es el enfoque correcto y conviene extenderlo.

**Anchos fijos en px que no se adaptan** (fuera de media queries):

| Regla | Valor | Dónde importa |
|---|---|---|
| `.busca input` | `min-width: 280px` | `index.css:531`; se libera en ≤ 639 px |
| `.catalogo-barra .busca` | `min-width: 320px` | `index.css:1268`; Proveedores y categorías, revisa el otro agente |
| `.barra-busqueda > .campo-unico` | `min-width: 240px` | `index.css:1779` |
| `.tabla-auditoria` | `min-width: 1100px` | `index.css:2010` |
| `.caja-tabla-cuentas` | `min-width: 880px` | `index.css:2658` |
| `.billeteras-saldo table` | `min-width: 640px` | `index.css:2666` |
| `.filtro-cliente` | `min-width: 220px` | `index.css:2914` |
| `.tabla-vencimientos col.c-acciones` | `232px` | `vencimientos.css:38`, solo con contenedor ≥ 1280 |
| `col.col-acc` de la venta | `180px` | `index.css:3846`, ≥ 900 px; causa de M-09 |
| `ALTO_TARJETA` del Inventario | 164/224 px | `listado.ts:24`; no crece con la letra (B-07) |

**`hover` sin alternativa táctil:**
- **información solo en `title`:** 191 usos en 65 componentes; en táctil no se ve (M-03);
- único caso de contenido que aparece con `:hover`: `paginas/admin/panel.css:207` (`.ayuda-margen:hover .ayuda-burbuja`), que también abre con `:focus-within`, así que funciona con toque; es del admin.

**`position: fixed` en contenedores con `transform`.** No se encontró ninguno con efecto:
- el cajón `.menu` usa `transform` pero no tiene hijos fijos;
- las animaciones de entrada (`menu-usuario-entrada`, `aviso-entra`) terminan sin transformación persistente;
- `.menu-usuario-panel` pasa a `position: fixed` en ≤ 479 px sin ancestros transformados;
- no hay `filter`, `will-change`, `contain` ni `perspective` en contenedores.

**Alturas.** Bien que se use `100dvh` en diálogos, Venta, Caja y listas de alto fijo. Quedan `100vh` en los sitios de M-10. Las pantallas de alto fijo (`.pagina-tabla-fija`, `.pagina-venta`, `.caja-vista-pantalla`, `.detalle-compra`) se liberan en celular y en pantallas bajas, pero la variante «con franja» se salta ese escape (C-01).

**Otros:**
- no hay `-webkit-text-size-adjust` (B-09);
- no se usa `touch-action` (correcto: no se bloquea el zoom);
- `overscroll-behavior: contain` está bien puesto en diálogos y listas internas;
- los selects usan `appearance: none` con su propia flecha, que se ve igual en los dos motores.

---

## 6. Recomendaciones priorizadas

1. **C-01: alto forzado con la franja de días sin cerrar.** Una regla en la media query móvil para `.pagina-venta`, `.pagina-tabla-fija` y `.detalle-compra`. Es lo más urgente: deja la Venta inservible justo cuando hay días sin cerrar.
2. **C-02: «Registrar abono» en celular.** Sin relleno en el fondo, un solo scroll en el cuerpo y una lista de facturas sin alto mínimo cero.
3. **C-03 y M-01: «Cerrar venta».** Pantalla completa también con `max-height: 500px`, pie compacto y tabla apilada o plegada.
4. **A-01: letra de 16 px en campos** con `(pointer: coarse)`. Una sola regla quita el zoom de iPhone en toda la aplicación.
5. **A-03: total y «Cerrar venta» fijos abajo** en la venta en celular, y tarjetas de ítem más compactas.
6. **A-02: tabla de Movimientos de la Caja apilable** y el total nunca recortado.
7. **A-06: bloque `@media (pointer: coarse)`** con objetivos de 44 px: papelera, chevron, «Quitar», X, paginación, botones de la Caja en tablet y enlaces de fila.
8. **A-05: «atrás» cierra el diálogo** (con la pregunta de salida si hay cambios) en lugar de salir de la pantalla.
9. **A-04: tablas del contable en tarjetas** en celular y con la primera columna fija y pista de scroll en tablet.
10. **Medios:**
    - M-02: hueco en Cartera del cliente;
    - M-04: segmentados que parten línea;
    - M-07: anclas legales;
    - M-08: pie de Preferencias;
    - M-06: panel de alertas que no tape la franja;
    - M-03: textos solo en `title`.
11. **Antes de dar por cerrado:**
    - probar en **un iPhone y un Android reales**, con el lector de códigos del local, el teclado real, las barras de Safari, el gesto de atrás y el giro de pantalla (M-05, M-10, B-09);
    - agregar a la verificación visual los tamaños 320×568, 393×659 y 734×343 con y sin franja de días sin cerrar.

**Veredicto.** Hoy el programa es **adaptable a medias**. La maquetación general responde bien: no hay scroll horizontal de página, el menú pasa a cajón, las listas principales se apilan y los diálogos se desplazan. Pero **no es todavía responsive para operar el mostrador en un celular**:
- tres flujos de trabajo (Venta con días sin cerrar, Registrar abono y Cerrar venta en horizontal) quedan inutilizables;
- en iPhone todos los campos hacen zoom;
- varios controles de uso constante son pequeños para el dedo.

**En tablet** (iPad), el mostrador funciona bien en vertical y aceptable en horizontal. **El contable** puede consultar desde el celular, pero sus tablas requieren deslizar de lado sin pistas. Con los puntos 1 a 8 (casi todo CSS, más el manejo de «atrás» en `Dialogo.tsx`), el sistema quedaría usable en celular para el mostrador.

**Fuera de alcance, a confirmar con el dueño (regla de negocio, no responsive).** En Inventario el **mostrador ve el costo** de cada referencia («Ver el detalle del costo de …: $ …»). La regla 16 y S-71 hablan de costos para admin y logística y de «el último costo también en Inventario». Conviene confirmar si el mostrador debe verlo.

---

## 7. Anexo: capturas y scripts

**Carpeta:** `C:\dev\verificacion-navegador\movil-operacion\` (1.273 PNG, unos 335 MB).
**Nombres:** `<perfil>-<rol>-<pantalla>[-detalle].png`. Por ejemplo, `iphone-se-mostrador-cartera-recibo-escrito.png`. El perfil es uno de `iphone-se`, `iphone-15`, `iphone-15-pro-max`, `ipad-mini`, `ipad-mini-h`, `iphone-15-h`, `moto-g4`, `galaxy-s8`, `pixel-7`, `galaxy-s9p`, `pixel-7-h` o `plegable-280`. Sufijos:

| Sufijo | Qué muestra |
|---|---|
| `-completa` | página completa |
| `-escrito` | diálogo tras escribir en un campo |
| `-salir` | pregunta «¿Salir sin guardar?» |
| `-cajon` | menú lateral abierto |
| `-teclado` | Login con el teclado simulado |
| `-ancla` | página legal tras tocar una sección del índice |
| `-muygrande` | letra «muy grande» |

**Capturas clave por hallazgo:**

| Hallazgo | Capturas |
|---|---|
| C-01 | `iphone-se-sonda-franja-mostrador-venta.png`, `iphone-se-alertas-venta.png`, `pixel-7-alertas-venta-panel.png` |
| C-02 | `iphone-se-mostrador-cartera-recibo-escrito.png`, `iphone-15-mostrador-cartera-recibo-escrito.png`, `iphone-15-h-mostrador-cartera-recibo-escrito.png`, `galaxy-s9p-mostrador-cartera-recibo-escrito.png` |
| C-03 | `iphone-15-h-mostrador-venta-cerrar.png`, `pixel-7-h-mostrador-venta-cerrar.png` |
| A-02 | `iphone-15-mostrador-caja-0912-completa.png`, `moto-g4-mostrador-caja-0912.png` |
| A-03 | `iphone-15-mostrador-venta-abierta-completa.png` |
| A-04 | `iphone-se-contable-vencimientos-completa.png`, `ipad-mini-contable-vencimientos.png`, `iphone-se-contable-informes-compras.png` |
| A-05 | `moto-g4-mostrador-atras-con-dialogo.png` |
| A-06 | `iphone-se-mostrador-venta-quitar.png`, `ipad-mini-h-mostrador-venta-abierta.png` |
| M-01 | `iphone-se-mostrador-venta-cerrar.png`, `iphone-se-mostrador-venta-cerrar-escrito.png` |
| M-02 | `iphone-15-mostrador-cartera-cliente.png`, `iphone-15-pro-max-sonda-cartera-buscar.png` |
| M-07 | `iphone-se-publico-legal-datos-ancla.png` |
| M-08 | `iphone-se-contable-preferencias-abajo.png` |
| M-09 | `ipad-mini-h-mostrador-venta-abierta.png` |
| B-04 | `plegable-280-mostrador-venta-abierta.png` |
| B-05 | `iphone-se-contable-muygrande-comparativo.png` |
| B-06 | `iphone-15-h-contable-comparativo.png` |
| B-07 | `iphone-15-mostrador-inventario.png` |
| Login con teclado | `iphone-se-publico-login-teclado.png` |
| Cajón | `moto-g4-mostrador-cajon.png` |

**Scripts** (`C:\dev\verificacion-navegador\movil-operacion\scripts\`):

| Script | Qué hace |
|---|---|
| `lib.mjs` | Perfiles, contexto con bloqueo de escrituras y letra fijada, sesión reutilizable, `medir()` (desborde, objetivos táctiles, campos, texto cortado, letra mínima, fijos, tapados, tablas) y `medirDialogo()` |
| `recorrer.mjs` | Recorrido por grupo (`publico`, `mostrador`, `contable` o `contable-muygrande`) y perfiles, con los GET simulados de la venta abierta y el documento por pagar |
| `alertas.mjs` | Días sin cerrar y venta de ayer simulados, franja y centro de alertas |
| `sondas.mjs` | Foco del escáner, «Cerrar venta», hueco de «Buscar» y totales de la Caja |
| `sonda-franja.mjs` | Alto forzado de Venta, Caja y Cartera del cliente con la franja |
| `sonda-dom.mjs` | Evaluación puntual |
| `preferencias.mjs` | Diálogo de Preferencias |
| `analizar.mjs` | Genera `resumen.md` |
| `descubrir.mjs`, `sondeo.mjs` | Inventario de controles y consultas GET |

**Resultados:** `scripts/resultados/*.json` (un archivo por perfil y grupo), `scripts/resumen.md`, `scripts/sonda-*.json` y `scripts/resultados-preferencias.json`. Los registros están en `scripts/log-*.txt`.

**Cómo repetirlo** (Git Bash, con el front y el back encendidos):

```bash
cd /c/dev/verificacion-navegador && export MSYS_NO_PATHCONV=1
node movil-operacion/scripts/recorrer.mjs mostrador iphone-se pixel-7      # o: publico | contable | contable-muygrande
node movil-operacion/scripts/alertas.mjs iphone-se pixel-7
node movil-operacion/scripts/analizar.mjs                                    # → scripts/resumen.md
```

(`MSYS_NO_PATHCONV=1` evita que Git Bash convierta rutas como `/api/...` en rutas de Windows.)
