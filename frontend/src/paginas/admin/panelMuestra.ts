import type { UseQueryResult } from '@tanstack/react-query'
import type {
  OrdenMasVendidos,
  PanelAntiguedad,
  PanelControl,
  PanelMasVendidos,
  PanelReabastecer,
  PanelReferencia,
  PanelResumen,
  PanelRotacion,
  PanelSinMovimiento,
  PanelVentas,
  PanelVentasPorDia,
  ResumenDevoluciones,
} from '../../api/tipos'

/** Números de ejemplo para revisar la plantilla llena. No salen de la base. */

const HOY = '2026-12-04'
const DESDE = '2026-11-05'

function pesos(n: number) {
  return n.toFixed(2)
}

function ref(
  id: number,
  codigo: string,
  descripcion: string,
  proveedor: string,
  categoria: string,
  extra: Partial<PanelReferencia> = {},
): PanelReferencia {
  return {
    id,
    codigo_referencia: codigo,
    descripcion,
    calidad: 'generico',
    proveedor: { id, nombre: proveedor },
    categoria: { id, nombre: categoria },
    universal: null,
    ...extra,
  }
}

const CATALOGO: PanelReferencia[] = [
  ref(9101, 'IM204', 'REGULADOR MAZDA 3 12V', 'Distribuidora Eléctrica', 'Reguladores', { calidad: 'fino', universal: { id: 12, codigo: 'IM204' } }),
  ref(9102, 'ME-210', 'PORTADIODO BOSCH 12V LARGO', 'Repuestos del Norte', 'Portadiodos'),
  ref(9103, '0001-121-108', 'AUTOMÁTICO ARRANQUE CHEVROLET CORSA', 'Molpartes', 'Automáticos / solenoides', { calidad: 'fino' }),
  ref(9104, '0001-208-709', 'POLEA ALTERNADOR RENAULT LOGAN CON EMBRAGUE', 'Importadora Andina', 'Poleas'),
  ref(9105, 'A8004412', 'SENSOR DE TEMPERATURA MAZDA BT-50', 'Sensores del Valle', 'Sensores'),
  ref(9106, 'V-INY-04', 'VÁLVULA DE INYECCIÓN HYUNDAI ACCENT', 'Hyundai Partes', 'Válvulas de inyección', { calidad: 'fino' }),
  ref(9107, 'ARR-9HP', 'ARRANQUE 9 DIENTES PLATINO', 'Arranques La 8', 'Arranques', { calidad: 'fino' }),
  ref(9108, 'ALT-90A', 'ALTERNADOR 90 AMPERIOS REACONDICIONADO', 'Alternadores SAS', 'Alternadores'),
  ref(9109, 'GEN-0042', 'BUJE DE ARRANQUE GENÉRICO CAJA PEQUEÑA', 'Genéricos Centro', 'Otros'),
  ref(9110, 'IM556', 'REGULADOR TRANSPO IM556 CON ESCOBILLAS', 'Distribuidora Eléctrica', 'Reguladores', { universal: { id: 18, codigo: 'IM556' } }),
  ref(9111, 'PD-88', 'PORTADIODO RECTANGULAR 35A', 'Repuestos del Norte', 'Portadiodos'),
  ref(9112, 'SOL-24V', 'SOLENOIDE 24 VOLTIOS CAMIÓN', 'Molpartes', 'Automáticos / solenoides'),
]

function ventas(total: number, unidades: number, cantidad: number): PanelVentas {
  const contado = Math.round(total * 0.62)
  return {
    total: pesos(total),
    base: pesos(Math.round(total / 1.19)),
    iva_incluido: pesos(total - Math.round(total / 1.19)),
    ventas: cantidad,
    unidades,
    ticket_promedio: pesos(Math.round(total / cantidad)),
    contado: pesos(contado),
    credito: pesos(total - contado),
    ventas_contado: Math.round(cantidad * 0.7),
    ventas_credito: cantidad - Math.round(cantidad * 0.7),
  }
}

