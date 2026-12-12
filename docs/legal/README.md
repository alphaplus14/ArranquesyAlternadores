# Documentos legales de protección de datos

Textos basados en lo que el sistema realmente guarda (migraciones, modelos y rutas del código; primera versión al 26-nov-2026, inventario revisado al 3-dic-2026, S-159; rediseño y ampliación en S-177). Por decisión del dueño (S-177) los documentos públicos no llevan avisos de borrador ni de revisión. Lo que aún falta por llenar está marcado `[PENDIENTE: ...]` y se resalta en pantalla.

## Documentos

| Archivo | Para qué | Dónde se ve en el sistema |
| --- | --- | --- |
| `politica-tratamiento-datos.md` | Política de tratamiento (Ley 1581 de 2012, Decreto 1377 de 2013 hoy en el Decreto 1074 de 2015, Ley 1266 de 2008 si aplica a cartera) | `/politica-de-datos` |
| `aviso-de-privacidad.md` | Versión corta, para el mostrador | No se publica en pantalla (imprimir o pegar donde atiende) |
| `autorizacion-tratamiento-datos.md` | Formato de autorización del cliente, con casilla, firma, fecha y documento | No se publica en pantalla (se imprime y se firma) |
| `politica-cookies.md` | Cookies reales (solo sesión y XSRF-TOKEN, necesarias) y lo que la pantalla recuerda en el navegador (`localStorage` y `sessionStorage`: tema, resúmenes, última cuenta de caja, «Registrar otro», alertas vistas, «Regresar» y posición en listas) | `/cookies` |
| `terminos-y-condiciones.md` | Uso del sistema por personal autorizado | `/terminos` |

El frontend importa estos mismos `.md` (`frontend/src/paginas/legal/textos.ts`, paquete aparte que el Login no descarga); **editar el Markdown actualiza la pantalla** al volver a compilar, no hay una segunda copia. Cada página lleva un índice de secciones armado con los títulos `## ` del Markdown. Las páginas son públicas (con o sin sesión), siguen el tema claro u oscuro guardado en el dispositivo y no aceptan HTML: el texto se muestra tal cual y solo se enlazan rutas internas (`/cookies`) y direcciones `https://`, `mailto:` o `tel:`. Los enlaces están en el pie de la pantalla de inicio de sesión y al final del menú lateral.

## Datos personales reales que guarda el sistema (inventario al 3-dic-2026)

- **Clientes** (`clientes`): nombre, documento (opcional, único), teléfono, correo, departamento, ciudad y dirección (opcionales; S-168 de César, `terceros:importar`), plazo en días, activo; ventas con `saldo_cargado` para la cartera anterior (S-169, `cartera:importar`). No hay fecha de nacimiento.
  - Ventas a crédito (`ventas`): cliente, quién la registró, tipo y número del documento (factura o remisión de Contapyme, como texto), valor total con IVA, fecha de cierre y vencimiento; las anteriores a S-73 también sus productos y precios. Se anulan con motivo (`reversos`).
  - Recibos de abono (`recibos_abono`, S-140): valor, fecha, cuenta de pago, referencia, nota y quién lo registró; su reparto en facturas o remisiones y el saldo a favor (`abonos_clientes`, que también guarda referencia y nota en los abonos anteriores) y las aplicaciones del saldo a favor (`aplicaciones_saldo_favor`). Las anulaciones guardan motivo y usuario (`recibo_anulaciones`, `abono_anulaciones`).
  - «Recaudo de cartera Henry» (S-105): es uno de esos recibos de abono; no guarda nada aparte.
