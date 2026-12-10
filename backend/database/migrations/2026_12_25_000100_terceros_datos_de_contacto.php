<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * S-168 (provisional): datos de contacto de los terceros cargados desde el CSV de Contapyme. Solo se agregan columnas
 * opcionales (nulas): ningún dato existente cambia y la API no las expone todavía. `proveedores` no tenía teléfono.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('clientes', function (Blueprint $tabla) {
            $tabla->string('correo', 190)->nullable()->after('telefono');
            $tabla->string('departamento', 100)->nullable()->after('correo');
            $tabla->string('ciudad', 100)->nullable()->after('departamento');
            $tabla->string('direccion', 255)->nullable()->after('ciudad');
        });

        Schema::table('proveedores', function (Blueprint $tabla) {
            $tabla->string('telefono', 30)->nullable()->after('asesor');
            $tabla->string('correo', 190)->nullable()->after('telefono');
            $tabla->string('departamento', 100)->nullable()->after('correo');
            $tabla->string('ciudad', 100)->nullable()->after('departamento');
            $tabla->string('direccion', 255)->nullable()->after('ciudad');
        });
    }

    public function down(): void
    {
        Schema::table('clientes', fn (Blueprint $t) => $t->dropColumn(['correo', 'departamento', 'ciudad', 'direccion']));
        Schema::table('proveedores', fn (Blueprint $t) => $t->dropColumn(['telefono', 'correo', 'departamento', 'ciudad', 'direccion']));
    }
};
