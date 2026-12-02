<?php

use App\Models\Categoria;
use App\Support\DescripcionReferencia;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\Schema;

/**
 * S-123 (RF-01): solo datos. Completa `categorias.nombre_producto` (singular) en las categorías del seeder donde esté
 * NULL o vacío; nunca pisa un valor ya escrito ni toca las descripciones de las referencias existentes.
 * Pasa por el modelo para que `Auditable` registre el cambio (valor anterior → nuevo). Idempotente; `down()` vacío.
 */
return new class extends Migration
{
    private const SINGULARES = [
        'Arranques' => 'Arranque',
        'Alternadores' => 'Alternador',
        'Reguladores' => 'Regulador',
        'Portadiodos' => 'Portadiodos',
        'Poleas' => 'Polea',
        'Automáticos / solenoides' => 'Automático',
        'Válvulas de inyección' => 'Válvula de inyección',
        'Sensores' => 'Sensor',
    ];

    public function up(): void
    {
        if (! Schema::hasColumn('categorias', 'nombre_producto')) {
            return;
        }
        foreach (self::SINGULARES as $nombre => $singular) {
            Categoria::where('nombre', $nombre)
                ->where(fn ($q) => $q->whereNull('nombre_producto')->orWhere('nombre_producto', ''))
                ->get()
                ->each(function (Categoria $categoria) use ($singular) {
                    $categoria->nombre_producto = DescripcionReferencia::normalizarNombreProducto($singular);
                    $categoria->save();
                });
        }
    }

    public function down(): void
    {
        // Solo datos: no se revierte para no borrar nombres que alguien pudo escribir después.
    }
};
