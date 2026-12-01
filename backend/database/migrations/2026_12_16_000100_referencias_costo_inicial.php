<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * RF-04, RF-09, RF-20 (S-124): costo neto inicial de una referencia, digitado al crearla en Inventario (> 0). Es solo una
 * sugerencia para la PRIMERA línea de compra: se usa mientras la referencia no tenga una compra confirmada. No es un costo
 * de compra: «Costos por producto», el último costo y el promedio salen solo de ingresos confirmados y no la leen.
 * Nullable: las referencias anteriores y las creadas desde un ingreso (el costo se escribe en la línea) no la tienen.
 * Idempotente: si la columna ya existe no se vuelve a crear.
 */
return new class extends Migration
{
    public function up(): void
    {
        if (Schema::hasColumn('referencias', 'costo_inicial')) {
            return;
        }

        Schema::table('referencias', function (Blueprint $table) {
            $table->decimal('costo_inicial', 14, 2)->nullable()->after('precio_venta');
        });
    }

    public function down(): void
    {
        if (! Schema::hasColumn('referencias', 'costo_inicial')) {
            return;
        }

        Schema::table('referencias', function (Blueprint $table) {
            $table->dropColumn('costo_inicial');
        });
    }
};
