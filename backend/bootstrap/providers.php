<?php

use App\Providers\ActividadServiceProvider;
use App\Providers\AppServiceProvider;

return [
    AppServiceProvider::class,
    ActividadServiceProvider::class, // S-180: historial de actividad del administrador
];
