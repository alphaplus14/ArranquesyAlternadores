# Revisión senior — Arranques y Alternadores la 8va (10-dic-2026)

Rama revisada: `agente/revision-opus` = `rf-21-modulo-contable` en `c16ffa7` (rango `e445760..HEAD`, 87 commits: S-170 a S-178, S-180 y el merge con `cesar` de S-167, S-168 y S-169). Solo lectura: no se editó código, no se hicieron commits y no se crearon datos. Cada hallazgo dice si está **verificado** (con evidencia) o es **a confirmar**.

---

## 1. Resumen ejecutivo (para el dueño)

1. El sistema está **sano en lo esencial**: las 1.269 pruebas del servidor pasan, los permisos de las pantallas nuevas están bien y la fórmula de la caja coincide con lo acordado (S-164).
2. **No encontré errores que pierdan dinero ni datos ya guardados.**
3. Lo más urgente: el comando que limpia la base de pruebas (`datos:reiniciar`) **dejó de funcionar** tras unir el trabajo con César: no reconoce la tabla nueva de «Actividad». Su prueba automática **nunca se ejecuta**, así que nadie lo notó.
4. La base de demostración no está actualizada: **Caja, Cartera, Panel, Comparativo e informes muestran «error 500»**. No pude ver esas pantallas con datos (falta correr la actualización de la base).
5. La carga de la cartera de Contapyme (S-169) cuenta bien los saldos, pero el informe **«Ventas a crédito» del contable muestra esos saldos viejos como si fueran ventas del mes**, y no cuadra con el Comparativo. Conviene decidir cómo se ven.
6. Si la carga de cartera se corre sin vaciar antes la base, **podría contar dos veces** una deuda ya registrada aquí con otro número o como remisión. Hay que seguir un procedimiento fijo.
7. Hay una prueba de la caja en rojo desde hace días: un merge anterior dejó mal el filtro de Movimientos. Se arregla en minutos.
8. Bien hecho: el aspecto es uniforme (una sola letra, sin desbordes en teléfono, sin botones sin nombre, contraste correcto) y los mensajes de error están en lenguaje claro.
9. Pendiente de negocio: las páginas legales públicas aún tienen «[PENDIENTE]» (razón social, NIT, responsable) y ya no llevan el aviso de que están en revisión.

---

## 2. Resultado de las suites

| Suite | Comando | Resultado |
|---|---|---|
| Backend (Pest) | `bash .claude/scripts/agentes.sh tests --parallel --processes=3` | **1269 pasan, 1 omitida, 0 fallan** (10.367 aserciones). Ojo: las 8 pruebas de `tests/Comandos` (S-167) **no están incluidas** (ver B-02). |
| Frontend (Vitest) | `npm test -- --maxWorkers=2` | **946 de 947**. Falla `FiltroMovimientosUnaLinea.test.tsx` (causa en B-04). 113 archivos, 220 s. |
| Lint | `npm run lint` | **0 errores**, 7 avisos `react-refresh/only-export-components` (AuthProvider, Avisos, CentroAlertas, DetalleCorreccion, main, ListaMovimientos). |
| Build | `npm run build` | **OK**. JS principal 451,9 kB (146,5 kB gzip); CSS 230,2 kB (40,9 kB gzip); logos PNG 185,6 kB + 328,8 kB. |
| Contraste | `npm run test:contraste` y `test:contraste-oscuro` | **OK**: 7 paletas cumplen WCAG AA; 735/735 pares del tema oscuro. |
| Navegador (solo GET) | `C:\dev\verificacion-navegador\revision-opus\revisar.mjs` | 40 pantallas (4 roles + públicas) en 1366 px y 375 px: **0 desbordes horizontales, 0 controles sin nombre accesible, 0 códigos RF/S visibles, 0 peticiones de escritura intentadas**. **97 respuestas con error**: 28 son el 401 normal antes de entrar; **69 son 500** por la base de demostración sin migrar (B-07). |

---

## 3. Bugs

Severidad: **crítico** (pierde o corrompe datos, plata mal calculada, permiso roto), **alto**, **medio**, **bajo**. Origen: **reciente** = entró en `e445760..HEAD`; **previo** = ya estaba.

### 3.1 Tabla