export function muestraResumen(): PanelResumen {
  return {
    generado_at: `${HOY}T12:00:00`,
    desde: DESDE,
    hasta: HOY,
    dias_periodo: 30,
    periodo_anterior: { desde: '2026-10-06', hasta: '2026-11-04' },
    ventas: {
      ...ventas(18_450_230, 642, 86),
      anterior: ventas(15_580_000, 685, 74),
      variacion_total: 18.4,
      variacion_unidades: -6.3,
    },
    margen: {
      margen: pesos(4_120_500),
      margen_porcentaje: 26.4,
      base_con_costo: pesos(15_600_000),
      costo: pesos(11_479_500),
      cobertura_costo: 92,
      unidades_sin_costo: 18,
      anterior: {
        margen: pesos(3_660_000),
        margen_porcentaje: 24.1,
        base_con_costo: pesos(13_200_000),
        costo: pesos(9_540_000),
        cobertura_costo: 88,
        unidades_sin_costo: 22,
      },
      variacion: 12.6,
    },
    inventario: { unidades: 41807, valor_costo: pesos(7_463_922_363), valor_venta_sin_iva: pesos(9_100_000_000), unidades_sin_costo: 23 },
    cartera: { por_cobrar: pesos(3_025_393_340), vencida: pesos(2_357_682_660) },
    cuentas_por_pagar: { por_pagar: pesos(4_286_977_457), vencidas: pesos(2_568_117_163) },
    compras: { total: pesos(18_640_000) },
    agotados: 128,
    bajo_minimo: 46,
  }
}

export function muestraPorDia(): PanelVentasPorDia {
  const serie = Array.from({ length: 30 }, (_, i) => {
    const fecha = new Date(2026, 10, 5 + i)
    const dia = `${fecha.getFullYear()}-${String(fecha.getMonth() + 1).padStart(2, '0')}-${String(fecha.getDate()).padStart(2, '0')}`
    const finde = fecha.getDay() === 0
    const contado = finde ? 0 : 280_000 + ((i * 97_000) % 640_000)
    const credito = finde ? 0 : 90_000 + ((i * 53_000) % 420_000)
    const unidades = finde ? 0 : 8 + (i % 17)
    return {
      dia,
      contado: pesos(contado),
      credito: pesos(credito),
      total: pesos(contado + credito),
      unidades,
      ventas: finde ? 0 : 2 + (i % 5),
    }
  })
  const sumar = (campo: 'contado' | 'credito' | 'total') => serie.reduce((s, d) => s + Number(d[campo]), 0)
  return {
    generado_at: `${HOY}T12:00:00`,
    desde: DESDE,
    hasta: HOY,
    dias_periodo: 30,
    serie,
    totales: {
      contado: pesos(sumar('contado')),
      credito: pesos(sumar('credito')),
      total: pesos(sumar('total')),
      unidades: serie.reduce((s, d) => s + d.unidades, 0),
      ventas: serie.reduce((s, d) => s + d.ventas, 0),
    },
  }
}

const POR_PAGINA = 5

function cortar<T>(filas: T[], pagina: number) {
  const total = filas.length
  const last_page = Math.max(1, Math.ceil(total / POR_PAGINA))
  const current_page = Math.min(Math.max(1, pagina), last_page)
  return {
    filas: filas.slice((current_page - 1) * POR_PAGINA, current_page * POR_PAGINA),
    current_page,
    last_page,
    per_page: POR_PAGINA,
    total,
  }
}

export function muestraReabastecer(pagina: number): PanelReabastecer {
  const motivos = ['agotada', 'bajo_minimo', 'cobertura_corta'] as const
  const filas = Array.from({ length: 37 }, (_, i) => {
    const base = CATALOGO[i % CATALOGO.length]
    return {
      referencia: i < CATALOGO.length ? base : { ...base, id: 9300 + i, codigo_referencia: `${base.codigo_referencia}-${i + 1}` },
      vendidas: 40 - (i % 18) * 2,
      existencia: i % 3 === 0 ? 0 : (i % 6) + 1,
      cobertura_dias: i % 3 === 0 ? 0 : 4 + (i % 9),
      minimo_efectivo: 6,
      motivo: motivos[i % 3],
    }
  })
  return { generado_at: `${HOY}T12:00:00`, desde: DESDE, hasta: HOY, dias_periodo: 30, ...cortar(filas, pagina) }
}

