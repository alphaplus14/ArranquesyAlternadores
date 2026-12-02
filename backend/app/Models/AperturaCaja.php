<?php

namespace App\Models;

use App\Models\Concerns\Auditable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * RF-25 (S-49, S-84): apertura MANUAL de la caja de un día. HISTORICA desde S-143: la apertura es siempre
 * la base de caja y ya no se registra ni se lee esta tabla (sin rutas ni servicio que escriban en ella). Se
 * conservan las filas de antes, auditadas, y el modelo para consultarlas. No se borra.
 */
class AperturaCaja extends Model
{
    use Auditable;

    protected $table = 'aperturas_caja';

    protected $fillable = ['fecha', 'valor', 'motivo', 'usuario_id'];

    protected function casts(): array
    {
        return [
            'fecha' => 'date:Y-m-d',
            'valor' => 'decimal:2',
        ];
    }

    protected function auditaCreacion(): bool
    {
        return true;
    }

    public function usuario(): BelongsTo
    {
        return $this->belongsTo(User::class, 'usuario_id');
    }
}
