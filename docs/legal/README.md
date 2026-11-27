# Documentos legales de protección de datos

> Borrador elaborado con asistencia de IA; debe ser revisado por un abogado antes de publicarse.

**Esto NO es asesoría legal.** Son borradores técnicos basados en lo que el sistema realmente guarda (migraciones, modelos y rutas del código al 26-nov-2026). Toda la redacción, los plazos citados y la aplicabilidad de cada ley **requieren validación jurídica** antes de publicarse o usarse con clientes.

## Documentos

| Archivo | Para qué | Dónde se ve en el sistema |
| --- | --- | --- |
| `politica-tratamiento-datos.md` | Política de tratamiento (Ley 1581 de 2012, Decreto 1377 de 2013 hoy en el Decreto 1074 de 2015, Ley 1266 de 2008 si aplica a cartera) | `/politica-de-datos` |
| `aviso-de-privacidad.md` | Versión corta, para el mostrador | No se publica en pantalla (imprimir o pegar donde atiende) |
| `autorizacion-tratamiento-datos.md` | Formato de autorización del cliente, con casilla, firma, fecha y documento | No se publica en pantalla (se imprime y se firma) |
| `politica-cookies.md` | Cookies reales (solo sesión y XSRF-TOKEN, necesarias) | `/cookies` |
| `terminos-y-condiciones.md` | Uso del sistema por personal autorizado | `/terminos` |

El frontend importa estos mismos `.md` (`frontend/src/paginas/legal/`); **editar el Markdown actualiza la pantalla**, no hay una segunda copia. Los enlaces están en el pie de la pantalla de inicio de sesión y de la barra lateral.

## Datos personales reales que guarda el sistema (inventario)

- **Clientes** (`clientes`): nombre, documento (opcional, único), teléfono (opcional), plazo en días, activo. Ligados: ventas a crédito (valor, factura/remisión como texto, vencimiento), abonos (valor, nota), recaudos (observación). No hay correo, dirección ni fecha de nacimiento.
- **Proveedores** (`proveedores`): nombre, NIT, nombre del asesor, plazo.
- **Empleados** (`empleados`, `movimientos_empleado`): nombre, documento, préstamos y abonos con nota.
- **Usuarios** (`users`): nombre, usuario, contraseña con hash, rol, activo, preferencias de pantalla (JSON). Ya no hay correo (migración del 22-nov).
- **Auditoría** (`auditoria`): campo, valor anterior y nuevo, usuario, fecha, de clientes, proveedores, empleados y usuarios. Es inmutable y copia datos personales viejos.
- **Sesiones**: `SESSION_DRIVER=file` en `.env.example`, pero la migración crea la tabla `sessions` con IP y navegador; depende de la instalación real.
- **Registro de rendimiento** (`storage/logs/rendimiento.log`, 30 días): ruta, milisegundos, estado y `usuario_id`.
- Roles con acceso a clientes: la lista de clientes (`GET /api/clientes`) la ven los cuatro roles; crean clientes admin y mostrador; editan solo admin; la cartera y estado de cuenta, admin, mostrador y contable. Revisar si conviene recortar la lista para logística.
- Terceros: ninguno. Contapyme solo como número de factura en texto. Sin analítica, sin tipografías ni scripts externos. MySQL local en 127.0.0.1:3307.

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

## Qué requiere validación jurídica

- Que el local sea «responsable» y no haya «encargado» (si el servidor o los respaldos los maneja un tercero, cambia).
- Aplicabilidad de la Ley 1266 de 2008 / Ley 2157 de 2021 a la cartera propia (el local cobra su propio crédito comercial y no reporta a centrales).
- Horarios, frecuencia y alcance de la Ley 2300 de 2023 para cobrar a clientes personas naturales; no se transcribieron cifras en los textos a propósito.
- Plazo de conservación (se habla de 10 años; confirmar con contador).
- Que las cookies de sesión y XSRF se traten como estrictamente necesarias sin consentimiento.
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
- [ ] Quitar la nota de «borrador» solo cuando un abogado lo valide.

## Propuesta (NO implementada): consentimiento en el alta del cliente

No se implementó porque cambia el flujo de alta y el modelo de datos. Para que el dueño decida.

**S-88 (tentativo; renumerar al integrar, el último real es S-87)** — Autorización de tratamiento de datos del cliente. RF a asignar (el último RF es RF-30; RF-31 y RF-32 no se reutilizan).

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
