<?php

use App\Enums\Rol;
use App\Enums\TipoActividad;
use App\Exceptions\RegistroInmutableException;
use App\Models\Actividad;
use App\Models\Auditoria;
use App\Models\Cliente;
use App\Models\Referencia;
use App\Models\Unidad;
use App\Models\User;
use App\Models\Venta;
use App\Services\IngresoService;
use App\Services\RegistroActividad;
use App\Services\VentaService;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/*
 * S-180 (provisional; RF-11, regla 21): historial de actividad del administrador en la campana. Una operación = un
 * evento, escrito en la misma transacción; solo el admin lo consulta; lo propio aparece pero no cuenta como «sin ver».
 */

beforeEach(function () {
    Carbon::setTestNow('2026-12-10 15:00:00'); // 10:00 en Bogotá
    sembrarDemo();
});

afterEach(fn () => Carbon::setTestNow());

/** Id del último evento (0 si no hay): los eventos de la preparación quedan por debajo. */
function s166Marca(): int
{
    return (int) Actividad::max('id');
}

/** @return Collection<int, Actividad> eventos posteriores a la marca, del más viejo al más nuevo. */
function s166Despues(int $marca): Collection
{
    return Actividad::query()->where('id', '>', $marca)->orderBy('id')->get();
}

/** Tres ventas a crédito cerradas de un cliente (300.000, 400.000 y 500.000). @return array{0: Cliente, 1: list<int>} */
function s166Facturas(): array
{
    $cliente = Cliente::factory()->create(['nombre' => 'TALLER EL CÓNDOR']);
    $ventas = [];
    foreach ([300000, 400000, 500000] as $precio) {
        [$ventas[]] = ventaCredito($cliente, [$precio]);
    }

    return [$cliente, $ventas];
}

/* ───────────── Criterio 1: un evento por operación, con sus datos ───────────── */

it('S-180: cerrar una venta de contado deja un solo evento de venta, del mostrador y con el total', function () {
    referencia('RN-4410')->update(['precio_venta' => 225000]);
    $mostrador = actuarComo(Rol::Mostrador);
    $ventaId = abrirVenta();
    foreach ([1, 2] as $_) {
        $this->postJson("/api/ventas/{$ventaId}/escanear", ['codigo_barras' => unidadDe('RN-4410')->codigo_barras, 'metodo_captura' => 'escaneado'])->assertCreated();
    }
    $marca = s166Marca();

    cerrarVenta($ventaId)->assertOk();

    $eventos = s166Despues($marca);
    expect($eventos)->toHaveCount(1);
    $e = $eventos->first();
    expect($e->tipo)->toBe(TipoActividad::Venta)
        ->and($e->accion)->toBe('cerro')
        ->and($e->usuario_id)->toBe($mostrador->id)
        ->and($e->tabla)->toBe('ventas')
        ->and($e->registro_id)->toBe($ventaId)
        ->and($e->importante)->toBeFalse()
        ->and($e->resumen)->toBe("cerró la venta de contado #{$ventaId} por $ 450.000")
        ->and($e->detalle)->toBe('2 productos');
});

it('S-180: anular un recibo de abono deja un solo evento importante con el cliente, el valor y el motivo', function () {
    [$cliente, $ventas] = s166Facturas();
    actuarComo(Rol::Mostrador);
    $reciboId = $this->postJson("/api/clientes/{$cliente->id}/recibos", [
        'valor' => 200000, 'cuenta_pago_id' => cuentaEfectivo()->id, 'aplicaciones' => [['venta_id' => $ventas[0], 'valor' => 200000]],
    ])->assertCreated()->json('recibo.id');
    $admin = actuarComo(Rol::Admin);
    $marca = s166Marca();

    $this->postJson("/api/recibos/{$reciboId}/anulaciones", ['motivo' => 'valor errado'])->assertCreated();

    $eventos = s166Despues($marca);
    expect($eventos)->toHaveCount(1);
    $e = $eventos->first();
    expect($e->tipo)->toBe(TipoActividad::Cartera)
        ->and($e->accion)->toBe('anulo')
        ->and($e->usuario_id)->toBe($admin->id)
        ->and($e->tabla)->toBe('clientes')
        ->and($e->registro_id)->toBe($cliente->id)
        ->and($e->importante)->toBeTrue()
        ->and($e->resumen)->toBe("anuló el recibo #{$reciboId} de TALLER EL CÓNDOR por $ 200.000. Motivo: valor errado");
});