| ID | Sev. | Origen | Área | Dónde | Qué pasa | Estado |
|---|---|---|---|---|---|---|
| B-01 | **Alto** | Reciente (merge S-167 × S-180) | Comandos / datos | `backend/config/reinicio.php:38` (lista `vaciar`) | La tabla `actividad` (S-180) no está clasificada. `datos:reiniciar` se niega siempre: «Tablas sin clasificar (agréguelas a config/reinicio.php): actividad». El comando de S-167 no sirve hoy. | Verificado |
| B-02 | **Alto** | Reciente (S-167) | Pruebas | `backend/phpunit.xml:7-23`; `backend/tests/Comandos/S167ReiniciarDatosTest.php:13` | `tests/Comandos` no está en ninguna `<testsuite>`: las 8 pruebas de S-167 (incluida «toda tabla del esquema está clasificada») **no corren** en `php artisan test` ni en `agentes.sh tests`. Además exigen que la base se llame exactamente `inventario_test`, así que fallarían en cualquier worktree o corrida en paralelo. Por eso B-01 pasó inadvertido. | Verificado |
| B-03 | **Medio** | Reciente (S-169) | Informes / cartera | `backend/app/Services/ReporteService.php:163-170` | El informe «Ventas a crédito» toma toda venta de solo valor cerrada en el período, **sin excluir `saldo_cargado`**. Un saldo de Contapyme con fecha de octubre aparece como venta a crédito de octubre, y **con el valor del saldo pendiente, no el de la venta**. El Panel, la Caja, el Comparativo y «Ventas del período» de Cartera sí lo excluyen, así que el enlace «Ver informe de ventas a crédito» del Comparativo lleva a una cifra que no cuadra. | Verificado (código); la intención la decide el dueño |
| B-04 | **Medio** | Previo (merge `94e14f2`, antes del rango) | Caja / frontend | `frontend/src/paginas/mostrador/cierre/ListaMovimientos.tsx:149-153`; `frontend/src/index.css:4021-4027` | Causa de la falla «previa» `FiltroMovimientosUnaLinea`: César (`f3ef3ef`) partió cada opción del filtro en `.caja-filtro-conteo` y `.caja-filtro-monto`, con su CSS y su test. El merge `94e14f2` resolvió el conflicto con el marcado viejo (`Gastos (2) · <span>`) y conservó el CSS y el test nuevos. El CSS espera dos piezas por opción; con el marcado viejo, el texto puede cortarse sin «…» en anchos angostos. Un test rojo permanente también acostumbra al equipo a ignorar fallas. | Verificado (historia de git); efecto visual a confirmar |
| B-05 | **Medio** | Reciente (S-169) | Cartera / regla 13 | `backend/app/Services/ImportacionCarteraService.php` (`yaExiste`); `backend/app/Services/VentaService.php:498` | La carga solo reconoce un documento ya existente si es **factura** con el **mismo número exacto** (en clientes el número no se normaliza; en proveedores sí). Si antes del corte ya se habían registrado aquí ventas a crédito o compras de ese cliente o proveedor (por ejemplo, como **remisión** o con otro formato de número), la carga suma el saldo otra vez: **deuda contada dos veces**. Un saldo inicial tampoco se liga a remisiones (RF-19). | A confirmar: depende de si se carga sin vaciar antes la base |
| B-06 | **Medio** | Reciente (S-167, S-168, S-169) | Seguridad operativa | `ImportarCartera.php:19`, `ImportarTerceros.php:17`, `ReiniciarDatos.php:23` | `terceros:importar --ejecutar` y `cartera:importar --ejecutar` escriben en la base del `.env` **sin freno de producción, sin respaldo y sin escribir el nombre de la base**. Deshacer la carga («restaurar el respaldo o `datos:reiniciar`») no sirve en producción, donde `datos:reiniciar` se niega. A su vez, `datos:reiniciar` solo se protege con `APP_ENV=production`, y el `.env` de la carpeta principal tiene `DB_DATABASE=inventario` y `APP_ENV=local` (el del worktree es copia de ese, solo con otra base). Si `inventario` tiene datos reales, ese freno no los cubre. | Verificado (código); a confirmar si `inventario` es la base real |
| B-07 | **Medio** | Entorno | Despliegue / verificación | Base `inventario_verificacion` | Le faltan `2026_12_25_000100_terceros_datos_de_contacto` y `2026_12_25_000200_saldos_cargados` (última aplicada: `crear_actividad`). Con el código actual, `GET /api/caja/dias/2026-12-10`, `/api/cartera`, `/api/panel/*`, `/api/contable/comparativo`, `/api/reportes/cartera-clientes` y `/api/reportes/compras` responden **500**. Por eso no se pudo ver en navegador con datos la Caja (S-178), la Cartera (S-178, S-169), el Panel ni el Comparativo (S-175). Lo mismo le pasará a cualquier equipo que traiga el código sin correr `php artisan migrate`. | Verificado (navegador y `migrations`) |
| B-08 | Bajo | Reciente (S-180 × S-168/S-169) | Actividad | `ActividadServiceProvider.php:64` (solo se pausa en migraciones); `VentaObserver.php:23` | Las cargas y los *seeders* llenan la campana: cada cliente o proveedor creado deja «Sistema creó…» y cada saldo cargado deja «registró la venta a crédito #N… por $…» a nombre del admin, como si fuera de hoy. Los saldos iniciales de proveedores, en cambio, no dejan evento. Con cientos de terceros, la Actividad queda inservible ese día; contradice «una operación = un evento». | Verificado (código y captura de la campana con eventos del sistema) |
| B-09 | Bajo | Reciente (S-169) | Pruebas | `backend/tests/Feature/S169CarteraCargadaTest.php:122` | La prueba «no es venta del período… caja» mira la caja del **10-dic**, pero el saldo cargado es del **5-oct**: la exclusión de `CajaService.php:737` no está probada (si se borra, la prueba sigue en verde). Tampoco hay prueba para la exclusión en `DevolucionesService` ni para el informe «Ventas a crédito». | Verificado |
| B-10 | Bajo | Reciente (S-178) | Pruebas | `frontend/src/paginas/mostrador/S143AperturaFija.test.tsx:48-52` | Se debilitó: antes comprobaba «Apertura **$ 135.000** · base fija»; ahora solo que diga «base fija». Una apertura distinta de la base no se detectaría en esa prueba (la segunda prueba del archivo sí mira «Apertura $ 135.000 + neto»). | Verificado |
| B-11 | Bajo | Reciente (S-169/S-102) | Cartera | `frontend/src/paginas/cartera/Cartera.tsx:79` | La columna «Ventas del período» se muestra solo si alguna fila **de la página actual** tiene ventas: al pasar de página, la columna aparece y desaparece y la tabla cambia de forma. Debería decidirse con el total del servidor (`totales.ventas_periodo_total`). | Verificado (código) |
| B-12 | Bajo | A confirmar si es reciente (S-172) | Compras | Lista de Compras a 1366 px (capturas `admin-compras-escritorio.png`, `logistica-compras-escritorio.png`) | La insignia «Confirmada» se corta («Confirmad»), igual que el encabezado «Unida…» y el texto de ayuda del buscador del admin («Factura, proveedor o N»). | Verificado (captura) |
| B-13 | Bajo | Reciente (S-177) | Regla 23 / legales | `frontend/src/paginas/legal/legal.css:43` | `.legal-texto code` no hereda la letra: en «Política de cookies» los nombres (`XSRF-TOKEN`, `localStorage`…) salen en monoespaciada del navegador (único `monospace` en las 40 pantallas). `tipografia.test.ts` no lo detecta porque no es una regla `font-family`. | Verificado (navegador) |
| B-14 | Bajo | Previo | Regla 22 | `frontend/src/paginas/admin/CajaMes.tsx:135` | El *tooltip* de «sin cierre» dice «S-163: sin el efectivo contado…»: un código interno visible al pasar el ratón. | Verificado |
| B-15 | Bajo | Previo | Estados de error | `frontend/src/paginas/mostrador/CierreDia.tsx:161` | Si la caja no carga, solo sale el mensaje rojo, sin «Reintentar»; el Panel y el Comparativo sí lo tienen (captura `mostrador-caja-escritorio.png`). | Verificado |
| B-16 | Bajo | Reciente (S-169) | Comandos | `backend/app/Services/ImportacionCarteraService.php:75` | `--usuario-id` acepta cualquier usuario (mostrador, contable): la carga puede quedar firmada por alguien que no es admin. | Verificado (código) |
| B-17 | Bajo | Previo (componente); ahora también en Caja | Accesibilidad | `frontend/src/componentes/ResumenCompacto.tsx:66` | Con el resumen oculto, `aria-controls` apunta a un `id` que ya no existe. | Verificado (código) |
| B-18 | Bajo | Reciente | Documentación | `docs/supuestos.md:183`; `HANDOFF.md:13`; `CLAUDE.md` reglas 13 y 16 | (a) La fila S-169 dice «las pantallas todavía no muestran la insignia «Saldo inicial»», pero `e8f8ea9` y `8ba8192` ya la muestran en Compras y en el detalle. (b) El HANDOFF manda a «propuestas del Comparativo que necesitan backend (fila S-175)», pero la fila S-175 no tiene ninguna. (c) `CLAUDE.md` nombra S-167, S-168 y S-169 solo en la nota de numeración: las reglas 13 (saldos) y 16 (informes) no dicen que un saldo cargado o un saldo inicial cuentan en saldos pero no como venta o compra del período. (d) La política de datos describe la Auditoría pero no la nueva Actividad, que guarda nombres y documentos para siempre. | Verificado |

