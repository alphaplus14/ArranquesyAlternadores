<?php

namespace App\Services;

use App\Enums\Rol;
use App\Enums\TipoCuentaPago;
use App\Exceptions\ReglaInventarioException;
use App\Models\CuentaPago;
use Illuminate\Database\Eloquent\ModelNotFoundException;
use Illuminate\Support\Facades\DB;

/**
 * RF-24 (S-48): alta y edición de cuentas de pago (solo admin). Nunca se borran. La caja necesita
 * siempre una cuenta de efectivo activa (egresos e ingresos externos solo van en efectivo, S-52).
 */
class CuentaPagoService
{
    /**
     * Catálogo de cuentas. S-88: el mostrador elige cuenta pero no recibe de quién es cada billetera;
     * solo el admin puede pedir las inactivas.
     *
     * @return \Illuminate\Support\Collection<int, array<string, mixed>>
     */
    public function catalogo(Rol $rol, bool $incluirInactivas, bool $soloPagoProveedor = false)
    {
        $todas = $incluirInactivas && $rol === Rol::Admin;
        $conDueno = $rol !== Rol::Mostrador;

        return CuentaPago::query()
            ->when($conDueno, fn ($q) => $q->with('propietario:id,nombre'))
            ->when(! $todas || $soloPagoProveedor, fn ($q) => $q->where('activa', true))
            ->when($soloPagoProveedor, fn ($q) => $q->where('paga_proveedores', true))
            ->orderByRaw("FIELD(tipo, 'efectivo', 'banco', 'datafono', 'billetera')")
            ->orderBy('nombre')
            ->get(['id', 'nombre', 'tipo', 'activa', 'paga_proveedores', 'propietario_id'])
            ->map(fn (CuentaPago $c) => $c->aCatalogo($conDueno));
    }

    public function crear(array $datos): CuentaPago
    {
        $cuenta = new CuentaPago($this->aplicarDueno($datos, null));
        $this->validarPagaProveedores($cuenta);
        $cuenta->save();

        return $cuenta->load('propietario:id,nombre');
    }

    public function actualizar(CuentaPago $cuenta, array $datos): CuentaPago
    {
        return DB::transaction(function () use ($cuenta, $datos) {
            // S-110: se bloquean, en orden de id (sin interbloqueos entre dos admins), la cuenta y todas las
            // que pagan a proveedores: así «debe quedar otra habilitada» se comprueba sobre lo ya confirmado.
            $bloqueadas = CuentaPago::query()
                ->where(fn ($q) => $q->where('paga_proveedores', true)->orWhere('id', $cuenta->id))
                ->orderBy('id')->lockForUpdate()->get();
            $cuenta = $bloqueadas->firstWhere('id', $cuenta->id) ?? throw (new ModelNotFoundException)->setModel(CuentaPago::class, [$cuenta->id]);
            $cuenta->fill($this->aplicarDueno($datos, $cuenta));

            $dejaEfectivo = $cuenta->getOriginal('tipo') === TipoCuentaPago::Efectivo && $cuenta->getOriginal('activa')
                && (! $cuenta->activa || $cuenta->tipo !== TipoCuentaPago::Efectivo);
            if ($dejaEfectivo && ! CuentaPago::query()->activas()->where('tipo', 'efectivo')->whereKeyNot($cuenta->id)->exists()) {
                throw new ReglaInventarioException('La caja necesita al menos una cuenta de efectivo activa.', 422, ['campo' => 'activa']);
            }

            $this->validarPagaProveedores($cuenta);

            $cuenta->save();

            return $cuenta->load('propietario:id,nombre');
        });
    }

    /**
     * S-110: `paga_proveedores` solo vale en efectivo o banco y, mientras la cuenta esté activa, no se
     * puede dejar sin ninguna cuenta habilitada para pagar a proveedores.
     */
    private function validarPagaProveedores(CuentaPago $cuenta): void
    {
        if ($cuenta->paga_proveedores && ! in_array($cuenta->tipo, [TipoCuentaPago::Efectivo, TipoCuentaPago::Banco], true)) {
            throw new ReglaInventarioException('Solo una cuenta de efectivo o de banco puede pagar a proveedores.', 422, ['campo' => 'paga_proveedores']);
        }

        $eraHabilitada = $cuenta->getOriginal('paga_proveedores') && $cuenta->getOriginal('activa');
        $sigue = $cuenta->paga_proveedores && $cuenta->activa;
        if ($eraHabilitada && ! $sigue
            && ! CuentaPago::query()->activas()->where('paga_proveedores', true)->whereKeyNot($cuenta->id)->lockForUpdate()->exists()) {
            throw new ReglaInventarioException('Debe quedar al menos una cuenta activa para pagar a proveedores.', 422, ['campo' => 'paga_proveedores']);
        }
    }

    /**
     * S-88: el dueño solo cabe en una billetera. Pedirlo en otro tipo es 422. Al dejar de ser
     * billetera se quita el dueño, sin borrar la cuenta ni su historia.
     *
     * @param  array<string, mixed>  $datos
     * @return array<string, mixed>
     */
    private function aplicarDueno(array $datos, ?CuentaPago $cuenta): array
    {
        $tipo = isset($datos['tipo'])
            ? ($datos['tipo'] instanceof TipoCuentaPago ? $datos['tipo'] : TipoCuentaPago::from($datos['tipo']))
            : ($cuenta?->tipo ?? TipoCuentaPago::Banco);
        $pideDueno = array_key_exists('propietario_id', $datos) && $datos['propietario_id'] !== null;

        if ($pideDueno && $tipo !== TipoCuentaPago::Billetera) {
            throw new ReglaInventarioException('El dueño solo aplica a una billetera.', 422, ['campo' => 'propietario_id']);
        }

        if ($tipo !== TipoCuentaPago::Billetera && $cuenta?->propietario_id !== null) {
            $datos['propietario_id'] = null;
        }

        return $datos;
    }
}