- **Recaudo de cartera SAS** (`recaudos_documento`, S-76 y S-148): número de la factura de Contapyme, valor, cuenta de pago, observación (texto libre), fecha y usuario; anulaciones con motivo. **No guarda cliente.**
- **Proveedores** (`proveedores`): nombre o razón social, NIT y su dígito de verificación (`dv`, lo calcula el servidor, S-111), nombre del asesor (S-29), teléfono, correo, departamento, ciudad y dirección (opcionales, S-168 de César) y plazo; compras con `saldo_inicial` para las cuentas por pagar anteriores (S-169). Pagos (`pagos_proveedores`): valor, fecha, cuenta, referencia, nota y usuario; anulaciones con motivo. Si el proveedor es persona natural, su NIT es su número de documento.
- **Empleados** (`empleados`, `movimientos_empleado`): nombre, documento (opcional) y activo; préstamos y abonos con fecha, valor, forma (caja o nómina), cuenta y nota; anulaciones con motivo. No se enlazan con los usuarios.
- **Dueños de billeteras** (`propietarios`, S-88): nombre (hasta 60 caracteres) y activo, ligado a las cuentas de pago de tipo billetera (Nequi, Daviplata, Llaves). Lo crea y edita el admin; el reporte de caja agrupa los saldos por dueño para admin y contable, y el cierre del mostrador no muestra dueños ni saldos. No se borra.
- **Usuarios** (`users`): nombre, usuario, contraseña con hash, rol, activo y preferencias de pantalla (`preferencias`, JSON, S-70: tamaño de letra, densidad, color, filas por página y menú plegado; solo admin, logística y contable). Ya no hay correo (migración del 22-nov). El tema claro u oscuro **no** va aquí: queda en el navegador (S-151). Ventas, recibos, pagos, recaudos, movimientos, cierres y anulaciones guardan el usuario que los hizo.
- **Caja diaria** (`movimientos_caja`, `cierres_caja`, `cierre_reaperturas`, `aperturas_caja`): concepto y referencia de cada movimiento (también los «Ingresos de mostrador», S-157), observación del cierre y motivos de anulación o reapertura. Son textos libres: pueden contener un nombre si quien registra lo escribe.
- **Auditoría** (`auditoria`): campo, valor anterior y nuevo, usuario y fecha. Con datos personales audita clientes, proveedores, empleados, usuarios y dueños de billeteras (además cuentas de pago, recaudos SAS, movimientos y aperturas de caja, compras, configuración y catálogos). Es inmutable y copia datos personales viejos. El cambio de contraseña se registra sin copiar su valor ni su hash; las preferencias de pantalla no se auditan.
- **Sesiones**: `SESSION_DRIVER=file` en `.env.example` (120 minutos sin actividad); la migración crea también la tabla `sessions` con IP y navegador, que solo se usa si la instalación guarda las sesiones en base de datos.
- **Intentos de inicio de sesión**: 5 por minuto por usuario e IP; el contador dura un minuto en la caché del servidor (`CACHE_STORE=file`).
- **Registro de rendimiento** (`storage/logs/rendimiento-AAAA-MM-DD.log`, 30 días): ruta, milisegundos, objetivo, estado y `usuario_id`. Sin datos de clientes.
- **Navegador** (no se envía al servidor): en `localStorage`, el tema (`tema_ui`, `tema_habilitado`), si cada resumen está abierto, si «Recientes» se ve en la venta (`ventas_recientes_visible`), la última cuenta del cuadre de caja (`caja.cuadre.ultima-cuenta`) y «Registrar otro» (`caja.registrar-otro.<usuario>`); en `sessionStorage`, si el centro de alertas quedó abierto y qué avisos ya se mostraron (`centro-alertas-abierto`, `centro-alertas-vistas`; se borran al cambiar de usuario o salir), la posición de las listas (`scroll:<ruta>`), la hora de la última recarga tras una actualización (`recarga-por-paquete`) y la lista a la que vuelve «Regresar» en Compras y en el módulo contable (`volver:…`, que puede llevar lo escrito en el buscador). Las alertas no se guardan. Detalle en `politica-cookies.md`.
- Roles con acceso a clientes: la lista de clientes (`GET /api/clientes`) la ven los cuatro roles; crean clientes admin y mostrador; editan solo admin; cartera, recibos y saldo a favor, admin y mostrador; estado de cuenta, saldos e informes, también el contable. Revisar si conviene recortar la lista para logística.
- Terceros: ninguno. Contapyme solo como número de factura en texto. Sin analítica; la letra es la del sistema (Segoe UI, S-170): no se descarga ninguna tipografía, sin scripts ni fuentes externas. MySQL local en 127.0.0.1:3307.

