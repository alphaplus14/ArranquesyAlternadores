<?php

namespace App\Support;

use App\Enums\GrupoCaja;
use App\Models\Categoria;
use App\Models\CodigoUniversal;
use App\Models\Propietario;
use App\Models\Proveedor;

/**
 * S-168: piezas de texto del historial de actividad, para personal no técnico (regla 22): dinero como «$ 450.000»,
 * nombres de campo como en Auditoría (frontend `auditoriaCampos.ts`) y valores legibles. Nunca un nombre de columna.
 */
final class FrasesActividad
{
    /** Los mismos nombres que muestra Auditoría (frontend/src/paginas/admin/auditoriaCampos.ts). */
    private const CAMPOS = [
        'codigo_referencia' => 'Referencia',
        'codigo_fabricante' => 'Código de fabricante',
        'codigo' => 'Código',
        'calidad' => 'Calidad',
        'descripcion' => 'Descripción',
        'precio_venta' => 'Precio de venta',
        'iva_venta_porcentaje' => 'IVA de venta',
        'stock_minimo' => 'Stock mínimo',
        'proveedor_id' => 'Proveedor',
        'categoria_id' => 'Categoría',
        'codigo_universal_id' => 'Código universal',
        'costo_inicial' => 'Costo inicial',
        'nombre' => 'Nombre',
        'nombre_producto' => 'Nombre del producto',
        'nit' => 'NIT',
        'dv' => 'Dígito de verificación',
        'asesor' => 'Asesor',
        'plazo_dias' => 'Plazo (días)',
        'documento' => 'Documento',
        'telefono' => 'Teléfono',
        'admite_codigo_universal' => 'Admite código universal',
        'name' => 'Nombre',
        'usuario' => 'Usuario',
        'password' => 'Contraseña',
        'rol' => 'Rol',
        'activo' => 'Activo',
        'activa' => 'Activa',
        'tipo' => 'Tipo',
        'grupo' => 'Grupo',
        'paga_proveedores' => 'Paga a proveedores',
        'propietario_id' => 'Dueño',
    ];

    private const DINERO = ['precio_venta', 'costo_inicial'];

    private const PORCENTAJE = ['iva_venta_porcentaje'];

    private const SI_NO = ['activo', 'activa', 'admite_codigo_universal', 'paga_proveedores'];

    private const ROLES = ['admin' => 'Administrador', 'logistica' => 'Logística', 'mostrador' => 'Mostrador', 'contable' => 'Contable'];

    private const LISTAS = [
        'calidad' => ['fino' => 'Fino', 'generico' => 'Genérico'],
        'tipo' => ['efectivo' => 'Efectivo', 'banco' => 'Banco', 'datafono' => 'Datáfono', 'billetera' => 'Billetera'],
    ];

    /** Campo de id => [modelo, columna con el nombre]. Se resuelve solo al editar (pocas veces): una consulta por id. */
    private const IDS = [
        'proveedor_id' => [Proveedor::class, 'nombre'],
        'categoria_id' => [Categoria::class, 'nombre'],
        'codigo_universal_id' => [CodigoUniversal::class, 'codigo'],
        'propietario_id' => [Propietario::class, 'nombre'],
    ];

    /** «$ 450.000» (al peso; negativo «−$ 1.000»). */
    public static function pesos(mixed $valor): string
    {
        $n = round((float) $valor);

        return ($n < 0 ? '−$ ' : '$ ').number_format(abs($n), 0, ',', '.');
    }

    /** «1 producto», «3 productos». */
    public static function cantidad(int $n, string $uno, string $varios): string
    {
        return number_format($n, 0, ',', '.').' '.($n === 1 ? $uno : $varios);
    }

    /** '2026-12-07' → '07/12/2026'. */
    public static function fecha(?string $fecha): string
    {
        if ($fecha === null || ! preg_match('/^(\d{4})-(\d{2})-(\d{2})/', $fecha, $m)) {
            return (string) $fecha;
        }

        return "{$m[3]}/{$m[2]}/{$m[1]}";
    }

    /** «. Motivo: valor errado», o nada si no hay motivo. */
    public static function motivo(?string $motivo): string
    {
        $motivo = trim((string) $motivo);

        return $motivo === '' ? '' : '. Motivo: '.$motivo;
    }

    public static function rol(mixed $rol): string
    {
        $valor = $rol instanceof \BackedEnum ? $rol->value : (string) $rol;

        return self::ROLES[$valor] ?? $valor;
    }

    public static function etiquetaCampo(string $campo): string
    {
        return self::CAMPOS[$campo] ?? ucfirst(str_replace('_', ' ', preg_replace('/_id$/', '', $campo)));
    }

    /** Un valor guardado, para leer: dinero, porcentaje, sí/no, rol, listas cerradas y nombres de los ids. */
    public static function valor(string $campo, mixed $valor): string
    {
        if ($valor instanceof \BackedEnum) {
            $valor = $valor->value;
        }
        if ($valor === null || $valor === '') {
            return $campo === 'stock_minimo' ? 'el general' : '(vacío)';
        }
        if (in_array($campo, self::SI_NO, true)) {
            return in_array($valor, [true, 1, '1', 'true'], true) ? 'Sí' : 'No';
        }
        if (in_array($campo, self::DINERO, true)) {
            return self::pesos($valor);
        }
        if (in_array($campo, self::PORCENTAJE, true)) {
            return rtrim(rtrim(number_format((float) $valor, 2, ',', '.'), '0'), ',').' %';
        }
        if ($campo === 'rol') {
            return self::rol($valor);
        }
        if ($campo === 'grupo') {
            return GrupoCaja::tryFrom((string) $valor)?->nombre() ?? (string) $valor;
        }
        if (isset(self::LISTAS[$campo][(string) $valor])) {
            return self::LISTAS[$campo][(string) $valor];
        }
        if (isset(self::IDS[$campo])) {
            [$modelo, $columna] = self::IDS[$campo];

            return (string) ($modelo::query()->whereKey($valor)->value($columna) ?? "#{$valor}");
        }

        return is_scalar($valor) ? (string) $valor : json_encode($valor, JSON_UNESCAPED_UNICODE);
    }

    /** «Precio de venta: $ 85.000 → $ 90.000». La contraseña nunca lleva valores. */
    public static function cambio(string $campo, mixed $antes, mixed $despues): string
    {
        if ($campo === 'password') {
            return 'Contraseña: cambiada';
        }

        return self::etiquetaCampo($campo).': '.self::valor($campo, $antes).' → '.self::valor($campo, $despues);
    }
}
