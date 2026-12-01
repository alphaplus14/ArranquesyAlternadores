<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * S-125 (RF-04, RF-05; S-91): índice `ingresos (created_at, id)` para ordenar Compras por «Fecha de creación» sin recorrer
 * la tabla (regla 15: índice en toda columna de orden). Idempotente; no cambia datos.
 */
return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasIndex('ingresos', 'ingresos_created_at_id_index')) {
            Schema::table('ingresos', fn (Blueprint $t) => $t->index(['created_at', 'id'], 'ingresos_created_at_id_index'));
        }
    }

    public function down(): void
    {
        if (Schema::hasIndex('ingresos', 'ingresos_created_at_id_index')) {
            Schema::table('ingresos', fn (Blueprint $t) => $t->dropIndex('ingresos_created_at_id_index'));
        }
    }
};
