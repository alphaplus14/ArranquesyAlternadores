<?php

namespace App\Models;

use App\Models\Concerns\Inmutable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** RF-15 (S-140): anulación completa de un recibo de abono, con motivo, usuario y fecha. Inmutable. */
class ReciboAnulacion extends Model
{
    use Inmutable;

    public const UPDATED_AT = null;

    protected $table = 'recibo_anulaciones';

    protected $fillable = ['recibo_id', 'motivo', 'usuario_id'];

    public function recibo(): BelongsTo
    {
        return $this->belongsTo(ReciboAbono::class, 'recibo_id');
    }

    public function usuario(): BelongsTo
    {
        return $this->belongsTo(User::class, 'usuario_id');
    }
}
