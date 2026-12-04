<?php

namespace App\Models;

use App\Models\Concerns\Inmutable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasOne;

/**
 * RF-25 (S-49, S-53): cierre de caja de un día, con los valores calculados al cerrarlo. Inmutable.
 * Desde la apertura diaria: efectivo_esperado = apertura + efectivo neto del día; saldo_anterior
 * repite la apertura y saldo_acumulado el efectivo esperado (columnas viejas, que en los cierres
 * anteriores guardan el saldo encadenado de antes y no se reescriben; apertura es NULL en esos).
 * El vigente de una fecha es el que no tiene reapertura (scope vigentes).
 * S-143: la apertura es la base de caja y efectivo_contado es todo el cajón: esperado = apertura + neto y
 * diferencia = contado − esperado. `base` (S-98) quedó solo para leer los cierres de S-98, que la guardaron
 * aparte (diferencia = (contado − base) − esperado); los cierres nuevos guardan 0. Ya no hay arrastre.
 */
class CierreCaja extends Model
{
    use Inmutable;

    public $timestamps = false;

    protected $table = 'cierres_caja';

    protected $fillable = [
        'fecha', 'apertura', 'base', 'efectivo_contado', 'efectivo_esperado', 'diferencia', 'saldo_anterior',
        'saldo_acumulado', 'observacion', 'usuario_id', 'cerrado_at',
    ];

    protected function casts(): array
    {
        return [
            'fecha' => 'date:Y-m-d',
            'apertura' => 'decimal:2',
            'base' => 'decimal:2',
            'efectivo_contado' => 'decimal:2',
            'efectivo_esperado' => 'decimal:2',
            'diferencia' => 'decimal:2',
            'saldo_anterior' => 'decimal:2',
            'saldo_acumulado' => 'decimal:2',
            'cerrado_at' => 'datetime',
        ];
    }

    /** Efectivo para el cuadre = contado − base (la base es 0 en los cierres de S-143: es el contado). */
    public function paraCuadre(): string
    {
        return bcsub((string) $this->efectivo_contado, (string) ($this->base ?? 0), 2);
    }

    public function scopeVigentes(Builder $q): Builder
    {
        return $q->whereDoesntHave('reapertura');
    }

    public function usuario(): BelongsTo
    {
        return $this->belongsTo(User::class, 'usuario_id');
    }

    public function reapertura(): HasOne
    {
        return $this->hasOne(CierreReapertura::class, 'cierre_id');
    }
}
