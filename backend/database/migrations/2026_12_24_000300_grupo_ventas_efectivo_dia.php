<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * RF-26 / RF-25 (S-157, provisional): «Ventas en efectivo del día (papelito)»: grupo `ventas_efectivo_dia` y marca
 * `movimientos_caja.es_total_diario`. Es UN solo movimiento activo por día (cuenta Efectivo): el total de lo que entró en
 * efectivo por el mostrador. Siembra, de forma idempotente, su categoría, «Devolución a cliente» y «Proveedor» (grupo vario;
 * ya existía como PROVEEDOR: la comparación no distingue mayúsculas). No toca ningún movimiento existente.
 */
return new class extends Migration
{
    private const GRUPOS = "'vario','fijo','financiero','ingreso_externo','otro_ingreso','ingreso_mostrador','ventas_efectivo_dia'";

    public function up(): void
    {
        DB::statement('ALTER TABLE categorias_caja MODIFY grupo ENUM('.self::GRUPOS.') NOT NULL');
        DB::statement('ALTER TABLE movimientos_caja MODIFY grupo ENUM('.self::GRUPOS.') NOT NULL');

        if (! Schema::hasColumn('movimientos_caja', 'es_total_diario')) {
            Schema::table('movimientos_caja', function (Blueprint $t) {
                $t->boolean('es_total_diario')->default(false)->after('referencia');
            });
        }

        foreach ([
            ['Ventas en efectivo del día (papelito)', 'ventas_efectivo_dia'],
            ['Devolución a cliente', 'vario'],
            ['Proveedor', 'vario'],
        ] as [$nombre, $grupo]) {
            if (! DB::table('categorias_caja')->where('nombre', $nombre)->where('grupo', $grupo)->exists()) {
                DB::table('categorias_caja')->insert(['nombre' => $nombre, 'grupo' => $grupo, 'activa' => true, 'created_at' => now(), 'updated_at' => now()]);
            }
        }
    }

    public function down(): void
    {
        // Sin retroceso: ya pudo haber movimientos del grupo nuevo y no se borran (inmutables).
    }
};
