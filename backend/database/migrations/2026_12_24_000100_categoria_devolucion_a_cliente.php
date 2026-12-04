<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/**
 * RF-26 / RF-07 (S-157, provisional): con el cuadre por registro la devolución de una venta de contado ya no mueve la
 * caja sola; si se devolvió dinero, se registra como un egreso en efectivo con esta categoría (grupo `vario`).
 * Idempotente (también la crea CajaSeeder). No toca ningún dato existente.
 */
return new class extends Migration
{
    public function up(): void
    {
        $existe = DB::table('categorias_caja')->where('nombre', 'Devolución a cliente')->where('grupo', 'vario')->exists();
        if (! $existe) {
            DB::table('categorias_caja')->insert([
                'nombre' => 'Devolución a cliente',
                'grupo' => 'vario',
                'activa' => true,
                'created_at' => now(),
                'updated_at' => now(),
            ]);
        }
    }

    public function down(): void
    {
        // Sin retroceso: una categoría que ya pudo usarse no se borra (los movimientos la referencian).
    }
};
