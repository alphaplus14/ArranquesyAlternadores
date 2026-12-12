<?php

namespace App\Observers\Actividad;

use App\Enums\TipoActividad;
use App\Models\Configuracion;
use App\Services\RegistroActividad;
use App\Support\FrasesActividad as F;

/**
 * S-180: cualquier cambio de la configuración del negocio (stock mínimo general, días sin movimiento, meta, base de caja,
 * vigencias de la caja). Importante siempre. Crear la fila con su valor por defecto (firstOrCreate) no es un cambio: el
 * evento sale cuando cambia el valor.
 */
class ConfiguracionObserver
{
    public function __construct(private readonly RegistroActividad $registro) {}

    public function updated(Configuracion $c): void
    {
        if (! $c->wasChanged('valor')) {
            return;
        }
        $antes = $c->getOriginal('valor');
        $despues = $c->valor;

        $resumen = match ($c->clave) {
            Configuracion::STOCK_MINIMO_GENERAL => 'cambió el stock mínimo general de '.$this->minimo($antes).' a '.$this->minimo($despues),
            Configuracion::DIAS_SIN_MOVIMIENTO => "cambió los días sin movimiento del panel de {$antes} a {$despues}",
            Configuracion::META_VENTA_DIARIA => 'cambió la meta de venta diaria de '.F::pesos($antes).' a '.F::pesos($despues),
            Configuracion::BASE_CAJA => 'cambió la base de caja de '.F::pesos($antes).' a '.F::pesos($despues),
            Configuracion::CUADRE_POR_REGISTRO_DESDE => $this->vigencia('el cuadre de caja por registro', $antes, $despues),
            Configuracion::META_SIN_RECAUDOS_DESDE => $this->vigencia('la meta del día sin recaudos', $antes, $despues),
            default => 'cambió un valor de la configuración',
        };

        $this->registro->registrar(TipoActividad::Configuracion, 'edito', $resumen, 'configuraciones', $c->id, importante: true);
    }

    private function minimo(?string $valor): string
    {
        return $valor === null || $valor === '' ? 'sin mínimo' : $valor;
    }

    private function vigencia(string $que, ?string $antes, ?string $despues): string
    {
        return match (true) {
            $despues === null || $despues === '' => "quitó la fecha de inicio de {$que}",
            $antes === null || $antes === '' => "fijó el inicio de {$que} el ".F::fecha($despues),
            default => "cambió el inicio de {$que} del ".F::fecha($antes).' al '.F::fecha($despues),
        };
    }
}
