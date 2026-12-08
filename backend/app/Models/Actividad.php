<?php

namespace App\Models;

use App\Enums\TipoActividad;
use App\Models\Concerns\Inmutable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * S-168: un evento del historial de actividad (lo que hizo un usuario, o el sistema si `usuario_id` es null). Una
 * operación = un evento. Inmutable: no se edita ni se borra (sin rutas DELETE). Lo escribe solo RegistroActividad.
 */
class Actividad extends Model
{
    use Inmutable;

    public const UPDATED_AT = null;

    protected $table = 'actividad';

    protected $fillable = ['usuario_id', 'tipo', 'accion', 'resumen', 'detalle', 'tabla', 'registro_id', 'importante'];

    protected function casts(): array
    {
        return [
            'tipo' => TipoActividad::class,
            'importante' => 'boolean',
            'registro_id' => 'integer',
        ];
    }

    public function usuario(): BelongsTo
    {
        return $this->belongsTo(User::class, 'usuario_id');
    }
}
