<?php

use App\Enums\Rol;
use App\Enums\TipoActividad;
use App\Models\Actividad;
use App\Services\RegistroActividad;
use Illuminate\Support\Carbon;

/*
 * S-185 (provisional; regla 21, S-180, S-76): la campana del contable trae las «Novedades»: SOLO los recaudos de cartera SAS que
 * registra o anula el mostrador. Es la misma actividad del admin (tabla `actividad`) con un filtro en el servicio: nada más
 * llega al contable, pida lo que pida. Lo del admin no cambia.
 */

beforeEach(function () {
    Carbon::setTestNow('2026-12-10 15:00:00');
    sembrarDemo();
});

afterEach(fn () => Carbon::setTestNow());

function s185Recaudo(string $numero = 'FE-1', int $valor = 150000)
{
    actuarComo(Rol::Mostrador);

    return test()->postJson('/api/caja/dias/2026-12-10/recaudos', [
        'tipo_documento' => 'factura', 'numero_documento' => $numero, 'valor' => $valor, 'cuenta_pago_id' => cuentaEfectivo()->id,
    ]);
}

/** Un evento ajeno a los recaudos (lo que NO debe ver el contable). */
function s185Ajeno(): void
{
    app(RegistroActividad::class)->registrar(TipoActividad::Venta, 'cerro', 'cerró una venta de contado de $ 225.000', 'ventas', 1, usuarioId: null);
}

it('S-185: el contable ve el recaudo SAS que registra el mostrador, con quién, cuánto y en qué cuenta', function () {
    $mostrador = s185Recaudo('FE-1042', 150000)->assertCreated();
    actuarComo(Rol::Contable);

    $d = $this->getJson('/api/actividad')->assertOk()->json();
    expect($d['data'])->toHaveCount(1)
        ->and($d['data'][0]['tabla'])->toBe('recaudos_documento')
        ->and($d['data'][0]['accion'])->toBe('registro')
        ->and($d['data'][0]['resumen'])->toContain('recaudo de cartera SAS de $ 150.000')
        ->and($d['data'][0]['resumen'])->toContain('1042')
        ->and($d['sin_ver'])->toBe(1);
    $this->getJson('/api/actividad/resumen')->assertOk()->assertJson(['sin_ver' => 1]);
});

it('S-185: lo que no es un recaudo SAS no le llega al contable: ni en la lista, ni en el contador, ni con filtros', function () {
    s185Recaudo()->assertCreated();
    s185Ajeno();
    actuarComo(Rol::Mostrador);
    movimientoCaja('EMPRESA', 20000)->assertCreated(); // un gasto de caja: tampoco

    $contable = actuarComo(Rol::Contable);
    $lista = $this->getJson('/api/actividad')->assertOk()->json();
    expect(collect($lista['data'])->pluck('tabla')->unique()->all())->toBe(['recaudos_documento'])
        ->and($lista['sin_ver'])->toBe(1);
    // Pedir otro tipo o los de «Sistema» no abre nada más.
    expect($this->getJson('/api/actividad?tipo=venta')->assertOk()->json('data'))->toBe([])
        ->and($this->getJson('/api/actividad?tipo=caja&solo_importantes=0')->assertOk()->json('data'))->toHaveCount(1)
        ->and($this->getJson('/api/actividad/resumen')->json('ultimo_id'))->toBe(
            (int) Actividad::where('tabla', 'recaudos_documento')->max('id'),
        );
    expect($contable->rol)->toBe(Rol::Contable);
});

it('S-185: la anulación del recaudo también llega (importante) y el contador sube', function () {
    $id = s185Recaudo()->assertCreated()->json('id');
    $this->postJson("/api/caja/recaudos/{$id}/anular", ['motivo' => 'Error de digitación'])->assertSuccessful();

    actuarComo(Rol::Contable);
    $d = $this->getJson('/api/actividad')->assertOk()->json();
    expect(collect($d['data'])->pluck('accion')->all())->toBe(['anulo', 'registro'])
        ->and($d['data'][0]['importante'])->toBeTrue()
        ->and($d['sin_ver'])->toBe(2);
});

it('S-185: marcar como visto deja el contador en 0 y es solo del contable (no mueve el del admin)', function () {
    s185Recaudo()->assertCreated();
    s185Recaudo('FE-2', 90000)->assertCreated();

    $contable = actuarComo(Rol::Contable);
    $ultimo = $this->getJson('/api/actividad/resumen')->assertOk()->json('ultimo_id');
    $this->postJson('/api/actividad/vista', ['hasta_id' => $ultimo])->assertNoContent();
    $this->getJson('/api/actividad/resumen')->assertJson(['sin_ver' => 0]);

    s185Recaudo('FE-3', 50000)->assertCreated();
    actuarComo(Rol::Contable);
    // El contable nuevo (otro usuario) empieza desde cero: el «visto hasta» es de cada persona.
    $this->getJson('/api/actividad/resumen')->assertJson(['sin_ver' => 3]);
    expect($contable->fresh()->actividad_vista_id)->toBe($ultimo);

    actuarComo(Rol::Admin);
    expect($this->getJson('/api/actividad/resumen')->json('sin_ver'))->toBeGreaterThanOrEqual(3);
});

it('S-185: el admin sigue viendo toda la actividad, no solo los recaudos', function () {
    s185Recaudo()->assertCreated();
    s185Ajeno();

    actuarComo(Rol::Admin);
    $tablas = collect($this->getJson('/api/actividad')->assertOk()->json('data'))->pluck('tabla')->unique()->all();
    expect($tablas)->toContain('recaudos_documento')->toContain('ventas');
});

it('S-185: logística y mostrador siguen sin acceso a la actividad (403)', function (Rol $rol) {
    actuarComo($rol);
    $this->getJson('/api/actividad')->assertForbidden();
    $this->getJson('/api/actividad/resumen')->assertForbidden();
})->with([Rol::Mostrador, Rol::Logistica]);
