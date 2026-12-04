<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * S-108 (RF-01, RF-04, RF-20; S-85): prefijo de descripción de una categoría. Es el texto que el servidor
 * antepone a la descripción de las referencias NUEVAS de esa categoría (vacío = el nombre de la categoría).
 * Opcional y sin tocar las existentes: nada cambia en las referencias ya guardadas.
 */
return new class extends Migration
{
    public function up(): void
    {
        // Idempotente: no falla si la columna ya existe (base reparada a mano o migración reintentada). S-123 la renombró a
        // `nombre_producto`: si ya tiene ese nombre tampoco se vuelve a crear la vieja.
        if (Schema::hasColumn('categorias', 'prefijo_descripcion') || Schema::hasColumn('categorias', 'nombre_producto')) {
            return;
        }
        Schema::table('categorias', function (Blueprint $table) {
            $table->string('prefijo_descripcion', 60)->nullable()->after('nombre');
        });
    }

    public function down(): void
    {
        if (! Schema::hasColumn('categorias', 'prefijo_descripcion')) {
            return;
        }
        Schema::table('categorias', function (Blueprint $table) {
            $table->dropColumn('prefijo_descripcion');
        });
    }
};