it('S-180: registrar un pago a proveedor deja un solo evento de proveedores con el documento y la cuenta', function () {
    $ref = referencia('RN-4410');
    $ingreso = compra($ref, 2, 50000, ['numero_documento' => 'FAC-77', 'tipo' => 'factura', ...aCredito()]);
    $contable = actuarComo(Rol::Contable);
    $marca = s166Marca();

    pagar($ref->proveedor_id, 40000, ['ingreso_id' => $ingreso->id])->assertCreated();

    $eventos = s166Despues($marca);
    expect($eventos)->toHaveCount(1);
    $e = $eventos->first();
    $proveedor = $ref->proveedor()->value('nombre');
    expect($e->tipo)->toBe(TipoActividad::Proveedores)
        ->and($e->accion)->toBe('registro')
        ->and($e->usuario_id)->toBe($contable->id)
        ->and($e->tabla)->toBe('proveedores')
        ->and($e->registro_id)->toBe($ref->proveedor_id)
        ->and($e->importante)->toBeFalse()
        ->and($e->resumen)->toBe("registró un pago a {$proveedor} por $ 40.000 (factura FAC-77) desde Efectivo");
});

it('S-180: confirmar una compra deja un solo evento (el borrador y sus líneas no dejan ninguno)', function () {
    $ref = referencia('RN-4410');
    $logistica = actuarComo(Rol::Logistica);
    $marca = s166Marca();
    $servicio = app(IngresoService::class);
    $ingreso = $servicio->crearBorrador(['proveedor_id' => $ref->proveedor_id, 'numero_documento' => 'REM-55', 'fecha' => '2026-12-10'], $logistica);
    $servicio->agregarItem($ingreso, ['referencia_id' => $ref->id, 'cantidad' => 3, 'costo_unitario' => 10000, 'iva_porcentaje' => 0]);
    $this->patchJson("/api/ingresos/{$ingreso->id}", ['numero_documento' => 'REM-55'])->assertOk();
    expect(s166Despues($marca))->toHaveCount(0);

    $this->postJson("/api/ingresos/{$ingreso->id}/confirmar")->assertOk();

    $eventos = s166Despues($marca);
    expect($eventos)->toHaveCount(1);
    $e = $eventos->first();
    $proveedor = $ref->proveedor()->value('nombre');
    expect($e->tipo)->toBe(TipoActividad::Compras)
        ->and($e->accion)->toBe('confirmo')
        ->and($e->usuario_id)->toBe($logistica->id)
        ->and($e->tabla)->toBe('ingresos')
        ->and($e->registro_id)->toBe($ingreso->id)
        ->and($e->importante)->toBeFalse()
        ->and($e->resumen)->toBe("confirmó la remisión REM-55 de {$proveedor} por $ 30.000")
        ->and($e->detalle)->toBe('3 unidades · De contado');
});

it('S-180: cerrar la caja y reabrirla dejan un evento cada uno; la reapertura es importante', function () {
    $mostrador = actuarComo(Rol::Mostrador);
    $marca = s166Marca();

    $cierreId = $this->postJson('/api/caja/cierres', ['fecha' => '2026-12-10', 'efectivo_contado' => 135000])->assertCreated()->json('id');

    $cierre = s166Despues($marca);
    expect($cierre)->toHaveCount(1);
    expect($cierre->first()->only(['accion', 'usuario_id', 'tabla', 'registro_id', 'importante']))
        ->toBe(['accion' => 'cerro', 'usuario_id' => $mostrador->id, 'tabla' => 'cierres_caja', 'registro_id' => $cierreId, 'importante' => false])
        ->and($cierre->first()->tipo)->toBe(TipoActividad::Caja)
        ->and($cierre->first()->resumen)->toStartWith('cerró la caja del 10/12/2026: contó $ 135.000');

    $admin = actuarComo(Rol::Admin);
    $marca = s166Marca();
    $this->postJson("/api/caja/cierres/{$cierreId}/reaperturas", ['motivo' => 'Recontar el cajón'])->assertCreated();

    $reapertura = s166Despues($marca);
    expect($reapertura)->toHaveCount(1);
    expect($reapertura->first()->only(['accion', 'usuario_id', 'tabla', 'registro_id', 'importante', 'resumen']))->toBe([
        'accion' => 'reabrio', 'usuario_id' => $admin->id, 'tabla' => 'cierres_caja', 'registro_id' => $cierreId, 'importante' => true,
        'resumen' => 'reabrió la caja del 10/12/2026. Motivo: Recontar el cajón',
    ]);
});

