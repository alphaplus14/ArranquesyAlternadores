<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * S-169 (provisional): carga de prueba de la cartera de Contapyme con corte al 30-nov-2026. Dos marcas, nulas de efecto
 * para todo lo existente (por defecto 0): `ventas.saldo_cargado` (registro de cartera de un cliente, S-73/S-74, con su
 * fecha original; no es una venta del período) e `ingresos.saldo_inicial` (documento de proveedor de solo valor: sin
 * líneas, unidades ni inventario; no es una compra del período). Las filas con la marca cuentan en saldos, cartera y
 * vencimientos, pero no en panel, caja, meta, comparativo ni devoluciones. No tiene relación con S-68.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('ventas', function (Blueprint $tabla) {
            $tabla->boolean('saldo_cargado')->default(false)->after('valor_total');
        });
        Schema::table('ingresos', function (Blueprint $tabla) {
            $tabla->boolean('saldo_inicial')->default(false)->after('total');
        });
    }

    public function down(): void
    {
        Schema::table('ventas', fn (Blueprint $t) => $t->dropColumn('saldo_cargado'));
        Schema::table('ingresos', fn (Blueprint $t) => $t->dropColumn('saldo_inicial'));
    }
};
