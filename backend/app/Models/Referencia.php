<?php

namespace App\Models;

use App\Enums\Calidad;
use App\Models\Concerns\Auditable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Facades\DB;

/**
 * RF-01 / RF-02. `existencia` no es asignable en masa: solo la cambian los servicios de inventario.
 * S-23: no hay marcas; las referencias de un repuesto se distinguen por código, proveedor y calidad.
 * S-25: codigo_fabricante = código de barras o QR del producto (opcional, único por proveedor).
 * S-26: `activo` tampoco es asignable en masa: solo lo cambia ReferenciaService (desactivar/reactivar).
 */
class Referencia extends Model
{
    use Auditable, HasFactory;

    protected $table = 'referencias';

    /** Marca interna entre `saving` y `saved`: se editaron datos de la referencia (no existencia). No es columna. */
    public bool $datosEditados = false;

    /** S-130: el costo inicial no viaja en ventas, escaneo ni búsqueda (S-71); solo se lee donde se adjunta el costo. */
    protected $hidden = ['costo_inicial'];

    protected $fillable = [
        'codigo_referencia', 'codigo_fabricante', 'calidad', 'proveedor_id', 'categoria_id',
        'codigo_universal_id', 'descripcion', 'precio_venta', 'iva_venta_porcentaje',
        'costo_inicial', // S-130: solo al CREAR (ReferenciaRequest no lo acepta al editar)
        'stock_minimo', // RF-22: null = usa el general; 0 = no maneja mínimo
    ];

    /** InnoDB no indexa palabras más cortas que innodb_ft_min_token_size (3 por defecto). */
    private const LARGO_MINIMO_FULLTEXT = 3;

    /**
     * Lista de stopwords por defecto de InnoDB (INFORMATION_SCHEMA.INNODB_FT_DEFAULT_STOPWORD).
     * No están en el índice: exigirlas con FULLTEXT dejaría por fuera filas que sí las tienen.
     */
    private const STOPWORDS_INNODB = [
        'a', 'about', 'an', 'are', 'as', 'at', 'be', 'by', 'com', 'de', 'en', 'for', 'from', 'how',
        'i', 'in', 'is', 'it', 'la', 'of', 'on', 'or', 'that', 'the', 'this', 'to', 'was', 'what',
        'when', 'where', 'who', 'will', 'with', 'und', 'www',
    ];

    protected function casts(): array
    {
        return [
            'calidad' => Calidad::class, // S-23: fino, genérico o null
            'precio_venta' => 'decimal:2',
            'costo_inicial' => 'decimal:2',
            'iva_venta_porcentaje' => 'decimal:2', // RF-14 / S-15: 19, o 0 = sin IVA
            'existencia' => 'integer',
            'activo' => 'boolean',
            'stock_minimo' => 'integer',
            'editada_en' => 'datetime',
        ];
    }

    /**
     * S-15, S-150: el IVA de venta nace en 19 también en el objeto recién creado (la columna ya trae `default 19`, pero
     * Eloquent no relee los defectos y la respuesta del alta llevaba null, que el frontend leía como 0 % = sin IVA).
     */
    protected $attributes = ['activo' => true, 'iva_venta_porcentaje' => 19];

    /**
     * Orden «más recientemente editados» (Inventario): `editada_en` se fija al crear y al guardar
     * cambios en los DATOS de la referencia. Los cambios de existencia (increment de InventarioService
     * no dispara eventos) y los de updated_at no cuentan, y no se audita (no es un dato del negocio).
     */
    protected static function booted(): void
    {
        static::saving(function (Referencia $r) {
            $datos = array_diff(array_keys($r->getDirty()), ['existencia', 'updated_at', 'editada_en']);
            // No se confía en wasChanged('editada_en'): el timestamp es de segundos y una segunda edición en el
            // mismo segundo lo deja igual, aunque los datos sí cambiaron.
            $r->datosEditados = ! $r->exists || $datos !== [];
            if ($r->datosEditados) {
                $r->editada_en = now();
            }
        });

        // La edición de una hija mueve a su universal (y al anterior, si cambió) en el orden «editados».
        // Con query builder: no dispara eventos ni auditoría, y el increment de existencia no pasa por aquí.
        static::saved(function (Referencia $r) {
            if (! $r->datosEditados) {
                return;
            }
            $r->datosEditados = false;
            $ids = array_filter(array_unique([$r->codigo_universal_id, $r->getPrevious()['codigo_universal_id'] ?? null]));
            if ($ids !== []) {
                DB::table('codigos_universales')->whereIn('id', $ids)->update(['updated_at' => now()]);
            }
        });
    }

    protected function camposSinAuditoria(): array
    {
        return ['editada_en'];
    }

