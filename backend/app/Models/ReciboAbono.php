<?php

namespace App\Models;

use App\Models\Concerns\Inmutable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;

/**
 * RF-15 (S-140): un pago del cliente repartido en varias aplicaciones (filas de abonos_clientes con
 * este recibo_id; la de saldo a favor lleva venta_id NULL). Inmutable: se anula completo con un
 * movimiento nuevo (ReciboAnulacion).
 */
class ReciboAbono extends Model
{
    use Inmutable;

    public const UPDATED_AT = null;

    protected $table = 'recibos_abono';

    protected $fillable = ['cliente_id', 'fecha', 'valor', 'cuenta_pago_id', 'referencia', 'nota', 'usuario_id'];

    protected function casts(): array
    {
        return ['fecha' => 'date:Y-m-d', 'valor' => 'decimal:2'];
    }

    public function cliente(): BelongsTo
    {
        return $this->belongsTo(Cliente::class);
    }

    public function cuenta(): BelongsTo
    {
        return $this->belongsTo(CuentaPago::class, 'cuenta_pago_id');
    }

    public function usuario(): BelongsTo
    {
        return $this->belongsTo(User::class, 'usuario_id');
    }

    public function aplicaciones(): HasMany
    {
        return $this->hasMany(AbonoCliente::class, 'recibo_id');
    }

    public function anulacion(): HasOne
    {
        return $this->hasOne(ReciboAnulacion::class, 'recibo_id');
    }
}
