<?php

use App\Enums\Rol;
use App\Models\AperturaCaja;
use App\Models\CierreCaja;
use App\Models\Configuracion;
use App\Models\Empleado;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

/*
 * S-143 (RF-24 a RF-26; reemplaza el arrastre de S-84 y S-98 y el motivo de S-100): la apertura de la caja
 * es SIEMPRE la base (Configuración, $ 135.000). Esperado = base + neto; diferencia = contado − esperado.
 * Reemplaza los tests de S-84, S-98 y S-100.
 */

beforeEach(function () {
    sembrarDemo();
    Carbon::setTestNow('2026-11-26 15:00:00'); // 10:00 en Bogotá
    config(['caja.base' => 135000]);
});

afterEach(fn () => Carbon::setTestNow());

function s143Cerrar(string $fecha, $contado, ?string $observacion = null)
{
    return test()->postJson('/api/caja/cierres', ['fecha' => $fecha, 'efectivo_contado' => $contado, ...($observacion !== null ? ['observacion' => $observacion] : [])]);
}

function s143Dia(string $fecha): array
{
    return test()->getJson("/api/caja/dias/{$fecha}")->assertOk()->json('resumen');
}

it('S-143: sin ningún cierre previo la apertura es la base y el día se puede cerrar (también el primer día)', function () {
    actuarComo(Rol::Mostrador);

    $dia = s143Dia('2026-11-26');
    expect($dia)->toMatchArray(['efectivo_esperado' => '135000.00', 'efectivo_en_cajon_esperado' => '135000.00'])
        ->and($dia['apertura'])->toBe(['valor' => '135000.00', 'origen' => 'base'])
        ->and($dia)->not->toHaveKeys(['apertura_editable', 'base_caja']);
    s143Cerrar('2026-11-26', 135000)->assertCreated()->assertJsonPath('apertura', '135000.00');
});

it('S-143: el cierre de un día no altera la apertura del siguiente', function () {
    actuarComo(Rol::Mostrador);
    movimientoCaja('CAJA GRAL', 50000)->assertCreated();
    s143Cerrar('2026-11-26', 500000)->assertCreated(); // sobrante grande: no arrastra

    Carbon::setTestNow('2026-11-27 15:00:00');
    expect(s143Dia('2026-11-27')['apertura']['valor'])->toBe('135000.00')
        ->and(s143Dia('2026-11-27')['efectivo_esperado'])->toBe('135000.00');
});

it('S-143: esperado = base + neto y diferencia = contado − esperado, con todo el cajón contado', function () {
    actuarComo(Rol::Mostrador);
    movimientoCaja('CAJA GRAL', 50000)->assertCreated(); // ingreso externo en efectivo

    expect(s143Dia('2026-11-26'))->toMatchArray(['efectivo_neto_dia' => '50000.00', 'efectivo_esperado' => '185000.00', 'total_ingreso_dia' => '0.00']);

    s143Cerrar('2026-11-26', 185000)->assertCreated()
        ->assertJsonPath('apertura', '135000.00')
        ->assertJsonPath('base', '0.00')
        ->assertJsonPath('efectivo_contado', '185000.00')
        ->assertJsonPath('efectivo_esperado', '185000.00')
        ->assertJsonPath('diferencia', '0.00');
});

it('S-143: sobrante y faltante (también por debajo de la base) salen en la diferencia, sin exigir observación', function () {
    actuarComo(Rol::Mostrador);
    s143Cerrar('2026-11-25', 150000)->assertCreated()->assertJsonPath('diferencia', '15000.00');
    s143Cerrar('2026-11-26', 100000)->assertCreated()->assertJsonPath('diferencia', '-35000.00')->assertJsonPath('observacion', null);
});

it('S-143: el cambio manual de apertura ya no existe (PUT retirada) y una fila vieja se ignora', function () {
    $mostrador = actuarComo(Rol::Mostrador);
    $this->putJson('/api/caja/dias/2026-11-26/apertura', ['valor' => 5000, 'motivo' => 'x'])->assertNotFound();

    // Una apertura manual antigua de un día NO cerrado no cuenta: manda la base.
    AperturaCaja::create(['fecha' => '2026-11-26', 'valor' => 5000, 'motivo' => 'Antigua', 'usuario_id' => $mostrador->id]);
    expect(s143Dia('2026-11-26')['apertura']['valor'])->toBe('135000.00');
    s143Cerrar('2026-11-26', 135000)->assertCreated()->assertJsonPath('apertura', '135000.00')->assertJsonPath('diferencia', '0.00');
    expect(AperturaCaja::count())->toBe(1); // la fila histórica sigue ahí
});