    /** S-26 / RF-11: la creación también queda en auditoría (admin y logística crean). */
    protected function auditaCreacion(): bool
    {
        return true;
    }

    /** S-26: solo las referencias activas (listado, búsqueda, agotados, escaneo). */
    public function scopeActivas($query)
    {
        return $query->where('referencias.activo', true);
    }

    /**
     * S-31 / S-25: referencias cuyo código del proveedor o del fabricante es exactamente $codigo
     * (sin espacios en los extremos; la intercalación utf8mb4_unicode_ci ignora mayúsculas). Cada
     * columna tiene índice simple: MySQL resuelve el OR con index_merge (union), sin recorrer la tabla.
     */
    public function scopePorCodigoProveedor($query, string $codigo)
    {
        $codigo = trim($codigo);

        return $query->where(fn ($q) => $q->where('referencias.codigo_referencia', $codigo)->orWhere('referencias.codigo_fabricante', $codigo));
    }

    public function proveedor(): BelongsTo
    {
        return $this->belongsTo(Proveedor::class);
    }

    public function categoria(): BelongsTo
    {
        return $this->belongsTo(Categoria::class);
    }

    public function codigoUniversal(): BelongsTo
    {
        return $this->belongsTo(CodigoUniversal::class);
    }

    public function unidades(): HasMany
    {
        return $this->hasMany(Unidad::class);
    }

    /**
     * RF-12 / búsqueda: prefijo del código de referencia (usa el índice) o descripción que
     * contenga TODAS las palabras, cada una como comienzo de palabra (FULLTEXT en modo booleano,
     * "+alternador* +hilux*"). Ordena primero lo que coincide por código y luego por relevancia.
     *
     * - Los operadores del modo booleano (+ - * " ( ) < > ~ @ …) se descartan: solo quedan letras
     *   y dígitos. Mayúsculas y tildes no importan (collation utf8mb4_unicode_ci).
     * - Las stopwords de InnoDB («de», «la», «en»…) no están en el índice y son relleno: se
     *   ignoran ("motor de arranque" = "motor arranque"), salvo que la búsqueda solo tenga eso.
     * - Las palabras de menos de 3 letras tampoco están en el índice ("mazda 6", "b 2600"): se
     *   exigen como comienzo de palabra con REGEXP '\bpalabra' sobre las filas que ya filtró el
     *   FULLTEXT (un LIKE '%6%' también traería "B 2600").
     */
    public function scopeBuscarTexto(Builder $query, string $q): Builder
    {
        $q = trim($q);
        if ($q === '') {
            return $query;
        }

        $palabras = array_values(array_unique(array_filter(
            preg_split('/[^\p{L}\p{N}]+/u', mb_strtolower($q)) ?: [],
            fn (string $p) => $p !== '',
        )));
        $sinStopwords = array_diff($palabras, self::STOPWORDS_INNODB);
        $palabras = $sinStopwords !== [] ? array_values($sinStopwords) : $palabras;
        $indexables = array_filter($palabras, fn (string $p) => mb_strlen($p) >= self::LARGO_MINIMO_FULLTEXT
            && ! in_array($p, self::STOPWORDS_INNODB, true));
        $fueraDelIndice = array_diff($palabras, $indexables);
        $booleana = implode(' ', array_map(fn (string $p) => '+'.$p.'*', $indexables));

        $prefijoCodigo = addcslashes($q, '%_\\').'%';
        $match = 'MATCH(referencias.descripcion) AGAINST(? IN BOOLEAN MODE)';

        $query->where(function (Builder $w) use ($q, $prefijoCodigo, $palabras, $booleana, $fueraDelIndice, $match) {
            $w->where('referencias.codigo_referencia', 'like', $prefijoCodigo)
                // S-25: el código de barras del fabricante, exacto (índice simple).
                ->orWhere('referencias.codigo_fabricante', $q);
            if ($palabras !== []) {
                $w->orWhere(function (Builder $d) use ($booleana, $fueraDelIndice, $match) {
                    if ($booleana !== '') {
                        $d->whereRaw($match, [$booleana]);
                    }
                    // Solo letras y dígitos: no hay metacaracteres de regex que escapar.
                    foreach ($fueraDelIndice as $palabra) {
                        $d->whereRaw("REGEXP_LIKE(referencias.descripcion, ?, 'i')", ['\\b'.$palabra]);
                    }
                });
            }
        });

        $query->orderByRaw('referencias.codigo_referencia LIKE ? DESC', [$prefijoCodigo]);
        if ($booleana !== '') {
            $query->orderByRaw($match.' DESC', [$booleana]);
        }

        return $query->orderBy('referencias.codigo_referencia');
    }
}