it('S-180: cambiar el precio de venta de una referencia deja un evento importante con el antes y el después', function () {
    $ref = referencia('RN-4410');
    $ref->update(['precio_venta' => 85000, 'descripcion' => 'REGULADOR MAZDA 3']);
    $logistica = actuarComo(Rol::Logistica);
    $marca = s166Marca();

    $this->patchJson("/api/referencias/{$ref->id}", ['precio_venta' => 90000])->assertOk();

    $eventos = s166Despues($marca);
    expect($eventos)->toHaveCount(1);
    $e = $eventos->first();
    expect($e->tipo)->toBe(TipoActividad::Inventario)
        ->and($e->accion)->toBe('cambio_precio')
        ->and($e->usuario_id)->toBe($logistica->id)
        ->and($e->tabla)->toBe('referencias')
        ->and($e->registro_id)->toBe($ref->id)
        ->and($e->importante)->toBeTrue()
        ->and($e->resumen)->toBe('cambió el precio de venta de REGULADOR MAZDA 3 (RN-4410) de $ 85.000 a $ 90.000')
        ->and($e->detalle)->toBe('Precio de venta: $ 85.000 → $ 90.000');
});

/* ───────────── Criterio 2: operaciones de varias filas = un evento; escanear no deja eventos ───────────── */

it('S-180: escanear no deja eventos y «Quitar todas» deja uno solo con todas las unidades', function () {
    ingresar(referencia('RN-4410'), 3);
    referencia('RN-4410')->update(['precio_venta' => 50000]);
    $mostrador = actuarComo(Rol::Mostrador);
    $marca = s166Marca();

    $ventaId = abrirVenta();
    $items = [];
    foreach ([1, 2, 3] as $_) {
        $items[] = $this->postJson("/api/ventas/{$ventaId}/escanear", ['codigo_barras' => unidadDe('RN-4410')->codigo_barras, 'metodo_captura' => 'escaneado'])->assertCreated()->json('venta_item_id');
    }
    expect(s166Despues($marca))->toHaveCount(0);

    $this->postJson("/api/ventas/{$ventaId}/quitar-items", ['venta_item_ids' => $items])->assertOk();

    $eventos = s166Despues($marca);
    expect($eventos)->toHaveCount(1);
    expect($eventos->first()->only(['accion', 'usuario_id', 'tabla', 'registro_id', 'importante', 'resumen']))->toBe([
        'accion' => 'quito', 'usuario_id' => $mostrador->id, 'tabla' => 'ventas', 'registro_id' => $ventaId, 'importante' => true,
        'resumen' => "quitó 3 productos de la venta abierta #{$ventaId} por $ 150.000 (corrección de captura)",
    ])->and($eventos->first()->tipo)->toBe(TipoActividad::Devolucion);
});

it('S-180: un recibo repartido en 3 facturas deja un solo evento', function () {
    [$cliente, $ventas] = s166Facturas();
    $mostrador = actuarComo(Rol::Mostrador);
    $marca = s166Marca();

    $reciboId = $this->postJson("/api/clientes/{$cliente->id}/recibos", [
        'valor' => 1300000, 'cuenta_pago_id' => cuentaEfectivo()->id,
        'aplicaciones' => [['venta_id' => $ventas[0], 'valor' => 300000], ['venta_id' => $ventas[1], 'valor' => 400000], ['venta_id' => $ventas[2], 'valor' => 500000]],
    ])->assertCreated()->json('recibo.id');

    $eventos = s166Despues($marca);
    expect($eventos)->toHaveCount(1);
    expect($eventos->first()->only(['accion', 'usuario_id', 'tabla', 'registro_id', 'importante', 'resumen']))->toBe([
        'accion' => 'registro', 'usuario_id' => $mostrador->id, 'tabla' => 'clientes', 'registro_id' => $cliente->id, 'importante' => false,
        'resumen' => "registró el recibo #{$reciboId} de TALLER EL CÓNDOR por $ 1.300.000 en Efectivo, aplicado a 3 facturas o remisiones; quedan $ 100.000 de saldo a favor",
    ]);
});

