<?php

namespace App\Services;

use App\Enums\TipoActividad;
use App\Models\Actividad;
use Illuminate\Support\Facades\Auth;

/**
 * S-168: único punto que escribe el historial de actividad. Lo llaman los observadores (registrados en
 * ActividadServiceProvider) y, cuando una operación escribe varias filas, el servicio de esa operación al final de su
 * transacción: así una operación deja UN evento. El insert va por la misma conexión, dentro de la transacción en curso:
 * si la operación se deshace, el evento también.
 *
 * `callando()` apaga el registro mientras corre una operación compuesta (p. ej. «Quitar todas»): sus pasos no dejan
 * eventos sueltos y el servicio registra uno solo al terminar.
 */
class RegistroActividad
{
    private const LARGO_RESUMEN = 255;

    private const LARGO_DETALLE = 4000;

    private int $silencio = 0;

    /**
     * @param  int|null|false  $usuarioId  quien hizo la operación; null = el sistema; false (por defecto) = quien tiene la sesión.
     */
    public function registrar(
        TipoActividad $tipo,
        string $accion,
        string $resumen,
        string $tabla,
        ?int $registroId = null,
        bool $importante = false,
        ?string $detalle = null,
        int|null|false $usuarioId = false,
    ): ?Actividad {
        if ($this->silencio > 0) {
            return null;
        }

        $detalle = $detalle === null || trim($detalle) === '' ? null : mb_strimwidth(trim($detalle), 0, self::LARGO_DETALLE, '…');

        return Actividad::create([
            'usuario_id' => $usuarioId === false ? Auth::id() : $usuarioId,
            'tipo' => $tipo,
            'accion' => mb_substr($accion, 0, 30),
            'resumen' => mb_strimwidth(trim($resumen), 0, self::LARGO_RESUMEN, '…'),
            'detalle' => $detalle,
            'tabla' => $tabla,
            'registro_id' => $registroId,
            'importante' => $importante,
        ]);
    }

    /**
     * Las migraciones no son actividad de nadie (y algunas crean filas con Eloquent antes de que exista la tabla): el
     * proveedor pausa el registro entre MigrationsStarted y MigrationsEnded. Así el historial empieza vacío tras desplegar.
     */
    public function pausar(): void
    {
        $this->silencio++;
    }

    public function reanudar(): void
    {
        $this->silencio = max(0, $this->silencio - 1);
    }

    /** true mientras corre una operación compuesta: quien arma un evento caro (consultas) lo omite antes de armarlo. */
    public function callado(): bool
    {
        return $this->silencio > 0;
    }

    /**
     * Corre `$operacion` sin registrar eventos (los observadores callan). Quien llama registra después el evento único.
     *
     * @template T
     *
     * @param  callable(): T  $operacion
     * @return T
     */
    public function callando(callable $operacion): mixed
    {
        $this->silencio++;
        try {
            return $operacion();
        } finally {
            $this->silencio--;
        }
    }
}
