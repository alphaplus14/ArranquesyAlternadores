<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * S-130 (RF-01, RF-04, RF-20; ajusta S-71): `referencias.costo_inicial`, el costo neto unitario (sin IVA) con que se
 * crea una referencia. Solo se escribe al CREAR. No es el costo de compra: el último costo, el anterior y su variación
 * siguen saliendo de las compras confirmadas (S-71); el inicial solo se muestra en Inventario mientras la referencia no
 * tenga compras. Nullable: las referencias existentes no se tocan. Idempotente.
 */
return new class extends Migration
{
    public function up(): void
    {
        if (Schema::hasColumn('referencias', 'costo_inicial')) {
            return;
        }
        Schema::table('referencias', fn (Blueprint $t) => $t->decimal('costo_inicial', 14, 2)->nullable()->after('precio_venta'));
    }

    public function down(): void
    {
        if (Schema::hasColumn('referencias', 'costo_inicial')) {
            Schema::table('referencias', fn (Blueprint $t) => $t->dropColumn('costo_inicial'));
        }
    }
};