it('S-180: descartar varias ventas vacías es un solo evento; el automático queda sin usuario (sistema)', function () {
    $mostrador = User::factory()->rol(Rol::Mostrador)->create();
    $servicio = app(VentaService::class);
    $a = $servicio->abrir($mostrador)->id;
    $b = $servicio->abrir($mostrador)->id;
    Carbon::setTestNow('2026-12-11 15:00:00');
    $marca = s166Marca();

    expect($servicio->descartarVacias($mostrador))->toBe(2);

    $eventos = s166Despues($marca);
    expect($eventos)->toHaveCount(1)
        ->and($eventos->first()->usuario_id)->toBeNull()
        ->and($eventos->first()->accion)->toBe('descarto')
        ->and($eventos->first()->resumen)->toBe("descartó 2 ventas abiertas sin productos (#{$a}, #{$b})");
});

/* ───────────── Criterio 3: si la operación se deshace, no queda evento ───────────── */

it('S-180: si la transacción de la operación se deshace, su evento también', function () {
    referencia('RN-4410')->update(['precio_venta' => 50000]);
    $mostrador = actuarComo(Rol::Mostrador);
    $ventaId = abrirVenta();
    $this->postJson("/api/ventas/{$ventaId}/escanear", ['codigo_barras' => unidadDe('RN-4410')->codigo_barras, 'metodo_captura' => 'escaneado'])->assertCreated();
    $marca = s166Marca();

    try {
        DB::transaction(function () use ($ventaId, $marca) {
            app(VentaService::class)->cerrar(Venta::findOrFail($ventaId), pagosExactos($ventaId));
            expect(s166Despues($marca))->toHaveCount(1); // escrito dentro de la transacción de la operación
            throw new RuntimeException('falla después de cerrar');
        });
    } catch (RuntimeException) {
    }

    expect(s166Despues($marca))->toHaveCount(0)
        ->and(Venta::find($ventaId)->estaAbierta())->toBeTrue();
});

it('S-180: una operación rechazada con 422 no deja evento (anular dos veces el mismo recibo)', function () {
    [$cliente, $ventas] = s166Facturas();
    actuarComo(Rol::Mostrador);
    $reciboId = $this->postJson("/api/clientes/{$cliente->id}/recibos", [
        'valor' => 100000, 'cuenta_pago_id' => cuentaEfectivo()->id, 'aplicaciones' => [['venta_id' => $ventas[0], 'valor' => 100000]],
    ])->assertCreated()->json('recibo.id');
    actuarComo(Rol::Admin);
    $this->postJson("/api/recibos/{$reciboId}/anulaciones", ['motivo' => 'primera'])->assertCreated();
    $marca = s166Marca();

    $this->postJson("/api/recibos/{$reciboId}/anulaciones", ['motivo' => 'segunda'])->assertUnprocessable();
    $this->postJson('/api/caja/cierres', ['fecha' => '2026-12-11', 'efectivo_contado' => 0])->assertUnprocessable(); // día futuro

    expect(s166Despues($marca))->toHaveCount(0);
});

/* ───────────── Criterio 4: sin ver, solo de otros; «visto hasta» solo avanza y no deja rastro ───────────── */

