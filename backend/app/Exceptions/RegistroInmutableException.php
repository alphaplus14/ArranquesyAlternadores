<?php

namespace App\Exceptions;

use App\Support\NombreModelo;
use LogicException;

/**
 * RF-07 / RF-11: ventas, reversos, movimientos y auditoría no se editan ni se borran.
 * S-160: el mensaje llega a la pantalla (409): explica qué pasó y qué hacer, sin nombrar la clase.
 */
class RegistroInmutableException extends LogicException
{
    /**
     * @param  string  $accion  verbo en infinitivo: «editar» o «borrar».
     * @param  string|null  $queHacer  qué hacer en su lugar; por defecto, anular con un motivo.
     */
    public static function para(object $modelo, string $accion, ?string $queHacer = null): self
    {
        [$nombre, $femenino] = NombreModelo::demostrativo($modelo::class);
        $guardado = $femenino ? 'guardada' : 'guardado';
        $queHacer ??= 'Si hay un error, '.($femenino ? 'anúlela' : 'anúlelo').' con un motivo.';

        return new self(ucfirst($nombre)." no se puede {$accion}: queda {$guardado} tal como se registró. {$queHacer}");
    }
}