### Qué cambió frente a la primera versión del 26-nov (S-159)

- **Agregado:** dueños de billeteras (S-88); recibos de abono con referencia y nota, saldo a favor y sus aplicaciones (S-140); recaudo SAS como anotación sin cliente y «Henry» como recibo de abono (S-76, S-105, S-148); dígito de verificación del NIT (S-111); pagos a proveedores con referencia y nota; textos libres de la caja, incluido el ingreso de mostrador (S-157); intentos de inicio de sesión; lo que la pantalla guarda en el navegador.
- **Corregido:** el tema ya no está en las preferencias del usuario sino en el navegador (S-151); los recaudos no se ligan a clientes (la primera versión ponía «recaudos (observación)» bajo clientes); el registro de rendimiento es diario (`rendimiento-AAAA-MM-DD.log`); la cookie de sesión de ejemplo termina en `-session`, no en `_session`.
- **Quitado:** nada que siga existiendo en el código.

## Pendientes del dueño (marcados como `[PENDIENTE: ...]`)

1. Razón social y NIT.
2. Dirección y ciudad.
3. Nombre de la persona responsable de datos personales.
4. Correo y teléfono del canal de datos personales.
5. Fecha de vigencia de cada documento.
6. Dirección web pública, si la hay.
7. Dónde corre el servidor, respaldos, cifrado de disco y si las sesiones van a archivo o a base de datos.
8. Nombre y duración exactos de las cookies en producción.
9. Si el local reporta o reportará deudas a centrales de riesgo (hoy no).
10. Plazo de conservación contable y qué hacer cuando un titular pida supresión (hoy el sistema solo desactiva; no anonimiza).
11. Titularidad y licencia del software (términos, sección 8) y política de respaldos.

## Puntos por confirmar

- Que el local sea «responsable» y no haya «encargado» (si el servidor o los respaldos los maneja un tercero, cambia).
- Aplicabilidad de la Ley 1266 de 2008 / Ley 2157 de 2021 a la cartera propia (el local cobra su propio crédito comercial y no reporta a centrales).
- Horarios, frecuencia y alcance de la Ley 2300 de 2023 para cobrar a clientes personas naturales; no se transcribieron cifras en los textos a propósito.
- Plazo de conservación (se habla de 10 años; confirmar con contador).
- Que las cookies de sesión y XSRF se traten como estrictamente necesarias sin consentimiento, y que lo mismo valga para las preferencias que la pantalla guarda en el navegador.
- Dueños de billeteras (S-88): si son personas naturales distintas del dueño del local, su nombre es dato personal de un tercero; confirmar si basta la relación con el negocio o hace falta autorización.
- Texto de autorización y su forma de probarla; tratamiento de clientes personas jurídicas.
- Cláusulas de términos (responsabilidad, propiedad del software, laboral).
- Procedimiento de supresión frente a la inmutabilidad contable y de auditoría.

## Checklist de obligaciones