it('S-180: «sin ver» cuenta solo lo de otros (y del sistema) posterior a lo visto; marcar visto nunca retrocede ni audita', function () {
    $admin = User::factory()->rol(Rol::Admin)->create();
    $otro = User::factory()->rol(Rol::Mostrador)->create();
    $registro = app(RegistroActividad::class);
    $propio = $registro->registrar(TipoActividad::Catalogo, 'edito', 'editó algo', 'clientes', 1, usuarioId: $admin->id);
    $ajeno1 = $registro->registrar(TipoActividad::Venta, 'cerro', 'cerró algo', 'ventas', 1, usuarioId: $otro->id);
    $sistema = $registro->registrar(TipoActividad::Venta, 'descarto', 'descartó algo', 'ventas', 2, usuarioId: null);
    $ajeno2 = $registro->registrar(TipoActividad::Caja, 'registro', 'registró algo', 'movimientos_caja', 3, usuarioId: $otro->id);
    DB::table('users')->where('id', $admin->id)->update(['actividad_vista_id' => $propio->id - 1]);
    $this->actingAs($admin);
    $actividad = Actividad::count();
    $auditoria = Auditoria::count();
    $editadoEn = DB::table('users')->where('id', $admin->id)->value('updated_at');

    $this->getJson('/api/actividad/resumen')->assertOk()->assertExactJson(['sin_ver' => 3, 'ultimo_id' => $ajeno2->id]);

    $this->postJson('/api/actividad/vista', ['hasta_id' => $sistema->id])->assertNoContent();
    $this->getJson('/api/actividad/resumen')->assertOk()->assertJsonPath('sin_ver', 1);

    // Nunca retrocede.
    $this->postJson('/api/actividad/vista', ['hasta_id' => $ajeno1->id])->assertNoContent();
    expect((int) DB::table('users')->where('id', $admin->id)->value('actividad_vista_id'))->toBe($sistema->id);
    $this->getJson('/api/actividad/resumen')->assertJsonPath('sin_ver', 1);

    $this->getJson('/api/actividad')->assertOk()->assertJsonPath('sin_ver', 1)->assertJsonPath('vista_hasta', $sistema->id);

    expect(Actividad::count())->toBe($actividad)
        ->and(Auditoria::count())->toBe($auditoria)
        ->and(DB::table('users')->where('id', $admin->id)->value('updated_at'))->toBe($editadoEn);
});

it('S-180: «sin ver» se cuenta hasta 100 (la campana muestra «99+»)', function () {
    $admin = User::factory()->rol(Rol::Admin)->create();
    $otro = User::factory()->rol(Rol::Mostrador)->create();
    $registro = app(RegistroActividad::class);
    foreach (range(1, 105) as $i) {
        $registro->registrar(TipoActividad::Venta, 'cerro', "cerró la venta #{$i}", 'ventas', $i, usuarioId: $otro->id);
    }
    $this->actingAs($admin);

    $this->getJson('/api/actividad/resumen')->assertOk()->assertJsonPath('sin_ver', 100);
    $this->getJson('/api/actividad')->assertOk()->assertJsonPath('sin_ver', 100);
});

it('S-180: marcar visto exige un evento existente (mensaje en español)', function () {
    actuarComo(Rol::Admin);

    $this->postJson('/api/actividad/vista', [])->assertUnprocessable()->assertJsonValidationErrors('hasta_id');
    $r = $this->postJson('/api/actividad/vista', ['hasta_id' => 999999])->assertUnprocessable();
    expect($r->json('errors.hasta_id.0'))->toBe('Elija una opción válida en «último evento visto».');
});

/* ───────────── Criterio 5: cursor, filtros y sin N+1 ───────────── */

it('S-180: el historial pagina por cursor sin repetir ni saltar eventos, aunque entren nuevos', function () {
    actuarComo(Rol::Admin);
    $registro = app(RegistroActividad::class);
    Actividad::query()->toBase()->delete(); // la preparación no cuenta (borrado directo en la prueba)
    $ids = [];
    for ($i = 1; $i <= 25; $i++) {
        $ids[] = $registro->registrar(TipoActividad::Venta, 'cerro', "evento {$i}", 'ventas', $i, usuarioId: null)->id;
    }

    $p1 = $this->getJson('/api/actividad?por_pagina=10')->assertOk();
    expect($p1->json('data'))->toHaveCount(10)->and($p1->json('siguiente'))->toBe($ids[15]);
    $registro->registrar(TipoActividad::Venta, 'cerro', 'llegó en medio', 'ventas', 99, usuarioId: null);
    $p2 = $this->getJson('/api/actividad?por_pagina=10&antes_de='.$p1->json('siguiente'))->assertOk();
    $p3 = $this->getJson('/api/actividad?por_pagina=10&antes_de='.$p2->json('siguiente'))->assertOk();

    expect($p3->json('data'))->toHaveCount(5)->and($p3->json('siguiente'))->toBeNull();
    $vistos = [...array_column($p1->json('data'), 'id'), ...array_column($p2->json('data'), 'id'), ...array_column($p3->json('data'), 'id')];
    expect($vistos)->toBe(array_reverse($ids));
    expect($p1->json('data.0'))->toHaveKeys(['id', 'creado_en', 'usuario', 'tipo', 'accion', 'resumen', 'detalle', 'tabla', 'registro_id', 'importante']);
});