**Nada crítico verificado.** Revisé sin encontrar problemas:

- La fórmula del día (`CajaService::formulaDelDia`, líneas 519-544) coincide con S-164: resta recaudos en efectivo y no corta un efectivo negativo.
- Los saldos de cliente y de proveedor cuentan el saldo cargado una sola vez.
- `actividad` es inmutable y se escribe en la misma transacción.
- La contraseña nunca se copia a la Actividad (`FrasesActividad::cambio`).
- Los datos de contacto de terceros no salen en ninguna respuesta de la API: los Resources solo mandan `id` y `nombre`.
- Los tres endpoints `/api/actividad*` quedan solo para el admin (`rol:admin`).

### 3.2 Cómo reproducir los principales

- **B-01:** en un worktree, contra su propia base de pruebas: `DB_DATABASE=inventario_test_revision_opus_test_1 php artisan datos:reiniciar` (simulación, no escribe) → `Tablas sin clasificar (agréguelas a config/reinicio.php): actividad`.
  - Al arreglarlo, `actividad` debe ir en `vaciar`. Además, el comando tiene que poner `users.actividad_vista_id = NULL`.
  - Sin eso, el `TRUNCATE` reinicia los id en 1, el admin conserva un «visto hasta» alto y la campana no contará eventos nuevos como «sin ver» hasta pasar ese número.
