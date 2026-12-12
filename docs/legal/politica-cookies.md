# Política de cookies

**Vigente desde:** [PENDIENTE: fecha de vigencia]

Esta política le explica, en palabras sencillas, qué guarda este sistema en su navegador cuando lo usa, para qué lo guarda, cuánto tiempo y cómo puede borrarlo. El sistema es una herramienta interna de [PENDIENTE: razón social] (Arranques y Alternadores la 8va) para su personal autorizado.

## 1. En pocas palabras

- El sistema usa **solo dos cookies, ambas necesarias** para que usted pueda entrar y trabajar de forma segura.
- Además guarda en su navegador unas pocas **comodidades de pantalla** (por ejemplo, si prefiere el tema oscuro). No salen de su equipo.
- **No usa** cookies de publicidad, de estadísticas ni de seguimiento, y no carga nada de otras empresas.
- Por eso no le pedimos que «acepte cookies»: las que usamos son indispensables para prestar el servicio.

## 2. Qué es una cookie

Una **cookie** es un archivo pequeño que un sitio web deja guardado en su navegador para recordar algo entre una visita y otra, o entre una pantalla y otra. Por ejemplo, para recordar que usted ya inició sesión y no pedirle la contraseña en cada clic.

Las cookies se clasifican así:

- **Necesarias:** sin ellas el servicio no funciona (por ejemplo, mantener la sesión abierta).
- **De preferencias:** recuerdan una elección suya (idioma, tema).
- **De analítica:** miden cómo se usa un sitio.
- **De publicidad o seguimiento:** siguen a la persona entre sitios para mostrarle anuncios.

Este sistema usa solo las primeras y, en el navegador, algunas de la segunda clase, como se explica abajo.

## 3. Las cookies que usa este sistema

| Cookie | Para qué sirve | Duración | Tipo |
| --- | --- | --- | --- |
| Cookie de sesión (su nombre lo define la configuración del servidor; con la configuración de ejemplo es `inventario-la-8va-session`) | Mantiene su sesión abierta después de entrar con usuario y contraseña. Guarda un código de la sesión, no su contraseña ni datos de clientes | Hasta que cierre la sesión o pasen 120 minutos sin actividad | Necesaria, propia |
| `XSRF-TOKEN` | Es una «llave» que protege cada operación contra solicitudes falsas hechas desde otro sitio (lo que se conoce como CSRF) | La misma de la sesión | Necesaria, propia |

Más datos sobre estas cookies:

- Son **propias**: las crea el mismo sistema, no una empresa externa.
- La cookie de sesión no puede ser leída por programas de la página (está marcada como «solo HTTP»).
- Solo se envían a este sistema; no se comparten con nadie.
- [PENDIENTE: verificar con las herramientas del navegador (Aplicación → Cookies) el nombre exacto y la duración en el servidor de producción.]

## 4. Lo que la pantalla recuerda en su navegador

Además de las cookies, la pantalla usa el **almacenamiento del navegador**, un espacio parecido a las cookies pero que **nunca se envía a ningún servidor**: se queda en su equipo. Hay de dos clases:

- **Almacenamiento local** (`localStorage`): dura hasta que usted lo cambie o borre los datos del navegador.
- **Almacenamiento de la sesión** (`sessionStorage`): se borra solo al cerrar la pestaña.

Esto es lo que se guarda. No sirve para seguirlo ni para publicidad y no incluye datos de clientes, salvo lo que usted haya escrito en un buscador (se indica en la última fila).