- [ ] **Autorización previa, expresa e informada** de cada cliente persona natural antes (o al momento) de registrarlo.
- [ ] **Conservar la prueba** de cada autorización (formato firmado escaneado o carpeta física) mientras se traten los datos.
- [ ] **Manual interno de políticas y procedimientos** de datos personales (puede ser la política más un procedimiento corto para el personal) y capacitar al personal con acceso.
- [ ] **Canal de PQR** (consultas, quejas y reclamos) funcionando, con registro de cada solicitud y de sus plazos: consultas 10 días hábiles (+5), reclamos 15 días hábiles (+8).
- [ ] **Aviso de privacidad** visible donde se recogen los datos (mostrador).
- [ ] **Registro Nacional de Bases de Datos (RNBD) de la SIC:** hoy solo es obligatorio para sociedades y entidades sin ánimo de lucro con activos totales superiores a 100.000 UVT (Decreto 090 de 2018). **Debe verificarse** con el contador si el local lo supera; si no, no está obligado a inscribirse (igual debe cumplir lo demás).
- [ ] **Medidas de seguridad:** usuarios personales, respaldos, acceso físico al equipo y a la base de datos.
- [ ] **Ley 2300 de 2023 (cobro de cartera):** definir y respetar horarios, frecuencia y canales para contactar a los deudores, y registrar la preferencia de canal del cliente; entregar estas reglas por escrito a quien cobra.
- [ ] **Datos de deudores a centrales de riesgo:** no reportar sin autorización específica y cumplir la Ley 1266 (hoy no se reporta).
- [ ] **Revisión anual** de estos documentos y cada vez que el sistema cambie qué datos guarda.

## Propuesta (NO implementada): consentimiento en el alta del cliente

No se implementó porque cambia el flujo de alta y el modelo de datos. Para que el dueño decida.

**S-xx (tentativo, sin número)** — Autorización de tratamiento de datos del cliente. El número lo asigna quien lo integre (S-88 ya es el dueño de billeteras; este ajuste de las páginas legales es S-159). RF a asignar (el último RF es RF-30; RF-31 y RF-32 no se reutilizan).

**Campos nuevos en `clientes`:**

- `autorizacion_estado` enum `pendiente | autorizada | revocada`, por defecto `pendiente` (los clientes existentes quedan en `pendiente`).
- `autorizacion_fecha` (date, nullable): fecha en que firmó o aceptó.
- `autorizacion_medio` enum `firma_fisica | verbal_con_constancia | otro`.
- `autorizacion_version` (string 20): versión de la política y del formato aceptado (por ejemplo `2026-12-v1`), para saber qué texto aceptó.
- `autorizacion_soporte` (string 255, nullable): referencia del soporte (carpeta, número de folio o nombre del archivo), no el documento en sí.

**Tabla inmutable `cliente_autorizaciones`** (trait `Inmutable`, sin rutas DELETE): `id, cliente_id, tipo (otorga | revoca), fecha, medio, version, soporte, motivo (obligatorio al revocar), usuario_id, created_at`. El estado de `clientes` se deriva de la última fila; así la prueba de la autorización nunca se edita ni se borra, igual que ventas y abonos (regla 8). Revocar es un movimiento nuevo con motivo.

**Pantalla:**

- Alta de cliente (mostrador y admin): casilla obligatoria «El cliente autorizó el tratamiento de sus datos (formato firmado)», fecha, medio y soporte. Sin la casilla se puede guardar solo con estado `pendiente`, nunca como `autorizada`.
- Venta a crédito: si el cliente está `pendiente` o `revocada`, el sistema avisa (o bloquea, a decisión del dueño) antes de crearla.
- Ficha del cliente: estado, fecha, versión y el historial de autorizaciones; botón «Revocar» solo para admin, con motivo.
- Informe del admin: clientes con autorización pendiente.

**Auditoría (RF-11):** `clientes` ya es `Auditable`; los campos `autorizacion_*` entran a la auditoría por campo (quién, cuándo, valor anterior y nuevo), además de la fila inmutable de `cliente_autorizaciones`.

**Decisiones del dueño:** bloquear o solo avisar; si los clientes existentes se regularizan de golpe o a medida que compran; revocación y supresión (la política dice que se desactiva, no se borra); qué rol puede cambiar el estado. Requiere RF y tests nuevos; no se debe tocar el backend hasta aprobarlo.
