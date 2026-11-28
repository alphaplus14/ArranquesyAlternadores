<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * RF-01, RF-04, S-107 (provisional): el orden «más recientemente editados» de Inventario calcula, por
 * universal, MAX(editada_en) de sus referencias: el índice (codigo_universal_id, editada_en) lo resuelve sin
 * leer la tabla. El filtro «con/sin existencia» y la visibilidad del universal (alguna referencia activa)
 * usan EXISTS: el índice (codigo_universal_id, activo, existencia) los resuelve sin leer filas.
 * No destructiva: solo agrega el índice.
 */
return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasIndex('referencias', 'referencias_universal_editada_en_index')) {
            Schema::table('referencias', fn (Blueprint $t) => $t->index(['codigo_universal_id', 'editada_en'], 'referencias_universal_editada_en_index'));
        }
        if (! Schema::hasIndex('referencias', 'referencias_universal_activo_existencia_index')) {
            Schema::table('referencias', fn (Blueprint $t) => $t->index(['codigo_universal_id', 'activo', 'existencia'], 'referencias_universal_activo_existencia_index'));
        }
    }

    public function down(): void
    {
        if (Schema::hasIndex('referencias', 'referencias_universal_activo_existencia_index')) {
            Schema::table('referencias', fn (Blueprint $t) => $t->dropIndex('referencias_universal_activo_existencia_index'));
        }
        if (Schema::hasIndex('referencias', 'referencias_universal_editada_en_index')) {
            Schema::table('referencias', fn (Blueprint $t) => $t->dropIndex('referencias_universal_editada_en_index'));
        }
    }
};