- **B-02:** `php vendor/bin/pest --list-tests | grep -c S167` → `0` (la de S-180 da `25`).
- **B-03:** cargar `cartera:importar` con una factura del 2026-10-05 (como en `S169CarteraCargadaTest`) y pedir `GET /api/reportes/ventas-credito?desde=2026-10-01&hasta=2026-10-31`. La venta sale con `total` = saldo pendiente. `GET /api/contable/comparativo?periodo=2026-10` no la cuenta.
- **B-04:** `git show 94e14f2^2:frontend/src/paginas/mostrador/cierre/ListaMovimientos.tsx | grep -c caja-filtro-conteo` → 5; en `94e14f2` → 0. El test recibe `['', '−$ 50.000', '+$ 85.000', '$ 0', '']` en vez de `['Todos (3)', 'Gastos (2) −$ 50.000', …]`.
- **B-07:** `SELECT migration FROM inventario_verificacion.migrations ORDER BY id DESC LIMIT 1` → `2026_12_25_000100_crear_actividad`; `SHOW COLUMNS … ventas LIKE 'saldo_cargado'` → no existe; el navegador recibe 500 en las rutas listadas.

---

## 4. Sugerencias (priorizadas: más impacto con menos esfuerzo primero)

| # | Sugerencia | Impacto | Esfuerzo | Dónde |
|---|---|---|---|---|
| 1 | Arreglar B-01 y B-02 juntos: `actividad` en `vaciar` y `actividad_vista_id` a NULL al vaciar; suite `Comandos` en `phpunit.xml`; el test acepta cualquier base que empiece por `inventario_test`. | Alto: recupera la herramienta y su red de seguridad | 30 min | `config/reinicio.php`, `ReiniciarDatos.php`, `phpunit.xml`, `S167ReiniciarDatosTest.php` |
| 2 | Migrar `inventario_verificacion` y repetir la prueba en navegador de Caja, Cartera, Panel y Comparativo con datos. Añadir «correr `php artisan migrate`» a la guía de arranque; opcional: que `/up` avise si hay migraciones pendientes. | Alto: hoy esas pantallas no se pueden mostrar | 15 min + prueba | Entorno; `backend/README.md` |
| 3 | Restaurar el marcado de conteo y monto del filtro de Movimientos (como en `f3ef3ef`) para dejar la suite del frontend en verde. | Medio: suite en verde y filtro como se diseñó | 15 min | `ListaMovimientos.tsx` |
| 4 | Decidir y unificar el saldo cargado en «Ventas a crédito»: excluirlo, o mostrarlo con la insignia «Saldo cargado» y fuera del total del período. Con prueba. | Medio: el contable deja de ver ventas que no son del mes | 1-2 h | `ReporteService::ventasCredito`, `Informes.tsx` |
| 5 | Procedimiento único de carga: respaldo → `datos:reiniciar` → `terceros:importar` → `cartera:importar` → revisar el CUADRE. En los dos importadores, el mismo freno de S-167: base permitida por configuración, escribir el nombre de la base y respaldo reciente. Negarse si la base es `inventario` sin `--forzar`. | Medio: evita doble conteo (B-05) y cargas en la base equivocada (B-06) | 2-3 h | `ImportarTerceros.php`, `ImportarCartera.php`, `config/reinicio.php` |
| 6 | Correr las cargas con `RegistroActividad::callando()` y dejar UN evento por carga («cargó 120 saldos de clientes por $ 40.197.998»). Pausar también durante `db:seed`. | Medio: la campana sigue siendo útil | 1 h | `ImportacionCarteraService`, `ImportacionTercerosService`, `ActividadServiceProvider` |
| 7 | Fortalecer pruebas: caja y mes del día original del saldo cargado, Devoluciones e informe «Ventas a crédito» (B-09); volver a comprobar «$ 135.000» en S-143 (B-10). | Medio | 1 h | `S169CarteraCargadaTest.php`, `S143AperturaFija.test.tsx` |
| 8 | Cartera: decidir la columna «Ventas del período» con el total del servidor (B-11). | Bajo-medio | 10 min | `Cartera.tsx:79` |
| 9 | Peso de la app: logos PNG (186 kB + 329 kB) a SVG o WebP (≈ 20-40 kB); seguir partiendo `index.css` (230 kB, más de 4.000 líneas) por módulo, como ya se hizo con `caja.css` y `cartera.css`; quitar del `package.json` las dependencias `@fontsource` que ya no se usan. | Medio en equipos lentos | 1-2 h | `frontend/src/assets`, `index.css`, `package.json` |
| 10 | Pequeños de pantalla: «Reintentar» en la Caja (B-15); quitar «S-163:» del *tooltip* (B-14); `code { font-family: inherit }` en legales (B-13); ancho mínimo de la columna Estado en Compras (B-12); en el buscador de Cartera, «documento» en vez de «NIT» (los clientes son personas con cédula). | Bajo, visible | 1 h | `CierreDia.tsx`, `CajaMes.tsx`, `legal.css`, `Ingresos.tsx`, `Cartera.tsx` |
| 11 | Actividad en el teléfono: filtros plegados («Filtros (n)»), porque hoy ocupan toda la primera pantalla a 375 px (captura `admin-actividad-movil.png`). | Bajo-medio | 1 h | `paginas/admin/Actividad.tsx` |
| 12 | **Comparativo con backend** (propuestas; la fila S-175 no tenía ninguna): (a) que «Ver informe» del bloque Ventas lleve a un informe del mismo total (contado + crédito), porque hoy el bloque suma contado y crédito y el informe enlazado solo muestra crédito y además incluye saldos cargados; (b) serie diaria también para compras y recaudo, para el «acumulado por día» que hoy solo tienen las ventas; (c) «cartera nueva vs. recuperada» del mes (crédito del mes frente a abonos) y días promedio de cobro, calculados en el servidor con la definición de Cartera; (d) que el endpoint marque el mes B cuando queda antes del primer registro sin saldos cargados (ya se excluyen en `primerRegistro`). | Medio para el contable | 0,5-2 días | `ComparativoService`, `ReporteService`, `Comparativo.tsx` |
| 13 | Documentación: corregir la fila S-169 (la insignia ya se ve); llevar a las reglas 13 y 16 de `CLAUDE.md` el tratamiento del saldo cargado y del saldo inicial; quitar o llenar la referencia del HANDOFF a la fila S-175; mencionar la Actividad en la política de datos. | Bajo-medio | 30 min | `docs/`, `CLAUDE.md`, `HANDOFF.md` |
| 14 | Mantenimiento: las validaciones de abonos viven en el controlador (`AbonoController.php:33`) y no en un FormRequest, en contra de la arquitectura. Moverlas cuando se toque ese módulo. | Bajo | 1 h | `AbonoController`, nuevo FormRequest |

