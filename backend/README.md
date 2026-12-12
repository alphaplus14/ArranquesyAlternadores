# Backend — API de inventario (Laravel 12)

API REST bajo `/api`, con autenticación Sanctum en modo SPA (sesión por cookies). Ver el [README raíz](../README.md) para el panorama general.

## Requisitos

- PHP 8.3 con pdo_mysql, gd, mbstring, intl y zip
- Composer 2
- **MySQL 8** (InnoDB, utf8mb4): los tests y la búsqueda de respaldo usan ventanas, FULLTEXT y `lockForUpdate`.

## Puesta en marcha

```bash
composer install
cp .env.example .env              # DB_PORT=3307 por defecto
php artisan key:generate
php artisan migrate --seed        # usuarios, categorías y los ejemplos IM204 / IM210
php artisan serve                 # http://localhost:8000
```

Las bases `inventario` e `inventario_test` deben existir:

```bash
mysql --host=127.0.0.1 --port=3307 --user=root \
  --execute="CREATE DATABASE inventario CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
             CREATE DATABASE inventario_test CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;"
```

## Arquitectura

Las dependencias van en un solo sentido: **HTTP → Servicios → Modelos**.

```
app/
  Http/
    Controllers/Api/   Adaptador HTTP: valida, llama al servicio y responde. Sin reglas de negocio.
    Requests/          Validación de entrada (por ejemplo, la regla de RF-01 en ReferenciaRequest).
    Resources/         Forma del JSON de salida.
    Middleware/        EnsureRol (rol por endpoint) y MedirDuracion (S-04).
  Services/            Casos de uso y transacciones. Toda escritura de inventario pasa por aquí.
    InventarioService   ÚNICO punto que cambia referencias.existencia y el estado de las unidades.
    IngresoService      RF-05/04/09/10/03 · VentaService RF-06/12/14 · ReversoService RF-07
    CodigoBarrasService RF-03 · EtiquetaService RF-03 (PDF)
    RegistroActividad   S-180: único punto que escribe el historial de actividad (`actividad`); EventosActividad
                        registra las operaciones de varias filas con UN evento.
  Observers/Actividad/ S-180: un evento por operación de una fila, en la misma transacción (registrados en
                        Providers/ActividadServiceProvider). Endpoints del admin: GET /api/actividad (cursor),
                        GET /api/actividad/resumen y POST /api/actividad/vista.
  Models/              Eloquent: relaciones, casts y reglas de integridad del propio registro.
    Concerns/Auditable  RF-11 · Concerns/Inmutable: ventas, reversos, movimientos y auditoría.
  Enums/               Estados y tipos del dominio (Rol, EstadoUnidad, MetodoCaptura…).
  Exceptions/          ReglaInventarioException (→ 4xx) y RegistroInmutableException (→ 409).
  Console/Commands/    inventario:recalcular, inventario:benchmark, usuarios:clave
```

Reglas:

- Un controlador **no** abre transacciones ni toca `existencia`: delega en un servicio.
- Las lecturas sencillas (listados, reportes) pueden consultar modelos desde el controlador, siempre con `with()` y paginación en el servidor. `preventLazyLoading` está activo fuera de producción.
- Las violaciones de reglas de negocio se lanzan como `ReglaInventarioException` y `bootstrap/app.php` las convierte en JSON.
- La configuración del dominio vive en `config/etiquetas.php` (prefijo del código de barras y tamaños de etiqueta).

## Ingreso de remisiones y facturas (RF-04, RF-05, RF-20)

No se lee el QR ni el XML de la factura.

1. `POST /ingresos` con `tipo` (`factura` | `remision`), `proveedor_id`, `numero_documento` (se recorta y compacta) y `fecha`. El mismo proveedor + tipo + número no entra dos veces: un borrador se devuelve (200) y uno confirmado responde 422 con `motivo: documento_confirmado` e `ingreso_id`.
2. `POST /ingresos/{ingreso}/escanear` con `codigo`: busca el `codigo_referencia` entre las referencias del proveedor del ingreso. Si existe, crea la línea con cantidad 1 y el último costo confirmado (201) o suma 1 a la que ya hay (200). Si no existe, 404 con `motivo: referencia_inexistente` y el `codigo` leído; logística puede crearla con `POST /referencias` y volver a escanear.
3. Las líneas se corrigen con `PATCH /ingresos/{ingreso}/items/{item}` y se quitan con `DELETE` mientras es borrador.
4. `POST /ingresos/{ingreso}/confirmar` rechaza líneas sin costo (422), crea las unidades con su código de barras y suma existencia.

