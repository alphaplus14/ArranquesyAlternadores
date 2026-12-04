<?php

use App\Enums\Rol;
use App\Exceptions\RegistroInmutableException;
use App\Models\Venta;

/*
 * S-160: lo que ve la persona en pantalla está en español, sin nombres de campos en snake_case,
 * sin códigos internos y sin texto en inglés. La validación sin mensaje propio usa lang/es.
 */

/** Ningún texto visible lleva snake_case, inglés de Laravel ni códigos internos. */
function esTextoParaPersonas(string $texto): void
{
    expect($texto)
        ->not->toMatch('/\b[a-z]+_[a-z_]+\b/')
        ->not->toMatch('/\b(The|field|required|must|invalid|selected)\b/')
        ->not->toMatch('/\b(RF|S)-\d+/');
}

it('S-160: un campo requerido vacío responde en español con el nombre legible del campo', function () {
    actuarComo(Rol::Logistica);

    $r = $this->postJson('/api/ingresos', [])->assertUnprocessable();

    expect($r->json('errors.proveedor_id.0'))->toBe('Complete el campo «proveedor».')
        ->and($r->json('errors.numero_documento.0'))->toBe('Complete el campo «número del documento».')
        ->and($r->json('errors.fecha.0'))->toBe('Complete el campo «fecha».');

    // El mensaje general resume en español cuántos errores más hay.
    expect($r->json('message'))->toEndWith('errores más)');
    esTextoParaPersonas($r->json('message'));
    foreach ($r->json('errors') as $mensajes) {
        esTextoParaPersonas($mensajes[0]);
    }
});

it('S-160: las reglas sin mensaje propio (número, máximo, opción) también salen en español', function () {
    actuarComo(Rol::Mostrador);

    $r = $this->postJson('/api/clientes', ['nombre' => str_repeat('a', 151), 'plazo_dias' => 'x', 'activo' => 'quizá'])
        ->assertUnprocessable();

    expect($r->json('errors.nombre.0'))->toBe('El campo «nombre» admite máximo 150 caracteres.')
        ->and($r->json('errors.plazo_dias.0'))->toBe('El campo «plazo en días» debe ser un número entero.')
        ->and($r->json('errors.activo.0'))->toBe('El campo «activo» debe ser sí o no.');
    esTextoParaPersonas($r->json('message'));
});

it('S-160: el idioma por defecto es español aunque falte APP_LOCALE', function () {
    expect(config('app.locale'))->toBe('es')
        ->and(__('validation.required', ['attribute' => 'x']))->toBe('Complete el campo «x».');
});

it('S-160: un registro que no se edita lo explica sin nombrar la clase', function () {
    $venta = new Venta;
    $mensaje = RegistroInmutableException::para($venta, 'borrar')->getMessage();

    expect($mensaje)->toBe('Esta venta no se puede borrar: queda guardada tal como se registró. Si hay un error, anúlela con un motivo.')
        ->not->toContain('inmutable');
});

it('S-160: sin permiso, sin sesión o con la sesión vencida, el aviso es claro y en español', function () {
    // Sin sesión.
    $sinSesion = $this->getJson('/api/ingresos')->assertUnauthorized()->json('message');
    expect($sinSesion)->toBe('Su sesión terminó. Inicie sesión de nuevo.');

    // Sin permiso para la pantalla.
    actuarComo(Rol::Mostrador);
    $prohibido = $this->getJson('/api/ingresos')->assertForbidden()->json('message');
    expect($prohibido)->toBe('Su usuario no tiene permiso para hacer esto. Si lo necesita, pídaselo al administrador.');
    esTextoParaPersonas($sinSesion);
    esTextoParaPersonas($prohibido);
});

it('S-160: los mensajes técnicos del sistema en inglés se reemplazan por uno en español', function (string $tecnico, int $estado, string $esperado) {
    expect(mensajeVisibleApi($tecnico, $estado))->toBe($esperado);
})->with([
    'sesión vencida (419)' => ['CSRF token mismatch.', 419, 'Su sesión venció. Recargue la página e inicie sesión de nuevo.'],
    'sin autorización (403)' => ['This action is unauthorized.', 403, 'No tiene permiso para hacer esto. Si lo necesita, pídaselo al administrador. (error 403)'],
    'demasiados intentos (429)' => ['Too Many Attempts.', 429, 'Demasiados intentos. Espere un momento e intente de nuevo. (error 429)'],
    'error del sistema (500)' => ['Server Error', 500, 'Ocurrió un problema en el sistema. Intente de nuevo y, si sigue, avise al administrador. (error 500)'],
    'en mantenimiento (503)' => ['Service Unavailable', 503, 'El sistema está en mantenimiento. Intente de nuevo en unos minutos. (error 503)'],
    'consulta fallida' => ['SQLSTATE[23000]: Integrity constraint violation', 422, 'No se pudo completar la operación. Intente de nuevo y, si sigue, avise al administrador.'],
    'ruta inexistente (404)' => ['The route api/marcas could not be found.', 404, 'No se encontró lo que buscaba. Puede que ya no exista. (error 404)'],
    'validación sin traducir' => ['The proveedor id field is required.', 422, 'No se pudo completar la operación. Intente de nuevo y, si sigue, avise al administrador.'],
    'mensaje vacío' => ['', 404, 'No se encontró lo que buscaba. Puede que ya no exista. (error 404)'],
]);

it('S-160: un mensaje de negocio en español pasa sin cambios', function () {
    $negocio = 'No se puede vender: la caja de hoy está cerrada. Pida al administrador que la reabra.';
    expect(mensajeVisibleApi($negocio, 422))->toBe($negocio);
});
