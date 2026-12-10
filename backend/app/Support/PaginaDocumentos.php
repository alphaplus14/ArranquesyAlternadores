<?php

namespace App\Support;

/**
 * S-124 (RF-17, RF-18): página de los documentos con saldo de una cuenta. Antiguedad ya calculó el pendiente con TODOS
 * los documentos; aquí solo se filtra, se corta y se suma lo filtrado, así paginar nunca cambia una cifra.
 */
final class PaginaDocumentos
{
    /** Datos de la página; una página fuera de rango cae en la última. */
    public static function datos(int $total, int $porPagina, int $pagina): array
    {
        $ultima = max(1, (int) ceil($total / $porPagina));

        return ['current_page' => min(max(1, $pagina), $ultima), 'last_page' => $ultima, 'per_page' => $porPagina, 'total' => $total];
    }

    /**
     * @param  list<array<string, mixed>>  $documentos  en el orden de Antiguedad (lo que vence antes primero)
     * @param  array{estado?: string|null, q?: string|null}  $filtros  estado: todas|vencidas|por_vencer
     * @return array{documentos: list<array<string, mixed>>, paginacion: array<string, int>, pendiente_filtrado: string}
     */
    public static function de(array $documentos, array $filtros, int $porPagina, int $pagina): array
    {
        $estado = $filtros['estado'] ?? 'todas';
        $q = mb_strtolower(trim((string) ($filtros['q'] ?? '')));

        $filtrados = array_values(array_filter($documentos, function (array $d) use ($estado, $q) {
            if (($estado === 'vencidas' && $d['dias_vencido'] <= 0) || ($estado === 'por_vencer' && $d['dias_vencido'] > 0)) {
                return false;
            }
            if ($q === '') {
                return true;
            }
            $numero = (string) ($d['numero_documento'] ?? '');
            $tipo = ['factura' => 'Factura', 'remision' => 'Remisión'][$d['tipo'] ?? ''] ?? 'Venta';
            $nombre = $d['documento'] ?? $tipo.' '.($numero !== '' ? $numero : '#'.$d['id']);

            return str_contains(mb_strtolower($nombre), $q) || str_contains(mb_strtolower($numero), $q);
        }));

        $paginacion = self::datos(count($filtrados), $porPagina, $pagina);

        return [
            'documentos' => array_slice($filtrados, ($paginacion['current_page'] - 1) * $porPagina, $porPagina),
            'paginacion' => $paginacion,
            'pendiente_filtrado' => array_reduce($filtrados, fn (string $s, array $d) => bcadd($s, (string) $d['pendiente'], 2), '0.00'),
        ];
    }
}
