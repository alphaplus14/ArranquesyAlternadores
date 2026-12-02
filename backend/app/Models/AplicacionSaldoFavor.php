<?php

namespace App\Models;

use App\Models\Concerns\Inmutable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * RF-15 (S-140): parte de un saldo a favor aplicada después a una factura o remisión. No mueve la
 * caja (el dinero ya entró con su recibo). Inmutable.
 */
class AplicacionSaldoFavor extends Model
{
    use Inmutable;

    public const UPDATED_AT = null;

    protected $table = 'aplicaciones_saldo_favor';

    protected $fillable = ['cliente_id', 'abono_id', 'venta_id', 'valor', 'fecha', 'usuario_id'];

    protected function casts(): array
    {
        return ['fecha' => 'date:Y-m-d', 'valor' => 'decimal:2'];
    }

    public function venta(): BelongsTo
    {
        return $this->belongsTo(Venta::class);
    }
}
