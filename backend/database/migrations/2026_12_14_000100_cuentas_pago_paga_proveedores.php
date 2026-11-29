<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * RF-17, RF-24, RF-29 (provisional S-110): cuentas de donde se puede pagar a un proveedor. Solo se
 * paga en Efectivo, Bancolombia o Caja Social. La marca `paga_proveedores` la gestiona el admin y solo
 * vale en cuentas de tipo efectivo o banco. Esta migración marca las cuentas de tipo efectivo y las
 * llamadas «Bancolombia» y «Caja Social» que YA existan; no crea ninguna. Los pagos antiguos no se tocan.
 */
return new class extends Migration
{
    public function up(): void
    {
        // Idempotente: si la columna ya existe no se vuelve a crear (el marcado sí se reintenta).
        if (! Schema::hasColumn('cuentas_pago', 'paga_proveedores')) {
            Schema::table('cuentas_pago', function (Blueprint $table) {
                $table->boolean('paga_proveedores')->default(false)->after('activa');
            });
        }

        $this->marcarExistentes();
    }

    /** Marca efectivo, Bancolombia y Caja Social (solo si existen). Público para poder probarlo. */
    public function marcarExistentes(): void
    {
        DB::table('cuentas_pago')
            ->where(fn ($q) => $q->where('tipo', 'efectivo')->orWhereIn('nombre', ['Bancolombia', 'Caja Social']))
            ->whereIn('tipo', ['efectivo', 'banco'])
            ->update(['paga_proveedores' => true]);
    }

    public function down(): void
    {
        if (! Schema::hasColumn('cuentas_pago', 'paga_proveedores')) {
            return;
        }
        Schema::table('cuentas_pago', function (Blueprint $table) {
            $table->dropColumn('paga_proveedores');
        });
    }
};
