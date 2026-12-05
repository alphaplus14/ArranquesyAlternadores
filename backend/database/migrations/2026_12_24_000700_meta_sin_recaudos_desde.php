<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/**
 * RF-24 a RF-26 (S-164, provisional): fecha de vigencia de la nueva meta del día (ventas reales: efectivo restando recaudos
 * + ventas por cuentas + crédito). Se siembra con 2026-12-05 y no se pisa un valor ya guardado. Sin datos que migrar: los
 * días anteriores a esa fecha se calculan como siempre. Los cierres no guardan totales, así que no se recalcula nada.
 */
return new class extends Migration
{
    public function up(): void
    {
        $existe = DB::table('configuraciones')->where('clave', 'caja.meta_sin_recaudos_desde')->exists();

        if (! $existe) {
            DB::table('configuraciones')->insert([
                'clave' => 'caja.meta_sin_recaudos_desde',
                'valor' => '2026-12-05',
                'created_at' => now(),
                'updated_at' => now(),
            ]);
        }
    }

    public function down(): void
    {
        DB::table('configuraciones')->where('clave', 'caja.meta_sin_recaudos_desde')->delete();
    }
};