export function muestraMasVendidos(orden: OrdenMasVendidos, pagina: number): PanelMasVendidos {
  const filas = CATALOGO.slice(0, 10).map((referencia, i) => {
    const unidades = 80 - i * 6
    const valor = unidades * (42_000 - i * 1_500)
    const sinCosto = i === 7
    return {
      referencia,
      unidades,
      valor: pesos(valor),
      base: pesos(Math.round(valor / 1.19)),
      margen: sinCosto ? null : pesos(Math.round(valor * 0.22)),
      margen_porcentaje: sinCosto ? null : 22 - i,
      unidades_sin_costo: sinCosto ? unidades : 0,
      porcentaje_total: Math.round((18 - i * 1.4) * 10) / 10,
      clase: (i < 3 ? 'A' : i < 7 ? 'B' : 'C') as 'A' | 'B' | 'C',
    }
  })
  if (orden === 'valor') filas.sort((a, b) => Number(b.valor) - Number(a.valor))
  if (orden === 'margen') filas.sort((a, b) => Number(b.margen ?? -1) - Number(a.margen ?? -1))
  return {
    generado_at: `${HOY}T12:00:00`,
    desde: DESDE,
    hasta: HOY,
    dias_periodo: 30,
    orden,
    total_valor: pesos(filas.reduce((s, f) => s + Number(f.valor), 0)),
    ...cortar(filas, pagina),
  }
}

export function muestraEstancado(pagina: number): PanelSinMovimiento {
  const porPagina = 8
  const total = 24
  const data = Array.from({ length: porPagina }, (_, i) => {
    const n = (pagina - 1) * porPagina + i
    const base = CATALOGO[n % CATALOGO.length]
    return {
      referencia: { ...base, id: 9200 + n, codigo_referencia: `${base.codigo_referencia}-${n + 1}` },
      existencia: 2 + (n % 9),
      valor_costo: pesos(80_000 + n * 45_000),
      unidades_sin_costo: n % 5 === 0 ? 1 : 0,
      ultima_venta: n % 4 === 0 ? null : '2026-06-12',
      en_stock_desde: '2025-09-30',
      dias_sin_vender: 140 + n * 7,
      universal_rota: n % 3 === 0 ? true : n % 3 === 1 ? false : null,
    }
  })
  return {
    generado_at: `${HOY}T12:00:00`,
    dias: 120,
    desde_limite: '2026-08-06',
    data,
    current_page: pagina,
    last_page: Math.ceil(total / porPagina),
    total,
    totales: { referencias: 5343, unidades: 31798, valor_costo: pesos(5_881_058_981), unidades_sin_costo: 23 },
  }
}

export function muestraAntiguedad(): PanelAntiguedad {
  return {
    generado_at: `${HOY}T12:00:00`,
    rangos: [
      { rango: '0-30', unidades: 5429, valor_costo: pesos(820_000_000), unidades_sin_costo: 2, referencias: 900 },
      { rango: '31-90', unidades: 9683, valor_costo: pesos(1_400_000_000), unidades_sin_costo: 4, referencias: 1400 },
      { rango: '91-180', unidades: 11810, valor_costo: pesos(1_650_000_000), unidades_sin_costo: 6, referencias: 1600 },
      { rango: '181-365', unidades: 12514, valor_costo: pesos(1_900_000_000), unidades_sin_costo: 7, referencias: 1800 },
      { rango: 'mas-365', unidades: 2371, valor_costo: pesos(111_058_981), unidades_sin_costo: 4, referencias: 643 },
    ],
  }
}

