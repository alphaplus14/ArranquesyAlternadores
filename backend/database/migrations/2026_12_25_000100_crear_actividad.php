<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * S-180 (provisional): historial de actividad del administrador (la campana). Una operación = un evento, escrito en la
 * misma transacción que la operación. Inmutable (trait Inmutable, sin rutas DELETE ni edición) y se guarda para siempre.
 * Empieza vacío: lo anterior sigue en Auditoría. `users.actividad_vista_id` = hasta qué evento vio cada admin (solo avanza).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('actividad', function (Blueprint $table) {
            $table->id();
            // Null = acción automática del sistema (p. ej. ventas:descartar-vacias).
            $table->foreignId('usuario_id')->nullable()->constrained('users')->restrictOnDelete();
            $table->string('tipo', 30);
            $table->string('accion', 30);
            $table->string('resumen', 255);
            $table->text('detalle')->nullable();
            $table->string('tabla', 60);
            $table->unsignedBigInteger('registro_id')->nullable();
            $table->boolean('importante')->default(false);
            $table->timestamp('created_at')->useCurrent();

            // Regla 15: el cursor (id desc) filtrado por usuario o por tipo, y el rango de fechas.
            $table->index(['usuario_id', 'id']);
            $table->index(['tipo', 'id']);
            $table->index('created_at');
        });

        Schema::table('users', function (Blueprint $table) {
            $table->unsignedBigInteger('actividad_vista_id')->nullable()->after('preferencias');
        });
    }

    public function down(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->dropColumn('actividad_vista_id');
        });
        Schema::dropIfExists('actividad');
    }
};
