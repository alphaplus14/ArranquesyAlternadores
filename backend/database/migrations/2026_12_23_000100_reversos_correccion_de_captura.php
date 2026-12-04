<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * RF-07 / RF-11 (S-152, provisional): quitar un ítem de una venta ABIERTA es una corrección de captura. El reverso
 * se guarda igual (inmutable, regla 8) pero marcado, para que ningún informe lo cuente como devolución.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('reversos', function (Blueprint $table) {
            $table->boolean('es_correccion_captura')->default(false)->after('motivo');
            $table->index('es_correccion_captura');
        });
    }

    public function down(): void
    {
        Schema::table('reversos', function (Blueprint $table) {
            $table->dropIndex(['es_correccion_captura']);
            $table->dropColumn('es_correccion_captura');
        });
    }
};
