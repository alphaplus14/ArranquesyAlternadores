<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * S-149 (RF-29, RF-30): el informe «Devoluciones» filtra y agrupa por calidad (fino | genérico) de la referencia.
 * Los demás filtros ya tienen índice (reversos.created_at, reversos.venta_id, reverso_items.reverso_id, ventas por
 * estado y cierre, referencias por proveedor y categoría). Idempotente y reversible: solo crea el que falte.
 */
return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasIndex('referencias', 'referencias_calidad_index')) {
            Schema::table('referencias', fn (Blueprint $t) => $t->index('calidad', 'referencias_calidad_index'));
        }
    }

    public function down(): void
    {
        if (Schema::hasIndex('referencias', 'referencias_calidad_index')) {
            Schema::table('referencias', fn (Blueprint $t) => $t->dropIndex('referencias_calidad_index'));
        }
    }
};
