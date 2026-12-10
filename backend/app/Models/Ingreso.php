<?php

namespace App\Models;

use App\Enums\EstadoIngreso;
use App\Enums\FormaPago;
use App\Enums\TipoIngreso;
use App\Exceptions\RegistroInmutableException;
use App\Models\Concerns\Auditable;
use App\Support\TotalesIngreso;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

/**
 * RF-05 / RF-09. RF-04: remisión o factura, las dos digitadas a mano. Al confirmar queda quién
 * confirmó y el total (RF-16). diferencia_aceptada y diferencia_motivo se conservan para RF-19.
 * RF-16: forma de pago y vencimiento digitado. RF-11: cada edición queda en la auditoría.
 * Confirmado, el ingreso ya no se edita ni se borra (sus unidades y movimientos dependen de él).
 * RF-19: única excepción, el factura_id de una remisión confirmada, y solo mientras la factura
 * que se liga o se desliga está en borrador (lo hace IngresoService, auditado).
 * RF-28 (S-58): la otra excepción es la corrección de un ingreso confirmado, que solo hace
 * IngresoService::corregir marcando la instancia con permitirCorreccion() (auditada).
 */
class Ingreso extends Model
{
    use Auditable;

    protected $table = 'ingresos';

    protected $fillable = [
        'tipo', 'forma_pago', 'proveedor_id', 'numero_documento', 'fecha', 'vence_el',
        'descuento_documento', 'descuento_documento_porcentaje', 'usuario_id',
    ];

    protected $attributes = ['forma_pago' => 'contado'];

    /** RF-28: solo IngresoService::corregir la enciende, en la instancia que corrige. */
    private bool $enCorreccion = false;

    protected function casts(): array
    {
        return [
            'tipo' => TipoIngreso::class,
            'forma_pago' => FormaPago::class,
            'estado' => EstadoIngreso::class,
            'fecha' => 'date',
            'vence_el' => 'date',
            'descuento_documento' => 'decimal:2',
            'descuento_documento_porcentaje' => 'decimal:2',
            'total' => 'decimal:2',
            'diferencia_aceptada' => 'boolean',
            'saldo_inicial' => 'boolean', // S-169
            'confirmado_at' => 'datetime',
        ];
    }

    protected static function booted(): void
    {
        // Solo se permite el paso de borrador a confirmado; después, nada (ni total, forma de pago
        // ni vencimiento).
        static::updating(function (Ingreso $ingreso) {
            if ($ingreso->getOriginal('estado') === EstadoIngreso::Confirmado && ! $ingreso->enCorreccion && ! $ingreso->esCambioDeVinculo()) {
                throw RegistroInmutableException::para($ingreso, 'editar', 'Ya está confirmado: si hay un error, use «Corregir» con un motivo.');
            }
        });

        static::deleting(function (Ingreso $ingreso) {
            if ($ingreso->getOriginal('estado') === EstadoIngreso::Confirmado) {
                throw RegistroInmutableException::para($ingreso, 'borrar', 'Ya está confirmado: si hay un error, use «Corregir» con un motivo.');
            }
        });
    }

    public function proveedor(): BelongsTo
    {
        return $this->belongsTo(Proveedor::class);
    }

    public function usuario(): BelongsTo
    {
        return $this->belongsTo(User::class, 'usuario_id');
    }

    /** Quien confirmó el ingreso. */
    public function confirmadoPor(): BelongsTo
    {
        return $this->belongsTo(User::class, 'confirmado_por');
    }

    public function items(): HasMany
    {
        return $this->hasMany(IngresoItem::class);
    }

    /** RF-28: correcciones hechas a este ingreso confirmado. */
    public function correcciones(): HasMany
    {
        return $this->hasMany(IngresoCorreccion::class);
    }

    /** RF-28: permite editar este ingreso confirmado. Solo la llama IngresoService::corregir. */
    public function permitirCorreccion(): static
    {
        $this->enCorreccion = true;

        return $this;
    }

    /** RF-19: la factura que cubre esta remisión. */
    public function factura(): BelongsTo
    {
        return $this->belongsTo(Ingreso::class, 'factura_id');
    }

    /** RF-19: las remisiones que cubre esta factura. */
    public function remisiones(): HasMany
    {
        return $this->hasMany(Ingreso::class, 'factura_id');
    }

    /**
     * RF-19: en una remisión confirmada solo cambia factura_id, y la factura de antes y la de
     * después (la que exista) siguen en borrador. Se leen de la base, no de relaciones en memoria.
     */
    private function esCambioDeVinculo(): bool
    {
        if ($this->tipo !== TipoIngreso::Remision
            || array_diff(array_keys($this->getDirty()), ['factura_id', 'updated_at']) !== []) {
            return false;
        }

        $facturas = array_filter([$this->getOriginal('factura_id'), $this->factura_id]);

        return Ingreso::query()->whereKey($facturas)->where('estado', '!=', EstadoIngreso::Borrador)->doesntExist();
    }

    /**
     * RF-09 (ajuste) / S-22: totales con el descuento del documento prorrateado antes del IVA.
     * Si el descuento se digitó en %, manda el % (los pesos se recalculan con las líneas).
     * Usa la relación items (cargarla antes para no repetir consultas). El cálculo vive solo en
     * TotalesIngreso.
     */
    public function totales(): TotalesIngreso
    {
        return TotalesIngreso::calcular($this->items, $this->descuento_documento, $this->descuento_documento_porcentaje);
    }

    /** Total del documento con lo digitado, redondeado al peso (ver TotalesIngreso). */
    public function totalCalculado(): string
    {
        return $this->totales()->total;
    }

    public function esCredito(): bool
    {
        return $this->forma_pago === FormaPago::Credito;
    }

    /** RF-04: el número del documento se guarda recortado y con un solo espacio entre partes. */
    public static function normalizarNumero(string $numero): string
    {
        return preg_replace('/\s+/u', ' ', trim($numero));
    }

    public function esBorrador(): bool
    {
        return $this->estado === EstadoIngreso::Borrador;
    }
}
