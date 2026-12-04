<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/**
 * RF-26 / RF-24 (S-157, provisional): grupo `ingreso_mostrador` en categorías y movimientos de caja. Es el dinero que
 * entra por el mostrador y se REGISTRA a mano (cualquier cuenta activa) desde la vigencia del cuadre por registro;
 * suma al total por cuenta y, en efectivo, al efectivo esperado, pero no a la meta. Siembra, de forma idempotente, su
 * categoría y las de «otro ingreso» más usadas (el admin puede editarlas). No toca ningún movimiento existente.
 */
return new class extends Migration
{
    private const GRUPOS_ANTES = "'vario','fijo','financiero','ingreso_externo','otro_ingreso'";

    private const GRUPOS = "'vario','fijo','financiero','ingreso_externo','otro_ingreso','ingreso_mostrador'";

    public function up(): void
    {
        DB::statement('ALTER TABLE categorias_caja MODIFY grupo ENUM('.self::GRUPOS.') NOT NULL');
        DB::statement('ALTER TABLE movimientos_caja MODIFY grupo ENUM('.self::GRUPOS.') NOT NULL');

        foreach ([
            ['Ingreso de mostrador', 'ingreso_mostrador'],
            ['Arreglo de arranque', 'otro_ingreso'],
            ['Revisión de arranque', 'otro_ingreso'],
            ['Cablería', 'otro_ingreso'],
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