---

## 5. Riesgos y pendientes de negocio que conviene decidir

1. **Saldos cargados en los informes (B-03):** ¿deben aparecer en «Ventas a crédito» del contable? Hoy aparecen con su fecha original y su saldo, no con el valor de la venta.
2. **Calidad de la carga de cartera (S-169):** confirmar con el contador:
   - Los vencimientos se calculan como fecha + plazo (30 días o el del proveedor), no como los imprime Contapyme (la regla 11 pide el del documento).
   - Los abonos antiguos no se registran: solo entra el saldo.
   - Los 7 pagos de clientes sin factura (saldo a favor) no se cargaron.
   - Proveedores quedan redondeados al peso: + $ 1,53 sobre el archivo.
   - Un saldo de cliente con centavos se guarda con centavos; si la pantalla de abonos solo admite pesos enteros, quedaría un residuo imposible de cobrar (a confirmar en la pantalla).
3. **Doble conteo (B-05):** definir que la carga solo se hace sobre una base vaciada, o qué hacer con lo ya registrado aquí antes del corte del 30-nov (remisiones y ventas a crédito).
4. **La base `inventario`:** si guarda datos reales, su `.env` con `APP_ENV=local` deja a `datos:reiniciar` sin su freno principal (B-06). Conviene una lista de bases permitidas.
5. **Páginas legales públicas (S-177):**
   - Siguen con «[PENDIENTE]»: razón social, NIT, domicilio, responsable, correo, teléfono, fecha de vigencia y plazo de conservación (33 líneas con «[PENDIENTE]» en `docs/legal`).
   - Ya no llevan el aviso de revisión, y los términos dicen «al iniciar sesión usted los acepta».
   - Completarlas o hacerlas revisar por un abogado antes de usarlas en serio.
