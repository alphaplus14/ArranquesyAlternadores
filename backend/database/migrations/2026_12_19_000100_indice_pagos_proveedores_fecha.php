<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * S-139 (RF-17, RF-18, RF-29): el informe «Pagado a proveedores» recorre `pagos_proveedores` por rango de `fecha`
 * (sin filtrar por proveedor); el índice (fecha, id) evita ordenar toda la tabla. Solo agrega un índice; idempotente.
 */
return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasIndex('pagos_proveedores', 'pagos_proveedores_fecha_id_index')) {
            Schema::table('pagos_proveedores', fn (Blueprint $t) => $t->index(['fecha', 'id']));
        }
    }

    public function down(): void
    {
        if (Schema::hasIndex('pagos_proveedores', 'pagos_proveedores_fecha_id_index')) {
            Schema::table('pagos_proveedores', fn (Blueprint $t) => $t->dropIndex('pagos_proveedores_fecha_id_index'));
        }
    }
};
