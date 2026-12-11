<?php

use App\Enums\Rol;
use App\Models\Auditoria;
use App\Models\CategoriaCaja;
use App\Models\MovimientoCaja;
use App\Support\RangoFechas;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

beforeEach(fn () => sembrarDemo());

/** RF-25 / RF-26 (S-160, provisional): «Devolución a cliente» sale; «SERVICIO DE TORNO» en mayúsculas; los otro_ingreso viejos siguen vivos. */
function s160Migracion(string $archivo): void
{
    /** @var Migration $m */
    $m = require database_path("migrations/{$archivo}.php");
    $m->up();
}

function s160Sembrar(string $nombre, string $grupo = 'vario', bool $activa = true): CategoriaCaja
{
    return CategoriaCaja::create(['nombre' => $nombre, 'grupo' => $grupo, 'activa' => $activa]);
}

it('RF-25 / S-160: sin movimientos, «Devolución a cliente» se borra, queda auditada y «DEVOLUCION» sigue', function () {
    $vieja = s160Sembrar('Devolución a cliente');
    expect(CategoriaCaja::where('nombre', 'DEVOLUCION')->where('activa', true)->exists())->toBeTrue();

    s160Migracion('2026_12_24_000400_retirar_categoria_devolucion_a_cliente');

    expect(CategoriaCaja::find($vieja->id))->toBeNull()
        ->and(Auditoria::where('tabla', 'categorias_caja')->where('registro_id', $vieja->id)->where('campo', '*')->whereNull('valor_nuevo')->exists())->toBeTrue()
        ->and(CategoriaCaja::where('nombre', 'DEVOLUCION')->exists())->toBeTrue();

    s160Migracion('2026_12_24_000400_retirar_categoria_devolucion_a_cliente'); // idempotente
    expect(CategoriaCaja::where('nombre', 'Devolución a cliente')->count())->toBe(0);
});

it('RF-25 / S-160: con movimientos NO se borra: se desactiva y el movimiento viejo sigue mostrando su categoría', function () {
    actuarComo(Rol::Mostrador);
    $vieja = s160Sembrar('Devolución a cliente');
    movimientoCaja('Devolución a cliente', 5000)->assertCreated();

    s160Migracion('2026_12_24_000400_retirar_categoria_devolucion_a_cliente');

    $vieja->refresh();
    expect($vieja->activa)->toBeFalse()
        ->and(MovimientoCaja::where('categoria_caja_id', $vieja->id)->count())->toBe(1)
        ->and(Auditoria::where('tabla', 'categorias_caja')->where('registro_id', $vieja->id)->where('campo', 'activa')->exists())->toBeTrue();

    $lista = collect($this->getJson('/api/caja/movimientos?desde='.RangoFechas::hoy().'&hasta='.RangoFechas::hoy())->json('data') ?? []);
    expect($lista->pluck('categoria.nombre')->filter()->all())->toContain('Devolución a cliente');
});

it('RF-25 / S-160: si no hay una categoría activa «Devolución» que la cubra, no cambia nada', function () {
    CategoriaCaja::where('nombre', 'DEVOLUCION')->update(['activa' => false]);
    $vieja = s160Sembrar('Devolución a cliente');

    s160Migracion('2026_12_24_000400_retirar_categoria_devolucion_a_cliente');

    expect(CategoriaCaja::find($vieja->id)?->activa)->toBeTrue();
});

it('RF-25 / S-160: el listado de categorías que ofrecen los formularios no trae «Devolución a cliente» e incluye «DEVOLUCION»', function () {
    actuarComo(Rol::Mostrador);
    $nombres = collect($this->getJson('/api/caja/categorias')->assertOk()->json('data'))->where('activa', true)->pluck('nombre');
    expect($nombres)->toContain('DEVOLUCION')->not->toContain('Devolución a cliente');
});

it('RF-25 / S-160: «Servicio de torno» pasa a «SERVICIO DE TORNO» con auditoría por campo, una sola vez', function () {
    $torno = CategoriaCaja::where('nombre', 'SERVICIO DE TORNO')->firstOrFail();
    DB::table('categorias_caja')->where('id', $torno->id)->update(['nombre' => 'Servicio de torno']);

    s160Migracion('2026_12_24_000500_servicio_de_torno_en_mayusculas');

    expect(DB::table('categorias_caja')->where('id', $torno->id)->value('nombre'))->toBe('SERVICIO DE TORNO')
        ->and(Auditoria::where('tabla', 'categorias_caja')->where('registro_id', $torno->id)->where('campo', 'nombre')
            ->where('valor_anterior', 'Servicio de torno')->where('valor_nuevo', 'SERVICIO DE TORNO')->count())->toBe(1);

    s160Migracion('2026_12_24_000500_servicio_de_torno_en_mayusculas'); // idempotente: sin una segunda auditoría
    expect(Auditoria::where('tabla', 'categorias_caja')->where('registro_id', $torno->id)->where('campo', 'nombre')->count())->toBe(1);
});