it('S-180: el historial filtra por usuario, tipo, fechas e importantes', function () {
    actuarComo(Rol::Admin);
    $registro = app(RegistroActividad::class);
    Actividad::query()->toBase()->delete();
    $ana = User::factory()->rol(Rol::Mostrador)->create();
    $luis = User::factory()->rol(Rol::Logistica)->create();
    Carbon::setTestNow('2026-12-01 15:00:00');
    $a = $registro->registrar(TipoActividad::Venta, 'cerro', 'a', 'ventas', 1, usuarioId: $ana->id)->id;
    Carbon::setTestNow('2026-12-05 15:00:00');
    $b = $registro->registrar(TipoActividad::Compras, 'confirmo', 'b', 'ingresos', 1, importante: false, usuarioId: $luis->id)->id;
    $c = $registro->registrar(TipoActividad::Venta, 'anulo', 'c', 'ventas', 2, importante: true, usuarioId: $ana->id)->id;
    Carbon::setTestNow('2026-12-10 04:00:00'); // 9 p. m. del 9 en Bogotá
    $d = $registro->registrar(TipoActividad::Caja, 'reabrio', 'd', 'cierres_caja', 1, importante: true, usuarioId: $luis->id)->id;
    $ids = fn (string $q) => array_column($this->getJson('/api/actividad?'.$q)->assertOk()->json('data'), 'id');

    expect($ids("usuario_id={$ana->id}"))->toBe([$c, $a])
        ->and($ids('tipo=venta'))->toBe([$c, $a])
        ->and($ids('desde=2026-12-05&hasta=2026-12-09'))->toBe([$d, $c, $b])
        ->and($ids('hasta=2026-12-04'))->toBe([$a])
        ->and($ids('solo_importantes=1'))->toBe([$d, $c])
        ->and($ids("solo_importantes=1&usuario_id={$luis->id}"))->toBe([$d]);
    $this->getJson('/api/actividad?tipo=otra')->assertUnprocessable()->assertJsonValidationErrors('tipo');
    $this->getJson('/api/actividad?por_pagina=51')->assertUnprocessable()->assertJsonValidationErrors('por_pagina');
});

it('S-180: el historial no hace N+1: las consultas no crecen con los eventos ni con los usuarios', function () {
    actuarComo(Rol::Admin);
    $registro = app(RegistroActividad::class);
    $usuarios = User::factory()->count(6)->rol(Rol::Mostrador)->create();
    for ($i = 0; $i < 40; $i++) {
        $registro->registrar(TipoActividad::Venta, 'cerro', "e{$i}", 'ventas', $i, usuarioId: $usuarios[$i % 6]->id);
    }
    $consultas = function (string $url) {
        DB::flushQueryLog();
        DB::enableQueryLog();
        $this->getJson($url)->assertOk();
        $n = count(DB::getQueryLog());
        DB::disableQueryLog();

        return $n;
    };

    expect($consultas('/api/actividad?por_pagina=40'))->toBe($consultas('/api/actividad?por_pagina=2'));
});

/* ───────────── Criterio 6: solo el admin; inmutables ───────────── */

it('S-180: mostrador y logística reciben 403 en los tres endpoints (el contable, solo los recaudos SAS: S-185); sin sesión, 401', function (Rol $rol) {
    $evento = app(RegistroActividad::class)->registrar(TipoActividad::Venta, 'cerro', 'x', 'ventas', 1, usuarioId: null);
    actuarComo($rol);

    $this->getJson('/api/actividad')->assertForbidden();
    $this->getJson('/api/actividad/resumen')->assertForbidden();
    $this->postJson('/api/actividad/vista', ['hasta_id' => $evento->id])->assertForbidden();
})->with([Rol::Mostrador, Rol::Logistica]);

it('S-180: sin sesión los tres endpoints responden 401', function () {
    $this->getJson('/api/actividad')->assertUnauthorized();
    $this->getJson('/api/actividad/resumen')->assertUnauthorized();
    $this->postJson('/api/actividad/vista', ['hasta_id' => 1])->assertUnauthorized();
});