export function muestraRotacion(agrupar: 'categoria' | 'proveedor', pagina: number): PanelRotacion {
  const nombres = agrupar === 'proveedor'
    ? ['Distribuidora Eléctrica', 'Repuestos del Norte', 'Molpartes', 'Importadora Andina', 'Sensores del Valle', 'Hyundai Partes', 'Arranques La 8', 'Genéricos Centro']
    : ['Reguladores', 'Portadiodos', 'Automáticos / solenoides', 'Poleas', 'Sensores', 'Arranques', 'Alternadores', 'Otros']
  return {
    generado_at: `${HOY}T12:00:00`,
    desde: DESDE,
    hasta: HOY,
    dias_periodo: 30,
    agrupar,
    ...cortar(nombres.map((nombre, i) => ({
      id: i + 1,
      nombre,
      unidades_vendidas: i === 7 ? 0 : 120 - i * 12,
      ventas: pesos(i === 7 ? 0 : 3_200_000 - i * 280_000),
      margen: i === 6 ? pesos(-180_000) : i === 7 ? null : pesos(740_000 - i * 60_000),
      margen_porcentaje: i === 6 ? -8.4 : i === 7 ? null : 28 - i * 2,
      existencia: 400 + i * 90,
      valor_costo: pesos(90_000_000 + i * 12_000_000),
      unidades_sin_costo: i === 4 ? 6 : 0,
      cobertura_dias: i === 7 ? null : i === 2 ? 210 : 18 + i * 9,
      sobrestock: i === 2,
      compras: pesos(1_200_000 + i * 340_000),
    })), pagina),
  }
}

export function muestraControl(): PanelControl {
  return {
    generado_at: `${HOY}T12:00:00`,
    desde: DESDE,
    hasta: HOY,
    dias_periodo: 30,
    ajustes: [
      { tipo: 'baja', motivo: 'dano', unidades: 6, valor_costo: pesos(240_000), unidades_sin_costo: 0 },
      { tipo: 'baja', motivo: 'garantia', unidades: 3, valor_costo: pesos(180_000), unidades_sin_costo: 1 },
      { tipo: 'baja', motivo: 'faltante_inventario', unidades: 11, valor_costo: pesos(410_000), unidades_sin_costo: 0 },
      { tipo: 'alta', motivo: 'sobrante_inventario', unidades: 4, valor_costo: pesos(95_000), unidades_sin_costo: 0 },
      { tipo: 'reintegro', motivo: 'error_de_registro', unidades: 2, valor_costo: pesos(70_000), unidades_sin_costo: 0 },
    ],
    reversos: {
      devolucion: { reversos: 9, items: 14, valor: pesos(1_250_000) },
      anulacion: { reversos: 3, items: 3, valor: pesos(480_000) },
    },
    capturas: { total: 642, digitadas: 116, porcentaje_digitado: 18.1 },
    ventas_por_usuario: [
      { usuario: { id: 1, nombre: 'Mostrador mañana' }, ventas: 34, unidades: 260, total: pesos(7_400_000) },
      { usuario: { id: 2, nombre: 'Mostrador tarde' }, ventas: 29, unidades: 210, total: pesos(6_150_000) },
      { usuario: { id: 3, nombre: 'Caja auxiliar' }, ventas: 15, unidades: 98, total: pesos(3_200_000) },
      { usuario: { id: 4, nombre: 'Reemplazo sábado' }, ventas: 8, unidades: 74, total: pesos(1_700_230) },
    ],
    ventas_abiertas_viejas: 13,
    cambios_precio_credito: 7,
    dias_sin_ventas: 3,
    dias: 30,
  }
}

export function muestraDevoluciones(): ResumenDevoluciones {
  return {
    desde: '2026-12-01',
    hasta: HOY,
    unidades: 14,
    valor: pesos(1_250_000),
    devoluciones: 9,
    vendido: pesos(6_800_000),
    tasa: 18.4,
    valor_contado: pesos(740_000),
    valor_credito: pesos(510_000),
    anterior: { desde: '2026-11-01', hasta: '2026-11-04', unidades: 6, valor: pesos(820_000), devoluciones: 4, vendido: pesos(5_100_000), tasa: 16.1 },
    variacion_valor: { absoluta: pesos(430_000), porcentaje: 52.4, estado: 'normal' },
    variacion_tasa_puntos: 2.3,
  }
}

/** La plantilla solo lee `data`, el error y reintentar. */
export function consultaDeMuestra<T>(data: T): UseQueryResult<T> {
  return {
    data,
    isError: false,
    error: null,
    isPending: false,
    isLoading: false,
    isSuccess: true,
    status: 'success',
    fetchStatus: 'idle',
    refetch: async () => ({ data }),
  } as UseQueryResult<T>
}
