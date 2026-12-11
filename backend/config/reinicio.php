<?php

/*
 * S-167: clasificación de TODAS las tablas para `php artisan datos:reiniciar`.
 * Una tabla del esquema que no esté en ninguna de las tres listas detiene el comando:
 * al crear una migración nueva hay que clasificarla aquí (lo verifica un test).
 */
return [
    // Carpeta (fuera de git) y antigüedad máxima del respaldo que exige --ejecutar.
    'carpeta_respaldos' => storage_path('app/private/respaldos'),
    'minutos_respaldo' => 30,

    // Se conservan: esquema, usuarios y configuración. `secuencias` no se reinicia para no repetir códigos de barras.
    'conservar' => [
        'migrations',
        'users',
        'categorias',
        'cuentas_pago',
        'propietarios',
        'categorias_caja',
        'configuraciones',
        'secuencias',
    ],

    // Infraestructura de Laravel (sesiones, tokens, caché, colas): no son datos del negocio, se conservan.
    'infraestructura' => [
        'sessions',
        'personal_access_tokens',
        'password_reset_tokens',
        'cache',
        'cache_locks',
        'jobs',
        'job_batches',
        'failed_jobs',
    ],

    // Datos del negocio: se vacían con TRUNCATE.
    'vaciar' => [
        'abono_anulaciones',
        'abonos_clientes',
        'actividad', // S-180: historial de la campana; al vaciarlo, users.actividad_vista_id vuelve a NULL
        'ajuste_items',
        'ajustes_inventario',
        'aperturas_caja',
        'aplicaciones_saldo_favor',
        'auditoria',
        'cierre_reaperturas',
        'cierres_caja',
        'clientes',
        'codigos_universales',
        'empleados',
        'ingreso_correcciones',
        'ingreso_items',
        'ingresos',
        'movimiento_caja_anulaciones',
        'movimiento_empleado_anulaciones',
        'movimientos_caja',
        'movimientos_empleado',
        'movimientos_inventario',
        'pago_anulaciones',
        'pagos_proveedores',
        'proveedores',
        'recaudo_documento_anulaciones',
        'recaudos_documento',
        'recibo_anulaciones',
        'recibos_abono',
        'referencias',
        'reverso_items',
        'reversos',
        'unidades',
        'venta_items',
        'venta_pagos',
        'ventas',
    ],
];
