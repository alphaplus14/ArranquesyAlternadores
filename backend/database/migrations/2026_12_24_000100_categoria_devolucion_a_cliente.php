<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/**
 * RF-26 / RF-07 (S-157, provisional): con el cuadre por registro la devolución de una venta de contado ya no mueve la
 * caja sola; si se devolvió dinero, se registra como un egreso en efectivo con esta categoría (grupo `vario`).
 * S-160: retirada; ver 2026_12_24_000400.
 */
return new class extends Migration
{
    public function up(): void
    {
        // S-160: ya no se crea (la devolución se hace desde Venta y la cubre «DEVOLUCION»); en una base que ya la tenía la retira
        // la migración 2026_12_24_000400. Se deja vacía para que una base nueva no la cree solo para borrarla después.
    }

    public function down(): void
    {
        // Sin retroceso: una categoría que ya pudo usarse no se borra (los movimientos la referencian).
    }
};