it('S-180: un evento no se edita ni se borra', function () {
    $evento = app(RegistroActividad::class)->registrar(TipoActividad::Venta, 'cerro', 'x', 'ventas', 1, usuarioId: null);

    expect(fn () => $evento->update(['resumen' => 'otro']))->toThrow(RegistroInmutableException::class)
        ->and(fn () => $evento->delete())->toThrow(RegistroInmutableException::class);
    expect(Actividad::find($evento->id)->resumen)->toBe('x');
});

/* ───────────── Criterio 7: contraseña sin valor ni hash ───────────── */

it('S-180: cambiar la contraseña de un usuario deja el evento sin el valor ni el hash', function () {
    $usuario = User::factory()->rol(Rol::Mostrador)->create(['name' => 'Pedro Caja']);
    $admin = actuarComo(Rol::Admin);
    $marca = s166Marca();

    $this->putJson("/api/usuarios/{$usuario->id}", ['password' => 'Clave-Nueva-2026', 'password_confirmation' => 'Clave-Nueva-2026'])->assertOk();

    $eventos = s166Despues($marca);
    expect($eventos)->toHaveCount(1);
    $e = $eventos->first();
    $hash = DB::table('users')->where('id', $usuario->id)->value('password');
    expect($e->only(['accion', 'usuario_id', 'tabla', 'registro_id', 'importante', 'resumen', 'detalle']))->toBe([
        'accion' => 'cambio_clave', 'usuario_id' => $admin->id, 'tabla' => 'users', 'registro_id' => $usuario->id, 'importante' => true,
        'resumen' => 'cambió la contraseña de Pedro Caja', 'detalle' => 'Contraseña: cambiada',
    ])->and($e->tipo)->toBe(TipoActividad::Usuarios);
    $todo = json_encode(Actividad::all()->toArray(), JSON_UNESCAPED_UNICODE);
    expect($todo)->not->toContain('Clave-Nueva-2026')->not->toContain($hash)->not->toContain('$2y$');
});

/* ───────────── Resto de operaciones: un evento cada una, con su frase ───────────── */

