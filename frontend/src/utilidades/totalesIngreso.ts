/**
 * RF-09 / RF-28: total de un ingreso, EN VIVO mientras se corrige. Es un port fiel de
 * `App\Support\TotalesIngreso::calcular` (backend, bcmath): la misma fórmula, el mismo prorrateo del descuento
 * del documento antes del IVA y la misma regla de redondeo. Es la ÚNICA copia en el frontend; si la regla cambia
 * (S-21, S-22, S-86: pendientes con el contador) se cambia en el backend y aquí a la vez.
 * `totalesIngreso.test.ts` compara contra `totalesIngreso.referencia.json`, generado con la clase PHP real.
 *
 * Aritmética de enteros (BigInt) con 10 decimales, como la escala de bcmath: bcmul/bcdiv truncan hacia cero y
 * el redondeo (al centavo o al peso, mitad hacia arriba, lejos de cero) ocurre solo donde lo hace el backend.
 */

const ESCALA = 10
const UNO = 10n ** BigInt(ESCALA)

export interface LineaTotales {
  cantidad: number
  costo: number | string
  descuento_porcentaje: number | string
  iva_porcentaje: number | string
}

export interface TotalesCalculados {
  subtotal_bruto: string
  descuento_lineas: string
  subtotal_neto: string
  descuento_documento: string
  base_gravada: string
  base_sin_iva: string
  iva: string
  total: string
  lineas_sin_iva: number
  /** `cantidad × costo − descuento del ítem`, al centavo, en el orden de las líneas (antes del prorrateo del documento). */
  netos: string[]
}

/** Decimal en texto o número → entero escalado. Un número se pasa con 2 decimales (las columnas son decimal(_,2)). */
function aEscalado(valor: number | string | null | undefined): bigint {
  if (valor === null || valor === undefined || valor === '') return 0n
  const texto = typeof valor === 'number' ? (Number.isFinite(valor) ? valor.toFixed(2) : '0') : valor.trim()
  const negativo = texto.startsWith('-')
  const [entera, fraccion = ''] = texto.replace(/^[-+]/, '').split('.')
  const n = BigInt(`${entera || '0'}${fraccion.padEnd(ESCALA, '0').slice(0, ESCALA)}`)
  return negativo ? -n : n
}

const mul = (a: bigint, b: bigint) => (a * b) / UNO
const div = (a: bigint, b: bigint) => (a * UNO) / b

/** Texto con `decimales` cifras de un entero escalado (ya truncado a esa cantidad). */
function aTexto(v: bigint, decimales: number): string {
  const negativo = v < 0n
  const abs = negativo ? -v : v
  const paso = 10n ** BigInt(ESCALA - decimales)
  const cifras = (abs / paso).toString().padStart(decimales + 1, '0')
  const entera = decimales === 0 ? cifras : cifras.slice(0, -decimales)
  const texto = decimales === 0 ? entera : `${entera}.${cifras.slice(-decimales)}`
  return negativo && abs >= paso ? `-${texto}` : texto
}

/** Suma media unidad de `decimales` (lejos de cero) y trunca: «mitad hacia arriba», como `centavos()` / `redondearAlPeso()`. */
function redondear(v: bigint, decimales: number): bigint {
  const paso = 10n ** BigInt(ESCALA - decimales)
  const mitad = paso / 2n
  const sumado = v < 0n ? v - mitad : v + mitad
  return (sumado / paso) * paso
}

const alCentavo = (v: bigint) => aTexto(redondear(v, 2), 2)
/** Entero de pesos con dos decimales («1234.00»), igual que el backend. */
const alPeso = (v: bigint) => `${aTexto(redondear(v, 0), 0)}.00`

/** bccomp(iva, '0', 2) === 0: el IVA truncado a centavos es cero. */
const esCero = (v: bigint) => v / 10n ** BigInt(ESCALA - 2) === 0n

export function calcularTotalesIngreso(
  lineas: LineaTotales[],
  descuentoPesos: number | string | null,
  descuentoPorcentaje: number | string | null = null,
): TotalesCalculados {
  let bruto = 0n
  let neto = 0n
  let sinIva = 0
  const parciales: { neto: bigint; iva: bigint }[] = []

  for (const l of lineas) {
    const brutoLinea = mul(BigInt(Math.trunc(l.cantidad)) * UNO, aEscalado(l.costo))
    const netoLinea = mul(brutoLinea, UNO - div(aEscalado(l.descuento_porcentaje), 100n * UNO))
    const iva = aEscalado(l.iva_porcentaje)
    parciales.push({ neto: netoLinea, iva })
    bruto += brutoLinea
    neto += netoLinea
    if (esCero(iva)) sinIva += 1
  }

  // Un porcentaje manda sobre los pesos; el descuento en % se pasa a pesos al centavo.
  const descuento = descuentoPorcentaje === null
    ? aEscalado(descuentoPesos)
    : redondear(div(mul(neto, aEscalado(descuentoPorcentaje)), 100n * UNO), 2)

  const factor = neto !== 0n ? UNO - div(descuento, neto) : 0n
  let iva = 0n
  let gravada = 0n
  let exenta = 0n
  for (const p of parciales) {
    const base = mul(p.neto, factor)
    iva += div(mul(base, p.iva), 100n * UNO)
    if (esCero(p.iva)) exenta += base
    else gravada += base
  }

  return {
    subtotal_bruto: alCentavo(bruto),
    descuento_lineas: alCentavo(bruto - neto),
    subtotal_neto: alCentavo(neto),
    descuento_documento: alCentavo(descuento),
    base_gravada: alCentavo(gravada),
    base_sin_iva: alCentavo(exenta),
    iva: alPeso(iva),
    total: alPeso(neto - descuento + iva),
    lineas_sin_iva: sinIva,
    netos: parciales.map((p) => alCentavo(p.neto)),
  }
}
