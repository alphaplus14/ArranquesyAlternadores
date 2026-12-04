<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * S-147 (RF-29, RF-30): el comparativo del contable suma el recaudo SAS (S-76) por rango de `fecha` sin fijar cuenta;
 * el único índice con fecha la lleva después de cuenta_pago_id. Solo agrega un índice; idempotente y reversible.
 */
return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasIndex('recaudos_documento', 'recaudos_documento_fecha_id_index')) {
            Schema::table('recaudos_documento', fn (Blueprint $t) => $t->index(['fecha', 'id'], 'recaudos_documento_fecha_id_index'));
        }
    }

    public function down(): void
    {
        if (Schema::hasIndex('recaudos_documento', 'recaudos_documento_fecha_id_index')) {
            Schema::table('recaudos_documento', fn (Blueprint $t) => $t->dropIndex('recaudos_documento_fecha_id_index'));
        }
    }
};
