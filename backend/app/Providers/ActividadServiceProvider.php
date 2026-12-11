<?php

namespace App\Providers;

use App\Models\AbonoAnulacion;
use App\Models\AbonoCliente;
use App\Models\Categoria;
use App\Models\CategoriaCaja;
use App\Models\CierreCaja;
use App\Models\CierreReapertura;
use App\Models\Cliente;
use App\Models\CodigoUniversal;
use App\Models\Configuracion;
use App\Models\CuentaPago;
use App\Models\Empleado;
use App\Models\Ingreso;
use App\Models\IngresoCorreccion;
use App\Models\MovimientoCaja;
use App\Models\MovimientoCajaAnulacion;
use App\Models\MovimientoEmpleado;
use App\Models\MovimientoEmpleadoAnulacion;
use App\Models\PagoAnulacion;
use App\Models\PagoProveedor;
use App\Models\Propietario;
use App\Models\Proveedor;
use App\Models\RecaudoDocumento;
use App\Models\RecaudoDocumentoAnulacion;
use App\Models\ReciboAnulacion;
use App\Models\Referencia;
use App\Models\User;
use App\Models\Venta;
use App\Observers\Actividad\CajaObserver;
use App\Observers\Actividad\CarteraObserver;
use App\Observers\Actividad\CompraObserver;
use App\Observers\Actividad\ConfiguracionObserver;
use App\Observers\Actividad\EdicionesObserver;
use App\Observers\Actividad\EmpleadoObserver;
use App\Observers\Actividad\PagoObserver;
use App\Observers\Actividad\VentaObserver;
use App\Services\RegistroActividad;
use Illuminate\Console\Events\CommandFinished;
use Illuminate\Console\Events\CommandStarting;
use Illuminate\Database\Events\MigrationsEnded;
use Illuminate\Database\Events\MigrationsStarted;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\ServiceProvider;

/**
 * S-180: el historial de actividad del administrador se arma AQUÍ, en un solo sitio. Cada observador escribe el evento de
 * una operación de una sola fila, en la misma transacción que la operación. Las operaciones de varias filas (quitar todas
 * las unidades de una venta, un recibo repartido, aplicar saldo a favor, un ajuste de inventario, descartar ventas vacías,
 * cambiar precios en lote, crear un empleado con apertura y los reversos) las registra su servicio al final, con
 * App\Services\EventosActividad: una operación = un evento.
 */
class ActividadServiceProvider extends ServiceProvider
{
    public function register(): void
    {
        // Una instancia por petición: `callando()` lleva la cuenta de las operaciones compuestas en curso.
        $this->app->singleton(RegistroActividad::class);
    }

    public function boot(): void
    {
        // Las migraciones no dejan eventos: el historial empieza vacío al desplegar (y la tabla puede no existir aún).
        Event::listen(MigrationsStarted::class, fn () => $this->app->make(RegistroActividad::class)->pausar());
        Event::listen(MigrationsEnded::class, fn () => $this->app->make(RegistroActividad::class)->reanudar());

        // S-180 (B-08): lo que siembra `db:seed` (datos de muestra, catálogos) tampoco es actividad de nadie.
        Event::listen(CommandStarting::class, fn (CommandStarting $e) => $e->command === 'db:seed' ? $this->app->make(RegistroActividad::class)->pausar() : null);
        Event::listen(CommandFinished::class, fn (CommandFinished $e) => $e->command === 'db:seed' ? $this->app->make(RegistroActividad::class)->reanudar() : null);

        Venta::observe(VentaObserver::class);
        foreach ([AbonoCliente::class, AbonoAnulacion::class, ReciboAnulacion::class] as $modelo) {
            $modelo::observe(CarteraObserver::class);
        }
        foreach ([PagoProveedor::class, PagoAnulacion::class] as $modelo) {
            $modelo::observe(PagoObserver::class);
        }
        foreach ([Ingreso::class, IngresoCorreccion::class] as $modelo) {
            $modelo::observe(CompraObserver::class);
        }
        foreach ([MovimientoCaja::class, MovimientoCajaAnulacion::class, RecaudoDocumento::class, RecaudoDocumentoAnulacion::class, CierreCaja::class, CierreReapertura::class] as $modelo) {
            $modelo::observe(CajaObserver::class);
        }
        foreach ([MovimientoEmpleado::class, MovimientoEmpleadoAnulacion::class] as $modelo) {
            $modelo::observe(EmpleadoObserver::class);
        }
        foreach ([Referencia::class, CodigoUniversal::class, Proveedor::class, Categoria::class, Cliente::class, CuentaPago::class, Propietario::class, CategoriaCaja::class, Empleado::class, User::class] as $modelo) {
            $modelo::observe(EdicionesObserver::class);
        }
        Configuracion::observe(ConfiguracionObserver::class);
    }
}