it('S-143: los cierres ya guardados conservan apertura, base y diferencia (nada se reescribe)', function () {
    $mostrador = actuarComo(Rol::Mostrador);
    // Un cierre de S-98: apertura sin base (650.000), base aparte (135.000), contado = todo el cajón.
    DB::table('cierres_caja')->insert([
        'fecha' => '2026-11-25', 'apertura' => 650000, 'base' => 135000, 'efectivo_contado' => 800000,
        'efectivo_esperado' => 650000, 'diferencia' => 15000, 'saldo_anterior' => 650000, 'saldo_acumulado' => 650000,
        'usuario_id' => $mostrador->id, 'cerrado_at' => now(),
    ]);

    $dia = s143Dia('2026-11-25');
    expect($dia['apertura'])->toBe(['valor' => '650000.00', 'origen' => 'cierre'])
        ->and($dia['efectivo_esperado'])->toBe('650000.00')
        ->and($dia['efectivo_en_cajon_esperado'])->toBe('785000.00'); // así se leyó siempre: esperado + su base

    actuarComo(Rol::Admin);
    $fila = collect($this->getJson('/api/caja/meses/2026-11')->assertOk()->json('dias'))->firstWhere('fecha', '2026-11-25');
    expect($fila)->toMatchArray(['apertura' => '650000.00', 'base' => '135000.00', 'efectivo_para_cuadre' => '665000.00', 'diferencia' => '15000.00', 'cerrado' => true])
        ->and($fila)->not->toHaveKey('apertura_origen');
    // Y el día siguiente NO arrastra su contado.
    expect(s143Dia('2026-11-26')['apertura']['valor'])->toBe('135000.00');
});

it('S-143: cambiar la base en Configuración cambia la apertura de los días no cerrados y no toca los cerrados', function () {
    actuarComo(Rol::Mostrador);
    s143Cerrar('2026-11-25', 135000)->assertCreated();

    actuarComo(Rol::Admin);
    $this->putJson('/api/configuracion/base-caja', ['valor' => 200000])->assertOk()->assertJsonPath('valor', '200000.00');

    expect(s143Dia('2026-11-26'))->toMatchArray(['efectivo_esperado' => '200000.00'])
        ->and(s143Dia('2026-11-26')['apertura']['valor'])->toBe('200000.00')
        ->and(s143Dia('2026-11-25')['apertura']['valor'])->toBe('135000.00');
    $cierre = CierreCaja::sole();
    expect($cierre->apertura)->toBe('135000.00')->and($cierre->diferencia)->toBe('0.00');
});

it('S-143: reabrir y volver a cerrar usa la base vigente y recalcula la diferencia', function () {
    actuarComo(Rol::Mostrador);
    $id = s143Cerrar('2026-11-26', 135000)->assertCreated()->json('id');
    actuarComo(Rol::Admin);
    $this->postJson("/api/caja/cierres/{$id}/reaperturas", ['motivo' => 'Recontar'])->assertCreated();

    expect(s143Dia('2026-11-26')['apertura'])->toBe(['valor' => '135000.00', 'origen' => 'base']);
    actuarComo(Rol::Mostrador);
    s143Cerrar('2026-11-26', 185000)->assertCreated()->assertJsonPath('diferencia', '50000.00');
});

it('S-143: el resumen del mes usa la base en los días sin cerrar y lo guardado en los cerrados', function () {
    actuarComo(Rol::Mostrador);
    movimientoCaja('CAJA GRAL', 50000)->assertCreated();
    s143Cerrar('2026-11-26', 185000)->assertCreated();
    Carbon::setTestNow('2026-11-27 15:00:00');
    actuarComo(Rol::Admin);

    $mes = $this->getJson('/api/caja/meses/2026-11')->assertOk()->json();
    $cerrado = collect($mes['dias'])->firstWhere('fecha', '2026-11-26');
    $abierto = collect($mes['dias'])->firstWhere('fecha', '2026-11-27');
    expect($cerrado)->toMatchArray(['apertura' => '135000.00', 'efectivo_esperado' => '185000.00', 'diferencia' => '0.00', 'base' => '0.00'])
        ->and($abierto)->toMatchArray(['apertura' => '135000.00', 'efectivo_esperado' => '135000.00', 'cerrado' => false, 'base' => null, 'diferencia' => null])
        ->and($mes['totales']['efectivo_neto_dia'])->toBe('50000.00');
});

