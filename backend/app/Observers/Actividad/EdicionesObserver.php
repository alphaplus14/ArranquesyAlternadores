<?php

namespace App\Observers\Actividad;

use App\Enums\TipoActividad;
use App\Models\Categoria;
use App\Models\CategoriaCaja;
use App\Models\Cliente;
use App\Models\CodigoUniversal;
use App\Models\CuentaPago;
use App\Models\Empleado;
use App\Models\Propietario;
use App\Models\Proveedor;
use App\Models\Referencia;
use App\Models\User;
use App\Services\RegistroActividad;
use App\Support\FrasesActividad as F;
use Illuminate\Database\Eloquent\Model;

/**
 * S-168: altas, ediciones, desactivaciones y borrados de los registros con `Auditable` (RF-11) que son datos del negocio:
 * referencias y universales (inventario), proveedores, categorías, clientes, cuentas de pago, dueños y categorías de caja
 * (catálogo), empleados y usuarios. Un guardado = un evento, con los campos cambiados (antes → después) en el detalle y los
 * nombres de campo que usa Auditoría. Los campos que no son del negocio (existencia, preferencias, la marca de
 * actividad vista…) no cuentan: un guardado solo con ellos no deja evento.
 */
class EdicionesObserver
{
    /** Campos que nunca cuentan como edición. */
    private const IGNORADOS = ['created_at', 'updated_at', 'remember_token', 'editada_en', 'existencia', 'preferencias', 'actividad_vista_id'];

    public function __construct(private readonly RegistroActividad $registro) {}

    public function created(Model $modelo): void
    {
        $d = $this->descriptor($modelo);
        if (! $d['crea']) {
            return;
        }

        $this->registro->registrar(
            $d['tipo'], 'creo', "creó {$d['nombre']} {$d['titular']}", $modelo->getTable(), $modelo->getKey(),
            detalle: $this->detalleCreacion($modelo),
        );
    }

    public function updated(Model $modelo): void
    {
        $campos = array_values(array_diff(array_keys($modelo->getChanges()), self::IGNORADOS));
        if ($campos === []) {
            return;
        }

        $d = $this->descriptor($modelo);
        $detalle = implode("\n", array_map(fn (string $c) => F::cambio($c, $modelo->getOriginal($c), $modelo->getAttribute($c)), $campos));
        [$accion, $resumen, $importante] = $this->queCambio($modelo, $campos, $d);

        $this->registro->registrar($d['tipo'], $accion, $resumen, $modelo->getTable(), $modelo->getKey(), importante: $importante, detalle: $detalle);
    }

    public function deleted(Model $modelo): void
    {
        $d = $this->descriptor($modelo);

        $this->registro->registrar($d['tipo'], 'borro', "borró {$d['nombre']} {$d['titular']}", $modelo->getTable(), $modelo->getKey(), importante: true);
    }

    /**
     * Acción, resumen e importancia. Importantes (S-168): cambios de precio, desactivaciones y, en usuarios, rol,
     * contraseña y estado.
     *
     * @param  list<string>  $campos
     * @param  array{tipo: TipoActividad, nombre: string, titular: string, crea: bool}  $d
     * @return array{0: string, 1: string, 2: bool}
     */
    private function queCambio(Model $modelo, array $campos, array $d): array
    {
        $estado = in_array('activo', $campos, true) ? 'activo' : (in_array('activa', $campos, true) ? 'activa' : null);
        $soloEstado = $estado !== null && count($campos) === 1;
        $sujeto = "{$d['nombre']} {$d['titular']}";

        if ($modelo instanceof User) {
            $importante = array_intersect($campos, ['rol', 'password', 'activo']) !== [];
            if ($campos === ['password']) {
                return ['cambio_clave', "cambió la contraseña de {$d['titular']}", true];
            }
            if ($campos === ['rol']) {
                return ['cambio_rol', "cambió el rol de {$d['titular']} de ".F::rol($modelo->getOriginal('rol')).' a '.F::rol($modelo->rol), true];
            }
            if ($soloEstado) {
                return $modelo->activo ? ['reactivo', "reactivó al usuario {$d['titular']}", true] : ['desactivo', "desactivó al usuario {$d['titular']}", true];
            }

            return ['edito', "editó {$sujeto} ({$this->listaCampos($campos)})", $importante];
        }

        if ($soloEstado) {
            return $modelo->getAttribute($estado) ? ['reactivo', "reactivó {$sujeto}", false] : ['desactivo', "desactivó {$sujeto}", true];
        }

        if ($modelo instanceof Referencia && in_array('precio_venta', $campos, true)) {
            $resumen = "cambió el precio de venta de {$d['titular']} de ".F::pesos($modelo->getOriginal('precio_venta')).' a '.F::pesos($modelo->precio_venta);
            $otros = array_values(array_diff($campos, ['precio_venta']));

            return ['cambio_precio', $resumen.($otros === [] ? '' : " (y {$this->listaCampos($otros, true)})"), true];
        }

        $desactivo = $estado !== null && ! $modelo->getAttribute($estado);

        return ['edito', "editó {$sujeto} ({$this->listaCampos($campos)})", $desactivo];
    }