| Qué recuerda | Dónde | Cuánto dura |
| --- | --- | --- |
| El tema de la pantalla que eligió en este equipo: claro, oscuro o el del sistema (`tema_ui`) | Almacenamiento local | Hasta que lo cambie o borre los datos del navegador |
| Que la sesión abierta es de un administrador, para mostrar siempre el tema claro y sin parpadeo (`tema_habilitado`) | Almacenamiento local | Hasta cerrar esa sesión o entrar con otro rol |
| Si el resumen de cada pantalla está abierto o cerrado (una marca por pantalla) | Almacenamiento local | Hasta que lo cambie o borre los datos del navegador |
| Si la lista «Recientes» de la venta se ve en pantallas angostas (`ventas_recientes_visible`) | Almacenamiento local | Hasta que lo cambie o borre los datos del navegador |
| La última cuenta que usó al registrar el cuadre del día de la caja (`caja.cuadre.ultima-cuenta`), para ofrecérsela de nuevo | Almacenamiento local | Hasta que lo cambie o borre los datos del navegador |
| Si, en la caja, dejó marcada la opción «Registrar otro» (`caja.registrar-otro.` seguido del número de su usuario) | Almacenamiento local | Hasta que lo cambie o borre los datos del navegador |
| Si el panel del centro de alertas quedó abierto (`centro-alertas-abierto`) y cuáles avisos ya se le mostraron (`centro-alertas-vistas`); el contenido de las alertas no se guarda | Almacenamiento de la sesión | Hasta cerrar la pestaña; se borran también al cerrar sesión o cambiar de usuario |
| La hora de la última recarga automática tras una actualización del sistema, para no recargar sin fin (`recarga-por-paquete`) | Almacenamiento de la sesión | Hasta cerrar la pestaña |
| La lista, con sus filtros, a la que vuelve el botón «Regresar» en Compras y en el módulo contable (`volver:…`); puede incluir lo escrito en el buscador | Almacenamiento de la sesión | Hasta cerrar la pestaña |
| Hasta dónde bajó en una lista larga, para volver al mismo punto (`scroll:…`, un número por pantalla) | Almacenamiento de la sesión | Hasta cerrar la pestaña |

Las demás preferencias de pantalla (tamaño de letra, densidad, color, filas por página y menú plegado) **no** van en el navegador: se guardan en su usuario, en la base de datos del local, para que lo acompañen si entra desde otro equipo. Ver la [política de tratamiento de datos](/politica-de-datos).

## 5. Qué NO usa este sistema

- No usa cookies de analítica, estadísticas ni medición de audiencia.
- No usa cookies de publicidad ni de seguimiento entre sitios.
- No carga scripts, tipografías ni contenidos de terceros (no hay Google Analytics, píxeles ni redes sociales). La letra que ve es la de su propio equipo y el sistema se sirve desde el local.
- No comparte la información de las cookies con terceros.
- No crea perfiles ni toma decisiones automáticas a partir de ellas.

## 6. Fundamento

Las cookies de sesión y `XSRF-TOKEN` son **estrictamente necesarias** para prestar el servicio que usted solicita (iniciar y mantener la sesión de forma segura), por lo que no requieren un consentimiento adicional. Lo mismo vale para las comodidades de pantalla que se quedan en su navegador. Los datos personales que se traten a través del sistema se rigen por la [política de tratamiento de datos personales](/politica-de-datos), conforme a la Ley 1581 de 2012 de Colombia.

## 7. Cómo ver, borrar o bloquear lo guardado

- **Cerrar sesión** deja sin validez la sesión y borra las marcas del centro de alertas.
- **Desde su navegador** puede ver, borrar o bloquear cookies. En Chrome, Edge y Firefox suele estar en «Configuración → Privacidad y seguridad → Cookies y datos del sitio» o en «Borrar datos de navegación».
- **Si bloquea las cookies necesarias**, no podrá iniciar sesión.
- **Si borra el almacenamiento del navegador**, la pantalla vuelve a sus valores de siempre (tema, resúmenes abiertos, etc.) y sigue funcionando con normalidad.

## 8. Cambios a esta política

Si el sistema llega a usar una cookie nueva o a guardar otro dato en el navegador, esta política se actualizará antes y la fecha de «Vigente desde» cambiará. La versión vigente es la publicada en esta página.

## 9. Contacto

Para preguntas sobre esta política: [PENDIENTE: correo del canal de datos personales] · [PENDIENTE: teléfono del canal de datos personales]
