<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\ComparativoRequest;
use App\Http\Resources\ComparativoResource;
use App\Services\ComparativoService;

/**
 * S-147 (RF-29, RF-30): comparativo de meses del contable. Solo lectura y solo en pantalla. Grupo `rol:contable`
 * (el admin pasa); mostrador y logística, 403.
 */
class ComparativoController extends Controller
{
    public function __construct(private readonly ComparativoService $comparativo) {}

    public function __invoke(ComparativoRequest $request): ComparativoResource
    {
        return new ComparativoResource($this->comparativo->comparar($request->periodo(), $request->comparar(), $request->alcance()));
    }
}
