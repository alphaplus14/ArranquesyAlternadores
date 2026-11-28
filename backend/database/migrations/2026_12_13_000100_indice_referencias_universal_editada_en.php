<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * RF-01, RF-04, S-109 (provisional): índices de referencias por universal.
 * - (codigo_universal_id, activo, existencia): el filtro «con/sin existencia» y la visibilidad del universal
 *   (alguna referencia activa) usan EXISTS y salen sin leer filas. Este SÍ lo usan esas consultas.
 * - (codigo_universal_id, editada_en): se creó para un MAX(editada_en) por universal que YA NO existe: el
 *   «editado» del universal es su updated_at (InventarioListaService). Ninguna consulta lo necesita; es
 *   redundante con el anterior y con (codigo_universal_id, existencia), aunque el optimizador a veces lo
 *   elige por empate. Se deja porque la migración puede estar aplicada en otras bases; se propone
 *   quitarlo en una migración nueva si se confirma en producción. No destructiva: solo agrega índices.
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