6. **Ley 1581 (datos personales):**
   - `terceros:importar` cargó en bloque correo, dirección y teléfono de clientes desde Contapyme. La política propia exige autorización previa por cliente: confirmar que existe.
   - La Actividad guarda nombres, documentos y préstamos de empleados para siempre, y la política no la menciona.
7. **Pendientes de `CLAUDE.md` que siguen abiertos:** el 11 (S-157, validar un día en paralelo con el Excel) y el 12 (S-164, meta sin recaudos, con Frank y el contador). Las pruebas en navegador de S-164 y del merge siguen sin hacerse: esta revisión no pudo por B-07.
8. **Avisar a César de la renumeración** (S-179 a S-181), como ya dice el HANDOFF: sus commits del 8 y 9-dic siguen citando los números viejos.

---

## 6. Anexo: evidencias

### 6.1 Comandos y salidas

```text
$ bash .claude/scripts/agentes.sh tests --parallel --processes=3
Pest contra inventario_test_revision_opus
  Tests:    1 skipped, 1269 passed (10367 assertions)
  Parallel: 3 processes
EXIT=0
```

```text
$ npm test -- --maxWorkers=2
 FAIL  src/paginas/mostrador/FiltroMovimientosUnaLinea.test.tsx > RF-26: selector de movimientos en una sola línea
       > trae las 5 opciones con sus conteos y totales del servidor, en un solo grupo accesible
AssertionError: expected [ '', '−$ 50.000', '+$ 85.000', …(2) ] to deeply equal [ 'Todos (3)', …(4) ]
 Test Files  1 failed | 112 passed (113)
      Tests  1 failed | 946 passed (947)
```

```text
$ npm run lint      → ✖ 7 problems (0 errors, 7 warnings)
$ npm run build     → OK; index-*.js 451.93 kB (gzip 146.52 kB); index-*.css 230.16 kB (gzip 40.91 kB);
                      logo-claro 328.76 kB; logo-oscuro 185.55 kB; CierreDia 67.22 kB; Venta 59.37 kB
$ npm run test:contraste        → Las 7 paletas cumplen WCAG AA (≥ 4.5:1).
$ npm run test:contraste-oscuro → 735/735 pares del tema oscuro cumplen (7 paletas).
```

