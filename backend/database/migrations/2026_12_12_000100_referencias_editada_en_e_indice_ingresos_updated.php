<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * S-109 provisional (RF-01, RF-04, S-91): orden «más recientemente editados».
 * - `referencias.editada_en`: cuándo se editaron los DATOS de la referencia. `updated_at` no sirve
 *   porque cada venta o ingreso mueve la existencia con increment y lo actualiza.
 *   Relleno inicial con updated_at (solo donde editada_en es NULL; se reintenta). No destructiva.
 * - Índice `ingresos (updated_at, id)` para ordenar Compras por última edición.
 */
return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasColumn('referencias', 'editada_en')) {
            Schema::table('referencias', function (Blueprint $table) {
                $table->timestamp('editada_en')->nullable()->after('updated_at');
            });
        }
        // Fuera del if: si la columna quedó creada pero el relleno no terminó, al reintentar se completa.
        DB::table('referencias')->whereNull('editada_en')->update(['editada_en' => DB::raw('updated_at')]);
        if (! Schema::hasIndex('referencias', 'referencias_editada_en_index')) {
            Schema::table('referencias', fn (Blueprint $t) => $t->index('editada_en', 'referencias_editada_en_index'));
        }
        if (! Schema::hasIndex('ingresos', 'ingresos_updated_at_id_index')) {
            Schema::table('ingresos', fn (Blueprint $t) => $t->index(['updated_at', 'id'], 'ingresos_updated_at_id_index'));
        }
    }

    public function down(): void
    {
        if (Schema::hasIndex('ingresos', 'ingresos_updated_at_id_index')) {
            Schema::table('ingresos', fn (Blueprint $t) => $t->dropIndex('ingresos_updated_at_id_index'));
        }
        if (Schema::hasColumn('referencias', 'editada_en')) {
            Schema::table('referencias', function (Blueprint $t) {
                if (Schema::hasIndex('referencias', 'referencias_editada_en_index')) {
                    $t->dropIndex('referencias_editada_en_index');
                }
                $t->dropColumn('editada_en');
            });
        }
    }
};
