<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\DevolucionesRequest;
use App\Http\Resources\DevolucionesResource;
use App\Services\DevolucionesService;

/**
 * S-149 (RF-07, RF-29, RF-30, RF-23): informe «Devoluciones», solo lectura y solo en pantalla. El informe va en el grupo
 * `rol:contable` (el admin pasa; mostrador y logística, 403) y la tarjeta del panel, bajo el rol admin: el mismo servicio.
 */
class DevolucionesInformeController extends Controller
{
    public function __construct(private readonly DevolucionesService $devoluciones) {}

    public function informe(DevolucionesRequest $request): DevolucionesResource
    {
        return new DevolucionesResource($this->devoluciones->consultar($request->filtros(), (int) ($request->validated('por_pagina') ?? 25)));
    }

    /** Tarjeta «Devoluciones del mes» del panel (RF-23): solo las cifras del resumen. */
    public function panel(DevolucionesRequest $request): DevolucionesResource
    {
        $f = $request->filtros();

        return new DevolucionesResource($this->devoluciones->resumenDelPeriodo($f['desde'], $f['hasta']));
    }
}
