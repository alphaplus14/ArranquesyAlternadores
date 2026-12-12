<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\ActividadListaRequest;
use App\Http\Requests\ActividadVistaRequest;
use App\Http\Resources\ActividadResource;
use App\Services\ActividadService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;

/** S-180: historial de actividad del administrador (la campana y la pantalla Actividad). Solo lectura más «visto hasta». S-185: el contable recibe solo los recaudos SAS. */
class ActividadController extends Controller
{
    public function __construct(private readonly ActividadService $actividad) {}

    public function index(ActividadListaRequest $request): JsonResponse
    {
        $pagina = $this->actividad->pagina($request->filtros(), $request->user());

        return response()->json([...$pagina, 'data' => ActividadResource::collection($pagina['data'])]);
    }

    public function resumen(Request $request): JsonResponse
    {
        return response()->json($this->actividad->resumen($request->user()));
    }

    public function vista(ActividadVistaRequest $request): Response
    {
        $this->actividad->marcarVista($request->user(), (int) $request->validated('hasta_id'));

        return response()->noContent();
    }
}