    /** @param  list<string>  $campos */
    private function listaCampos(array $campos, bool $minuscula = false): string
    {
        $nombres = array_map(fn (string $c) => F::etiquetaCampo($c), $campos);
        $texto = implode(', ', $nombres);

        return $minuscula ? mb_strtolower($texto) : $texto;
    }

    private function detalleCreacion(Model $modelo): ?string
    {
        $campos = match (true) {
            $modelo instanceof Referencia => ['codigo_referencia', 'proveedor_id', 'categoria_id', 'precio_venta'],
            $modelo instanceof User => ['usuario', 'rol'],
            $modelo instanceof Proveedor => ['nit', 'plazo_dias'],
            $modelo instanceof Cliente => ['documento', 'plazo_dias'],
            $modelo instanceof CuentaPago => ['tipo'],
            $modelo instanceof CategoriaCaja => ['grupo'],
            default => [],
        };
        $lineas = [];
        foreach ($campos as $c) {
            $v = $modelo->getAttribute($c);
            if ($v !== null && $v !== '') {
                $lineas[] = F::etiquetaCampo($c).': '.F::valor($c, $v);
            }
        }

        return $lineas === [] ? null : implode("\n", $lineas);
    }

    /** @return array{tipo: TipoActividad, nombre: string, titular: string, crea: bool} */
    private function descriptor(Model $m): array
    {
        return match (true) {
            $m instanceof Referencia => ['tipo' => TipoActividad::Inventario, 'nombre' => 'la referencia', 'titular' => trim("{$m->descripcion} ({$m->codigo_referencia})"), 'crea' => true],
            $m instanceof CodigoUniversal => ['tipo' => TipoActividad::Inventario, 'nombre' => 'el código universal', 'titular' => (string) $m->codigo, 'crea' => true],
            $m instanceof Proveedor => ['tipo' => TipoActividad::Catalogo, 'nombre' => 'el proveedor', 'titular' => (string) $m->nombre, 'crea' => true],
            $m instanceof Categoria => ['tipo' => TipoActividad::Catalogo, 'nombre' => 'la categoría', 'titular' => (string) $m->nombre, 'crea' => true],
            $m instanceof Cliente => ['tipo' => TipoActividad::Catalogo, 'nombre' => 'el cliente', 'titular' => (string) $m->nombre, 'crea' => true],
            $m instanceof CuentaPago => ['tipo' => TipoActividad::Catalogo, 'nombre' => 'la cuenta de pago', 'titular' => (string) $m->nombre, 'crea' => true],
            $m instanceof Propietario => ['tipo' => TipoActividad::Catalogo, 'nombre' => 'el dueño de billetera', 'titular' => (string) $m->nombre, 'crea' => true],
            $m instanceof CategoriaCaja => ['tipo' => TipoActividad::Catalogo, 'nombre' => 'la categoría de caja', 'titular' => (string) $m->nombre, 'crea' => true],
            // RF-27: el alta la registra EmpleadoService::crear (con el saldo de apertura, en un solo evento).
            $m instanceof Empleado => ['tipo' => TipoActividad::Empleados, 'nombre' => 'el empleado', 'titular' => (string) $m->nombre, 'crea' => false],
            $m instanceof User => ['tipo' => TipoActividad::Usuarios, 'nombre' => 'el usuario', 'titular' => (string) $m->name, 'crea' => true],
            default => ['tipo' => TipoActividad::Catalogo, 'nombre' => 'el registro', 'titular' => '#'.$m->getKey(), 'crea' => false],
        };
    }
}
