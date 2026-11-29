<?php

use App\Support\DigitoVerificacion;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * RF-04 / RF-20 (S-24): dígito de verificación del NIT del proveedor. Lo calcula el backend siempre al
 * guardar (Proveedor::saving); aquí se rellena el de los proveedores existentes sin tocar su `nit`.
 * Si un NIT existente no es válido (formato o menos de 5 / más de 15 dígitos) el dv queda NULL.
 */
return new class extends Migration
{
    public function up(): void
    {
        // Idempotente: si la columna ya existe no se vuelve a crear (el relleno sí se reintenta).
        if (! Schema::hasColumn('proveedores', 'dv')) {
            Schema::table('proveedores', function (Blueprint $table) {
                $table->unsignedTinyInteger('dv')->nullable()->after('nit');
            });
        }

        DB::table('proveedores')->whereNotNull('nit')->orderBy('id')->chunkById(200, function ($filas) {
            foreach ($filas as $fila) {
                $dv = DigitoVerificacion::paraNit($fila->nit);
                if ($dv !== null) {
                    DB::table('proveedores')->where('id', $fila->id)->update(['dv' => $dv]);
                }
            }
        });
    }

    public function down(): void
    {
        if (! Schema::hasColumn('proveedores', 'dv')) {
            return;
        }
        Schema::table('proveedores', function (Blueprint $table) {
            $table->dropColumn('dv');
        });
    }
};