it('S-143: solo el admin cambia la base y queda auditada; el mostrador la lee', function () {
    $admin = actuarComo(Rol::Admin);
    $this->getJson('/api/configuracion/base-caja')->assertOk()->assertJsonPath('valor', '135000.00');
    $this->putJson('/api/configuracion/base-caja', ['valor' => 150000])->assertOk();
    $this->putJson('/api/configuracion/base-caja', ['valor' => -1])->assertUnprocessable();

    $id = Configuracion::where('clave', Configuracion::BASE_CAJA)->value('id');
    $this->assertDatabaseHas('auditoria', ['tabla' => 'configuraciones', 'registro_id' => $id, 'campo' => 'valor', 'valor_anterior' => '135000', 'valor_nuevo' => '150000', 'usuario_id' => $admin->id]);

    actuarComo(Rol::Mostrador);
    $this->getJson('/api/configuracion/base-caja')->assertOk()->assertJsonPath('valor', '150000.00');
    $this->putJson('/api/configuracion/base-caja', ['valor' => 1])->assertForbidden();
    actuarComo(Rol::Logistica);
    $this->getJson('/api/configuracion/base-caja')->assertForbidden();
});

it('S-143: el aviso de un gasto o préstamo compara el esperado contra 0 (la base ya está dentro) y no bloquea', function () {
    actuarComo(Rol::Mostrador);
    $gasto = DB::table('categorias_caja')->where('grupo', 'vario')->where('activa', true)->value('nombre');

    movimientoCaja($gasto, 100000)->assertCreated()->assertJsonPath('aviso_base', false); // esperado 35.000
    movimientoCaja($gasto, 40000)->assertCreated()->assertJsonPath('aviso_base', true);    // esperado −5.000
    expect(s143Dia('2026-11-26'))->toMatchArray(['efectivo_esperado' => '-5000.00', 'efectivo_en_cajon_esperado' => '-5000.00']);

    actuarComo(Rol::Admin);
    $id = $this->postJson('/api/empleados', ['nombre' => 'Jhon'])->assertCreated()->json('id');
    actuarComo(Rol::Mostrador);
    $this->postJson("/api/empleados/{$id}/prestamos", ['valor' => 10000])->assertCreated()->assertJsonPath('aviso_base', true);
    expect(Empleado::find($id))->not->toBeNull();
});

it('S-143 / S-157: permisos (mostrador cierra y registra, admin consulta, cierra (S-157) y reabre, logística 403)', function () {
    actuarComo(Rol::Logistica);
    $this->getJson('/api/caja/dias/2026-11-26')->assertForbidden();
    $this->postJson('/api/caja/cierres', ['fecha' => '2026-11-26', 'efectivo_contado' => 0])->assertForbidden();

    actuarComo(Rol::Admin);
    $this->getJson('/api/caja/dias/2026-11-26')->assertOk();

    actuarComo(Rol::Mostrador);
    $id = s143Cerrar('2026-11-26', 135000)->assertCreated()->json('id');
    $this->postJson("/api/caja/cierres/{$id}/reaperturas", ['motivo' => 'No puede'])->assertForbidden();
    // S-157: el admin reabre y también puede volver a cerrar (queda su usuario).
    $admin = actuarComo(Rol::Admin);
    $this->postJson("/api/caja/cierres/{$id}/reaperturas", ['motivo' => 'Corregir el conteo'])->assertCreated();
    s143Cerrar('2026-11-26', 135000)->assertCreated()->assertJsonPath('usuario.id', $admin->id);
});

it('S-143: la alerta de días sin cerrar no cuenta una apertura vieja como movimiento (S-122)', function () {
    $mostrador = actuarComo(Rol::Mostrador);
    s143Cerrar('2026-11-20', 135000)->assertCreated();
    AperturaCaja::create(['fecha' => '2026-11-24', 'valor' => 5000, 'motivo' => 'Antigua', 'usuario_id' => $mostrador->id]);

    $this->getJson('/api/caja/dias-pendientes')->assertOk()->assertJsonCount(0, 'data');
    movimientoCaja('CAJA GRAL', 1000, null, ['fecha' => '2026-11-24'])->assertCreated();
    $this->getJson('/api/caja/dias-pendientes')->assertOk()->assertJsonPath('data.0.fecha', '2026-11-24');
});
