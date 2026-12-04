<?php

use App\Exceptions\RegistroInmutableException;
use App\Exceptions\ReglaInventarioException;
use App\Http\Middleware\EnsureRol;
use App\Http\Middleware\MedirDuracion;
use App\Support\NombreModelo;
use Illuminate\Database\Eloquent\ModelNotFoundException;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Application;
use Illuminate\Foundation\Configuration\Exceptions;
use Illuminate\Foundation\Configuration\Middleware;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;

/**
 * Lo que ve la pantalla nunca nombra una ruta, una clase ni una consulta, ni sale en inglés.
 * Los mensajes de negocio, ya en español, se dejan igual. S-160: los genéricos dicen qué hacer y,
 * cuando ayuda a soporte, llevan el código HTTP al final entre paréntesis.
 */
if (! function_exists('mensajeVisibleApi')) {
function mensajeVisibleApi(string $mensaje, int $estado): string
{
    if (preg_match('/No query results for model \[App\\\\Models\\\\(\w+)\]/', $mensaje, $coincidencia)) {
        return 'No se encontró '.nombreDeModelo($coincidencia[1]).'.';
    }

    // Un error del sistema (5xx) nunca es una regla de negocio (esas responden 4xx): su texto no se muestra.
    if ($estado >= 500) {
        return $estado === 503
            ? 'El sistema está en mantenimiento. Intente de nuevo en unos minutos. (error 503)'
            : "Ocurrió un problema en el sistema. Intente de nuevo y, si sigue, avise al administrador. (error {$estado})";
    }

    $tecnico = trim($mensaje) === '' || preg_match(
        '/could not be found|is not supported for route|SQLSTATE|App\\\\|Illuminate\\\\|Symfony\\\\|vendor[\/\\\\]|Stack trace|Unauthenticated\.?$|^Too Many Attempts\.?$|^Server Error\.?$|Target class '
        // Textos en inglés de Laravel y Symfony (sesión, permisos, estados HTTP, validación sin traducir).
        .'|CSRF token mismatch|This action is unauthorized|Invalid signature|^The given data was invalid'
        .'|^(Unauthorized|Forbidden|Not Found|Method Not Allowed|Page Expired|Too Many Requests|Service Unavailable|Bad Request|Gone|Payload Too Large|Request Entity Too Large)\.?$'
        .'|^The [\w .]+ (field|must|has|is|may|does)\b/',
        $mensaje,
    ) === 1;

    if (! $tecnico) {
        return $mensaje;
    }

    return match ($estado) {
        401 => 'Su sesión terminó. Inicie sesión de nuevo.',
        403 => 'No tiene permiso para hacer esto. Si lo necesita, pídaselo al administrador. (error 403)',
        404 => 'No se encontró lo que buscaba. Puede que ya no exista. (error 404)',
        405 => 'Esa acción no está disponible. (error 405)',
        419 => 'Su sesión venció. Recargue la página e inicie sesión de nuevo.',
        429 => 'Demasiados intentos. Espere un momento e intente de nuevo. (error 429)',
        default => 'No se pudo completar la operación. Intente de nuevo y, si sigue, avise al administrador.',
    };
}

function nombreDeModelo(string $clase): string
{
    return NombreModelo::conArticulo($clase);
}
}

return Application::configure(basePath: dirname(__DIR__))
    ->withRouting(
        web: __DIR__.'/../routes/web.php',
        api: __DIR__.'/../routes/api.php',
        commands: __DIR__.'/../routes/console.php',
        health: '/up',
    )
    ->withMiddleware(function (Middleware $middleware): void {
        // Sanctum en modo SPA: sesión con cookies para el frontend en SANCTUM_STATEFUL_DOMAINS.
        $middleware->statefulApi();

        $middleware->alias([
            'rol' => EnsureRol::class,
            'solo_rol' => \App\Http\Middleware\EnsureRolExacto::class, // S-43: sin el pase del admin
            'medir' => MedirDuracion::class,
        ]);
    })
    ->withExceptions(function (Exceptions $exceptions): void {
        $exceptions->shouldRenderJsonWhen(fn (Request $request) => $request->is('api/*') || $request->expectsJson());

        $exceptions->render(fn (ReglaInventarioException $e) => response()->json(['message' => $e->getMessage(), ...$e->datos], $e->status));

        $exceptions->render(fn (RegistroInmutableException $e) => response()->json(['message' => $e->getMessage()], 409));

        // Un id que no existe no debe mostrar "App\Models\..." en la pantalla.
        $exceptions->render(function (NotFoundHttpException $e, Request $request) {
            $modelo = $e->getPrevious();
            if (! $modelo instanceof ModelNotFoundException || (! $request->is('api/*') && ! $request->expectsJson())) {
                return null;
            }

            $nombre = nombreDeModelo(class_basename($modelo->getModel()));

            return response()->json(['message' => "No se encontró {$nombre}."], 404);
        });

        // Última revisión: ni el mensaje ni el volcado de depuración salen con rutas o clases.
        $exceptions->respond(function (Response $response, Throwable $e, Request $request) {
            if ((! $request->is('api/*') && ! $request->expectsJson()) || ! $response instanceof JsonResponse) {
                return $response;
            }

            $datos = $response->getData(true);
            if (! is_array($datos)) {
                return $response;
            }

            if (isset($datos['message']) && is_string($datos['message'])) {
                $datos['message'] = mensajeVisibleApi($datos['message'], $response->getStatusCode());
            }

            unset($datos['exception'], $datos['file'], $datos['line'], $datos['trace']);
            $response->setData($datos);

            return $response;
        });

        // FK restrict: un catálogo con dependencias no se borra.
        $exceptions->render(function (QueryException $e) {
            if (($e->errorInfo[1] ?? null) === 1451) {
                return response()->json(['message' => 'No se puede borrar: ya se usa en otros datos del sistema.'], 409);
            }
        });
    })->create();