```text
# B-01 (simulación, solo lectura, base propia del worktree)
$ DB_DATABASE=inventario_test_revision_opus_test_1 php artisan datos:reiniciar
Tablas sin clasificar (agréguelas a config/reinicio.php): actividad

# Comparación del esquema migrado (50 tablas) contra config/reinicio.php
SIN CLASIFICAR: actividad

# B-02
$ php vendor/bin/pest --list-tests | grep -c "S167\|S-167"   → 0
$ php vendor/bin/pest --list-tests | grep -c "S180\|S-180"   → 25
$ grep -c "^test(\|^it(" tests/Comandos/S167ReiniciarDatosTest.php → 8
```

```text
# B-04: el merge 94e14f2 perdió el marcado de César
94e14f2^1: 0 «caja-filtro-conteo» en ListaMovimientos; test espera «.segmento-texto > span»
94e14f2^2: 5 «caja-filtro-conteo» en ListaMovimientos   (César, f3ef3ef)
94e14f2  : 0 «caja-filtro-conteo» en ListaMovimientos
```

```text
# B-07: base de demostración
inventario_verificacion.migrations (última): 2026_12_25_000100_crear_actividad
ERROR 1054: Unknown column 'saldo_cargado' in 'where clause'
Respuestas 500 en el navegador (rol: pantalla):
  GET /api/caja/dias/2026-12-10   (mostrador y admin: Caja)
  GET /api/cartera                 (mostrador y admin: Cartera)
  GET /api/panel/resumen | ventas-por-dia | devoluciones | control   (admin: Panel)
  GET /api/contable/comparativo    (contable: Comparativo)
  GET /api/reportes/cartera-clientes | compras   (contable: Cartera, Informes)
```

### 6.2 Recorrido en navegador

- Script: `C:\dev\verificacion-navegador\revision-opus\revisar.mjs`. Usa Chrome sin ventana y bloquea toda petición a `/api` que no sea GET, salvo `/api/login` y `/sanctum/csrf-cookie`. Bloqueó **0**: ninguna pantalla intentó escribir.
- Resultados completos: `C:\dev\verificacion-navegador\revision-opus\resultados.json`.
- Capturas (42): `C:\dev\verificacion-navegador\revision-opus\capturas\`. Las más útiles:
  - `mostrador-caja-escritorio.png`: error 500 sin «Reintentar» (B-07, B-15).
  - `admin-panel-escritorio.png`: errores con «Reintentar» en lenguaje claro.
  - `admin-campana-actividad.png`: la campana con eventos «Sistema creó…» de la carga de demostración (B-08).
  - `admin-actividad-movil.png`: los filtros ocupan la primera pantalla.
  - `contable-comparativo-movil.png`: controles del S-175 a 375 px, sin desborde.
  - `admin-compras-escritorio.png` y `logistica-compras-escritorio.png`: «Confirmad» cortado (B-12).
- Medido en las 40 pantallas:
  - Ancho del documento = ancho de la ventana en todas (sin scroll horizontal a 375 px).
  - 0 botones, enlaces o campos sin nombre accesible; 0 botones con nombre solo en `title`.
  - 0 códigos RF/S en el texto visible.
  - Letras: solo `"Segoe UI", sans-serif`, salvo `monospace` en Cookies (B-13).
  - Jerga solo en las páginas legales («servidor», «TOKEN» en la tabla de cookies, donde nombra la cookie real).
- Límite de esta revisión: por B-07 no se pudo ver con datos la Caja compacta (S-178), la Cartera compacta ni el Comparativo rediseñado. Su comportamiento se apoya en las pruebas de Vitest, que pasan.

### 6.3 Archivos de salida

- `C:\dev\verificacion-navegador\revision-opus\backend-tests.txt`
- `C:\dev\verificacion-navegador\revision-opus\frontend-tests.txt`
- `C:\dev\verificacion-navegador\revision-opus\lint.txt`
- `C:\dev\verificacion-navegador\revision-opus\build.txt`
- `C:\dev\verificacion-navegador\revision-opus\contraste.txt`
- `C:\dev\verificacion-navegador\revision-opus\tablas.txt` (esquema migrado usado para B-01)