it('S-180: caja, configuración, empleados, ajustes, crédito de solo valor, pagos y referencias dejan un evento por operación', function () {
    $resumenes = [];
    $una = function (callable $operacion) use (&$resumenes) {
        $marca = s166Marca();
        $operacion();
        $eventos = s166Despues($marca);
        expect($eventos)->toHaveCount(1);
        $resumenes[] = [$eventos->first()->tipo->value, $eventos->first()->accion, $eventos->first()->importante, $eventos->first()->resumen];

        return $eventos->first();
    };

    // Caja: gasto y su anulación; papelito y su cambio (la anulación automática no deja evento aparte).
    actuarComo(Rol::Mostrador);
    $gasto = null;
    $una(function () use (&$gasto) { $gasto = movimientoCaja('EMPRESA', 20000, null, ['concepto' => 'Aseo'])->assertCreated()->json('id'); });
    $una(fn () => $this->postJson("/api/caja/movimientos/{$gasto}/anulaciones", ['motivo' => 'Era de ayer'])->assertSuccessful());

    // Configuración (admin).
    config(['caja.base' => 135000]);
    actuarComo(Rol::Admin);
    $una(fn () => $this->putJson('/api/configuracion/base-caja', ['valor' => 150000])->assertOk());

    // Empleados: alta con apertura (un evento), préstamo del mostrador y anulación del admin.
    $empleadoId = null;
    $una(function () use (&$empleadoId) { $empleadoId = $this->postJson('/api/empleados', ['nombre' => 'Jhon Lamus', 'saldo_apertura' => 50000])->assertCreated()->json('id'); });
    actuarComo(Rol::Mostrador);
    $prestamo = null;
    $una(function () use (&$prestamo, $empleadoId) { $prestamo = $this->postJson("/api/empleados/{$empleadoId}/prestamos", ['valor' => 30000])->assertCreated()->json('id'); });
    actuarComo(Rol::Admin);
    $una(fn () => $this->postJson("/api/empleados/movimientos/{$prestamo}/anulaciones", ['motivo' => 'Duplicado'])->assertSuccessful());

    // Venta a crédito de solo valor (S-73) y su anulación.
    $cliente = Cliente::factory()->create(['nombre' => 'TALLER LUNA']);
    actuarComo(Rol::Mostrador);
    $venta = null;
    $una(function () use (&$venta, $cliente) { $venta = $this->postJson('/api/ventas/credito', ['cliente_id' => $cliente->id, 'tipo_documento' => 'factura', 'valor_total' => 500000, 'numero_documento' => 'FE-9'])->assertCreated()->json('id'); });
    actuarComo(Rol::Admin);
    $una(fn () => $this->postJson("/api/ventas/{$venta}/reversos", ['tipo' => 'anulacion', 'motivo' => 'Se registró dos veces'])->assertSuccessful());

    // Ajuste de inventario: una baja de dos unidades es un evento.
    ingresar(referencia('RN-4410'), 2);
    $codigos = Unidad::whereBelongsTo(referencia('RN-4410'))->where('estado', 'disponible')->orderBy('id')->limit(2)->pluck('codigo_barras');
    actuarComo(Rol::Logistica);
    $una(fn () => $this->postJson('/api/ajustes/salidas', ['motivo' => 'dano', 'codigos' => $codigos->map(fn ($c) => ['codigo' => $c, 'metodo_captura' => 'escaneado'])->all()])->assertCreated());

    // Referencia sin unidades desactivada (importante).
    $sinUnidades = Referencia::factory()->create(['codigo_referencia' => 'S180-X', 'descripcion' => 'POLEA DE PRUEBA']);
    $una(fn () => $this->postJson("/api/referencias/{$sinUnidades->id}/desactivar")->assertOk());
    $ref = referencia('RN-4410');

    // Pago a proveedor anulado por el admin (importante).
    $ingreso = compra($ref, 1, 70000, ['numero_documento' => 'FAC-88', 'tipo' => 'factura', ...aCredito()]);
    actuarComo(Rol::Contable);
    $pago = pagar($ref->proveedor_id, 70000, ['ingreso_id' => $ingreso->id])->assertCreated()->json('id');
    actuarComo(Rol::Admin);
    $una(fn () => $this->postJson("/api/pagos/{$pago}/anulaciones", ['motivo' => 'Cuenta equivocada'])->assertSuccessful());

    $proveedor = $ref->proveedor()->value('nombre');
    expect($resumenes)->toBe([
        ['caja', 'registro', false, 'registró un gasto de $ 20.000: Aseo'],
        ['caja', 'anulo', true, 'anuló un gasto de $ 20.000: Aseo. Motivo: Era de ayer'],
        ['configuracion', 'edito', true, 'cambió la base de caja de $ 135.000 a $ 150.000'],
        ['empleados', 'creo', false, 'creó el empleado Jhon Lamus con saldo de apertura de $ 50.000'],
        ['empleados', 'registro', false, 'registró un préstamo a Jhon Lamus por $ 30.000'],
        ['empleados', 'anulo', true, 'anuló el préstamo de Jhon Lamus por $ 30.000. Motivo: Duplicado'],
        ['venta', 'registro', false, "registró la venta a crédito #{$venta} de TALLER LUNA por $ 500.000"],
        ['venta', 'anulo', true, "anuló la venta a crédito #{$venta} de TALLER LUNA por $ 500.000. Motivo: Se registró dos veces"],
        ['inventario', 'baja', false, 'dio de baja 2 unidades del inventario (Daño)'],
        ['inventario', 'desactivo', true, 'desactivó la referencia POLEA DE PRUEBA (S180-X)'],
        ['proveedores', 'anulo', true, "anuló el pago a {$proveedor} por $ 70.000 (factura FAC-88). Motivo: Cuenta equivocada"],
    ]);
});

it('S-180: cambiar el papelito del día deja un solo evento con el valor anterior', function () {
    actuarComo(Rol::Admin);
    $this->putJson('/api/configuracion/cuadre-por-registro', ['desde' => '2026-12-10'])->assertOk();
    actuarComo(Rol::Mostrador);
    $this->postJson('/api/caja/total-diario', ['valor' => 300000])->assertSuccessful();
    $marca = s166Marca();

    $this->postJson('/api/caja/total-diario', ['valor' => 320000])->assertSuccessful();

    $eventos = s166Despues($marca);
    expect($eventos)->toHaveCount(1)
        ->and($eventos->first()->resumen)->toBe('cambió las ventas en efectivo del día (papelito) de $ 300.000 a $ 320.000');
});