## Tests

```bash
php artisan test                              # Unit + Feature + Concurrencia + Busqueda, contra inventario_test
./vendor/bin/pest --testsuite=Unit            # lectura del QR de la factura (RF-04), sin base de datos
./vendor/bin/pest --testsuite=Feature         # un test por criterio de aceptación de cada RF
./vendor/bin/pest --testsuite=Concurrencia    # dos procesos PHP venden la misma unidad: solo uno gana
./vendor/bin/pest --testsuite=Busqueda        # búsqueda por texto (FULLTEXT): datos confirmados, sin transacción
./vendor/bin/pest --testsuite=Comandos        # datos:reiniciar (S-167): TRUNCATE de verdad, solo en una base inventario_test*
```

Con `--parallel` cada proceso usa su propia base (`<base>_test_N`); las pruebas de comandos aceptan cualquier base que empiece por `inventario_test`.

## Carga única desde Contapyme (S-167, S-168, S-169, S-184)

Tres comandos, todos con **simulación por defecto** (sin `--ejecutar` no escriben nada y solo informan). Procedimiento, en este orden:

1. **Respaldo.** Un `.sql` no vacío llamado `inventario-*.sql` en `storage/app/private/respaldos` (carpeta y antigüedad máxima, 30 min, en `config/reinicio.php`). Los tres comandos lo exigen para escribir.
2. **`php artisan datos:reiniciar`** (solo en una base de **pruebas**; se niega en producción). Vacía los datos del negocio y conserva usuarios, catálogos de caja y configuración. Con `--ejecutar` pide escribir el nombre de la base.
3. **`php artisan terceros:importar <csv> --cartera-proveedores=<csv de cartera de proveedores>`**, primero en simulación y luego con `--ejecutar`.
4. **`php artisan cartera:importar <clientes.csv> <proveedores.csv>`**, primero en simulación y luego con `--ejecutar`.
5. **Revisar el CUADRE** que imprime `cartera:importar` (documentos y total de clientes y de proveedores contra el corte) y comparar la cartera en pantalla.

Frenos de `terceros:importar` y `cartera:importar` (no impiden la carga real; obligan a hacerla a propósito):

```bash
php artisan cartera:importar clientes.csv proveedores.csv --ejecutar                         # pide escribir el nombre de la base
php artisan cartera:importar clientes.csv proveedores.csv --ejecutar --confirmar-base=NOMBRE # sin interacción
php artisan cartera:importar clientes.csv proveedores.csv --ejecutar --confirmar-base=NOMBRE --forzar               # base de PRODUCCIÓN
php artisan cartera:importar clientes.csv proveedores.csv --ejecutar --confirmar-base=NOMBRE --permitir-existentes  # ya hay documentos de esos terceros
```

- Para escribir: respaldo reciente + nombre exacto de la base (escrito o con `--confirmar-base`). En producción, además `--forzar`, y la salida lo deja dicho.
- `cartera:importar` revisa antes si ya hay ventas a crédito o remisiones con saldo de esos clientes, o compras a crédito con saldo de esos proveedores, que no vengan de una carga anterior (la deuda quedaría contada dos veces). Las lista, también en la simulación, y no escribe salvo `--permitir-existentes`.
- `--usuario-id` solo acepta un administrador activo; sin él firma el primero.
- Cada carga deja **un solo evento** en la Actividad del admin (la carga corre en silencio) y `db:seed` no deja eventos.
- Deshacer una carga hecha en producción no tiene comando: se restaura el respaldo.
## Mantenimiento y rendimiento

```bash
php artisan inventario:recalcular             # contador vs COUNT(unidades disponibles)
php artisan inventario:recalcular --corregir  # además ajusta el contador y lo deja en la auditoría
php artisan inventario:benchmark --n=300      # p50/p95 de escaneo y búsqueda (todo se revierte)
php artisan usuarios:clave admin              # restablece la clave de una cuenta (los admin no se editan entre sí)
```

La duración de cada escaneo y búsqueda queda en `storage/logs/rendimiento-AAAA-MM-DD.log`. Si pasa del objetivo, se registra como `warning`. La cabecera `Server-Timing` también la trae.

## Despliegue

`SANCTUM_STATEFUL_DOMAINS` y `SESSION_DOMAIN` deben incluir el dominio desde el que se sirve el frontend. Lo más simple es servir los dos bajo el mismo dominio, con un proxy inverso de `/api` y `/sanctum` hacia este backend.
