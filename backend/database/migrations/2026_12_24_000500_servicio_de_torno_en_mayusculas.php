<?php

use App\Models\CategoriaCaja;
use Illuminate\Database\Migrations\Migration;

/**
 * RF-25 (S-160, provisional): las categorías de caja se escriben en mayúsculas («SERVICIO DE TORNO»). Se corrige por el
 * modelo para que la auditoría por campo (RF-11) quede registrada; sin usuario autenticado en una migración, el registro
 * queda sin usuario. Idempotente, y si ya existe la versión en mayúsculas en el mismo grupo no la duplica.
 * No toca ninguna otra categoría ni ningún movimiento.
 */
return new class extends Migration
{
    public function up(): void
    {
        $todas = CategoriaCaja::all();

        foreach ($todas as $categoria) {
            if (mb_strtolower($categoria->nombre) !== 'servicio de torno' || $categoria->nombre === 'SERVICIO DE TORNO') {
                continue;
            }

            $yaExiste = $todas->contains(fn ($c) => $c->id !== $categoria->id && $c->nombre === 'SERVICIO DE TORNO' && $c->grupo === $categoria->grupo);
            if ($yaExiste) {
                continue;
            }

            $categoria->nombre = 'SERVICIO DE TORNO';
            $categoria->save();
        }
    }

    public function down(): void
    {
        // Sin retroceso: el nombre anterior no aporta nada.
    }
};
