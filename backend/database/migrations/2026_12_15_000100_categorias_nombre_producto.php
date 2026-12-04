<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * S-123 (RF-01; reemplaza lo que S-108 hacía con `prefijo_descripcion`): nombre del producto de una categoría, en singular
 * («Regulador» para «Reguladores»). Es el inicio de la descripción de las referencias NUEVAS de esa categoría.
 * Es la misma columna de S-108 con otro nombre: se RENOMBRA y conserva lo ya guardado. Opcional: vacía = sin prefijo
 * (ya no se usa el nombre de la categoría). No toca las descripciones de las referencias existentes.
 * Idempotente: no falla si la columna ya tiene el nombre nuevo o si falta la anterior.
 */
return new class extends Migration
{
    public function up(): void
    {
        if (Schema::hasColumn('categorias', 'nombre_producto')) {
            return;
        }
        if (Schema::hasColumn('categorias', 'prefijo_descripcion')) {
            Schema::table('categorias', fn (Blueprint $table) => $table->renameColumn('prefijo_descripcion', 'nombre_producto'));

            return;
        }
        Schema::table('categorias', fn (Blueprint $table) => $table->string('nombre_producto', 60)->nullable()->after('nombre'));
    }

    public function down(): void
    {
        if (Schema::hasColumn('categorias', 'nombre_producto') && ! Schema::hasColumn('categorias', 'prefijo_descripcion')) {
            Schema::table('categorias', fn (Blueprint $table) => $table->renameColumn('nombre_producto', 'prefijo_descripcion'));
        }
    }
};