it('RF-26 / S-160: un movimiento otro_ingreso existente sigue consultable y se anula con motivo', function () {
    actuarComo(Rol::Mostrador);
    $id = movimientoCaja('SERVICIO DE TORNO', 45000)->assertCreated()->json('id');

    $this->getJson('/api/caja/dias/'.RangoFechas::hoy())->assertOk();
    $this->postJson("/api/caja/movimientos/{$id}/anulaciones", ['motivo' => 'Error de digitación'])->assertSuccessful();
});

it('RF-25: con el cuadre por registro un gasto en efectivo mayor que todo lo previo se registra y no avisa; el modo anterior conserva el aviso', function () {
    Illuminate\Support\Carbon::setTestNow('2026-12-10 15:00:00');
    actuarComo(Rol::Admin);
    $this->putJson('/api/configuracion/cuadre-por-registro', ['desde' => '2026-12-10'])->assertOk();
    actuarComo(Rol::Mostrador);
    $gasto = DB::table('categorias_caja')->where('grupo', 'vario')->where('activa', true)->value('nombre');

    // Modo nuevo: sin cajón conocido, ni siquiera un gasto de 5 millones bloquea ni avisa.
    movimientoCaja($gasto, 700000)->assertCreated()->assertJsonPath('aviso_base', false);
    movimientoCaja($gasto, 5000000)->assertCreated()->assertJsonPath('aviso_base', false);

    // Modo anterior (día antes de la vigencia): el aviso informativo sigue como antes.
    $r = movimientoCaja($gasto, 700000, null, ['fecha' => '2026-12-09'])->assertCreated();
    expect($r->json('aviso_base'))->toBeTrue();
});

it('RF-25 / S-161: «SERVICIO DE TORNO» es categoría de gasto (grupo vario), corre dos veces sin duplicar y el desplegable no trae «Devolución a cliente»', function () {
    actuarComo(Rol::Mostrador);
    s160Sembrar('Devolución a cliente');
    s160Migracion('2026_12_24_000400_retirar_categoria_devolucion_a_cliente');
    s160Migracion('2026_12_24_000600_servicio_de_torno_gasto');
    s160Migracion('2026_12_24_000600_servicio_de_torno_gasto'); // idempotente

    expect(CategoriaCaja::where('nombre', 'SERVICIO DE TORNO')->where('grupo', 'vario')->count())->toBe(1);
    $gasto = collect($this->getJson('/api/caja/categorias')->json('data'))->where('grupo', 'vario')->pluck('nombre')->all();
    expect($gasto)->toContain('DEVOLUCION', 'SERVICIO DE TORNO', 'COMISION')->not->toContain('Devolución a cliente');
    // Los de otros tipos no la reciben.
    expect(CategoriaCaja::where('nombre', 'SERVICIO DE TORNO')->whereIn('grupo', ['fijo', 'financiero'])->exists())->toBeFalse();
});

it('RF-25 / S-161: una «Servicio de torno» inactiva del grupo gasto se reactiva y queda en mayúsculas, sin duplicar', function () {
    // Las migraciones de la base de pruebas ya la crearon en el grupo gasto: se deja como «Servicio de Torno» inactiva.
    $vieja = CategoriaCaja::where('nombre', 'SERVICIO DE TORNO')->where('grupo', 'vario')->firstOrFail();
    DB::table('categorias_caja')->where('id', $vieja->id)->update(['nombre' => 'Servicio de Torno', 'activa' => false]);
    s160Migracion('2026_12_24_000600_servicio_de_torno_gasto');

    $vieja->refresh();
    expect($vieja->nombre)->toBe('SERVICIO DE TORNO')->and($vieja->activa)->toBeTrue()
        ->and(CategoriaCaja::where('grupo', 'vario')->whereRaw('LOWER(nombre) = ?', ['servicio de torno'])->count())->toBe(1);
});
