<?php

use App\Models\CategoriaCaja;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Schema;

/**
 * RF-25 / RF-07 (S-160, provisional): la devolución de una venta se hace desde Venta (reverso con motivo, S-50) y no se
 * registra como gasto de caja; la categoría de gasto «Devolución a cliente» (S-157) sale de los formularios.
 *
 * - Solo si existe otra categoría ACTIVA «Devolución» (sin distinguir mayúsculas ni tildes) que la cubra; si no, no hace nada.
 * - Sin movimientos que la usen (ni ninguna otra tabla con `categoria_caja_id`): se borra de verdad.
 * - Con movimientos: se DESACTIVA (los movimientos son inmutables y siguen mostrando su categoría).
 * Se usa el modelo para que la auditoría (RF-11, trait Auditable) quede escrita; la migración no tiene usuario, así que el
 * registro sale sin usuario. Idempotente: si ya no existe, no hace nada.
 */
return new class extends Migration
{
    public function up(): void
    {
        $normalizar = fn (string $t): string => mb_strtolower(strtr($t, ['á' => 'a', 'é' => 'e', 'í' => 'i', 'ó' => 'o', 'ú' => 'u', 'Á' => 'a', 'É' => 'e', 'Í' => 'i', 'Ó' => 'o', 'Ú' => 'u']));

        $todas = CategoriaCaja::all();
        $cubre = $todas->first(fn ($c) => $c->activa && $normalizar($c->nombre) === 'devolucion');
        if (! $cubre) {
            Log::warning('S-160: no hay una categoría activa «Devolución»; «Devolución a cliente» no se toca.');

            return;
        }

        foreach ($todas->filter(fn ($c) => $normalizar($c->nombre) === 'devolucion a cliente') as $categoria) {
            $usos = 0;
            foreach (Schema::getTableListing() as $tabla) {
                $tabla = preg_replace('/^.*\./', '', $tabla);
                if (Schema::hasColumn($tabla, 'categoria_caja_id')) {
                    $usos += DB::table($tabla)->where('categoria_caja_id', $categoria->id)->count();
                }
            }

            if ($usos === 0) {
                $categoria->delete();
            } elseif ($categoria->activa) {
                $categoria->activa = false;
                $categoria->save();
            }
        }
    }

    public function down(): void
    {
        // Sin retroceso: una categoría borrada o desactivada se vuelve a crear a mano desde Configuración, con auditoría.
    }
};
