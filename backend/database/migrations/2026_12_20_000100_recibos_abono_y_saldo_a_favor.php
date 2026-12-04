<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * RF-15, RF-18, RF-24 a RF-26 (S-140, ajusta S-79, S-104, S-105): recibo de abono.
 *
 * Un recibo es UN pago del cliente (`recibos_abono`) repartido en varias aplicaciones a facturas o
 * remisiones. Se reutiliza `abonos_clientes`: una fila por aplicación (con `recibo_id` y su `venta_id`)
 * y, si lo recibido supera lo aplicado, una fila más con `venta_id` NULL y `saldo_a_favor` = 1. Así la
 * caja (suma por cuenta y día), la cartera, la antigüedad y los informes (S-97) siguen leyendo la
 * misma tabla y la suma de las filas del recibo es exactamente su valor.
 * `aplicaciones_saldo_favor` consume ese saldo después (sin tocar la caja: el dinero ya entró).
 * Todo es inmutable: anular un recibo es un movimiento nuevo (`recibo_anulaciones`) más la anulación
 * de cada una de sus filas. No destructiva: solo agrega; los abonos existentes no se tocan.
 */
return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasTable('recibos_abono')) {
            Schema::create('recibos_abono', function (Blueprint $table) {
                $table->id();
                $table->foreignId('cliente_id')->constrained('clientes')->restrictOnDelete();
                $table->date('fecha');
                $table->decimal('valor', 14, 2);
                $table->foreignId('cuenta_pago_id')->constrained('cuentas_pago')->restrictOnDelete();
                $table->string('referencia', 60)->nullable();
                $table->string('nota', 255)->nullable();
                $table->foreignId('usuario_id')->constrained('users')->restrictOnDelete();
                $table->timestamp('created_at')->useCurrent();
                $table->index(['cliente_id', 'fecha']);
            });
        }

        if (! Schema::hasTable('recibo_anulaciones')) {
            Schema::create('recibo_anulaciones', function (Blueprint $table) {
                $table->id();
                $table->foreignId('recibo_id')->unique()->constrained('recibos_abono')->restrictOnDelete();
                $table->string('motivo', 500);
                $table->foreignId('usuario_id')->constrained('users')->restrictOnDelete();
                $table->timestamp('created_at')->useCurrent();
            });
        }

        if (! Schema::hasColumn('abonos_clientes', 'recibo_id')) {
            Schema::table('abonos_clientes', function (Blueprint $table) {
                $table->foreignId('recibo_id')->nullable()->constrained('recibos_abono')->restrictOnDelete();
                $table->boolean('saldo_a_favor')->default(false);
            });
        }

        if (! Schema::hasTable('aplicaciones_saldo_favor')) {
            Schema::create('aplicaciones_saldo_favor', function (Blueprint $table) {
                $table->id();
                $table->foreignId('cliente_id')->constrained('clientes')->restrictOnDelete();
                // La fila de saldo a favor (abonos_clientes.saldo_a_favor = 1) de la que sale el valor.
                $table->foreignId('abono_id')->constrained('abonos_clientes')->restrictOnDelete();
                $table->foreignId('venta_id')->constrained('ventas')->restrictOnDelete();
                $table->decimal('valor', 14, 2);
                $table->date('fecha');
                $table->foreignId('usuario_id')->constrained('users')->restrictOnDelete();
                $table->timestamp('created_at')->useCurrent();
                $table->index(['cliente_id', 'venta_id']);
            });
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('aplicaciones_saldo_favor');

        if (Schema::hasColumn('abonos_clientes', 'recibo_id')) {
            Schema::table('abonos_clientes', function (Blueprint $table) {
                $table->dropForeign(['recibo_id']);
                $table->dropColumn(['recibo_id', 'saldo_a_favor']);
            });
        }

        Schema::dropIfExists('recibo_anulaciones');
        Schema::dropIfExists('recibos_abono');
    }
};
