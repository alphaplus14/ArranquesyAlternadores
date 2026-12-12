<?php

use App\Models\CategoriaCaja;
use Illuminate\Database\Migrations\Migration;

/**
 * RF-25 (S-161, provisional): «SERVICIO DE TORNO» también es una categoría de GASTO (grupo `vario`, la pestaña «Gasto», con COMISION,
 * EMPRESA y PERSONAL). Idempotente: si ya hay una parecida en ese grupo (sin distinguir mayúsculas ni tildes) la activa y la deja en
 * mayúsculas en vez de duplicarla. La de «otro ingreso» (ingreso, no gasto) es otra categoría y no se toca; tampoco se tocan el
 * orden ni los datos de las demás ni las categorías de Gasto fijo y Cuota bancaria. Se usa el modelo para que la auditoría por
 * campo (RF-11, trait Auditable) quede escrita; sin usuario autenticado en una migración, el registro queda sin usuario.
 */
return new class extends Migration
{
    private const NOMBRE = 'SERVICIO DE TORNO';

    public function up(): void
    {
        $normalizar = fn (string $t): string => mb_strtolower(strtr($t, ['á' => 'a', 'é' => 'e', 'í' => 'i', 'ó' => 'o', 'ú' => 'u', 'Á' => 'a', 'É' => 'e', 'Í' => 'i', 'Ó' => 'o', 'Ú' => 'u']));

        $existente = CategoriaCaja::query()->where('grupo', 'vario')->get()
            ->first(fn ($c) => $normalizar($c->nombre) === 'servicio de torno');

        if (! $existente) {
            CategoriaCaja::create(['nombre' => self::NOMBRE, 'grupo' => 'vario', 'activa' => true]);

            return;
        }
        if ($existente->nombre !== self::NOMBRE || ! $existente->activa) {
            $existente->nombre = self::NOMBRE;
            $existente->activa = true;
            $existente->save();
        }
    }

    public function down(): void
    {
        // Sin retroceso: una categoría usada por movimientos no se borra; se desactiva desde Configuración.
    }
};
