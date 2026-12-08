/**
 * RF-09 / RF-28 (solo presentación): el resumen de totales de un ingreso, UN solo componente para el borrador, el
 * documento confirmado y la corrección. Siete columnas de igual ancho (Subtotal, Descuento de ítems, Descuento del
 * documento, Base gravada, Base sin IVA, IVA y Total, este último un poco más ancho y con fondo suave), todo centrado y
 * con una línea fina entre columnas. En cada columna, etiqueta arriba, valor en la misma línea base y, debajo, una línea
 * secundaria que SIEMPRE ocupa su lugar (vacía si no hay nada que decir) para que ninguna columna quede más baja:
 * en la corrección es «antes $ X, −$ Y»; en el borrador, una nota («1 ítem sin IVA», «por aplicar $ X»).
 *
 * Cada concepto es un `div` con `display: contents`: su etiqueta, su valor y su línea secundaria son celdas de la misma
 * cuadrícula (filas 1, 2 y 3, en su columna), así que aunque una etiqueta ocupe dos líneas los valores de todas las
 * columnas quedan a la misma altura. En pantallas angostas pasa a 4 columnas (y, más angostas, a 2) sin cortar texto.
 */
export interface ConceptoResumen {
  clave: string
  etiqueta: string
  /** Ya formateado en pesos. */
  valor: string
  /** El mismo valor como número: con 0 se pinta en gris claro para que el ojo vaya primero a los que tienen valor. */
  numero?: number
  /** Corrección: «antes $ 10,» en gris. Solo se pinta si el resumen compara (`conAntes`). */
  antes?: string | null
  /** Corrección: la diferencia con su signo («−$ 2»), en verde si baja y en ámbar si sube. */
  diferencia?: string | null
  sentido?: 'baja' | 'sube' | null
  /** Borrador: nota gris bajo el valor («1 ítem sin IVA»). */
  nota?: string | null
}

export default function ResumenTotales({ conceptos, total, conAntes = false, etiqueta, grupo = false, clase }: {
  conceptos: ConceptoResumen[]
  total: ConceptoResumen
  /** Reserva la fila secundaria en todas las columnas (corrección). En el borrador se reserva solo si alguna columna tiene nota. */
  conAntes?: boolean
  /** Nombre accesible del resumen. */
  etiqueta: string
  /** Con true se expone como `group` (la corrección); si no, solo lleva el nombre. */
  grupo?: boolean
  clase?: string
}) {
  const reservaFila = conAntes || [...conceptos, total].some((c) => !!c.nota)

  const secundaria = (c: ConceptoResumen) => {
    if (conAntes && c.antes) {
      return (
        <small className="resumen-totales-sec">
          <span className="nw">{c.antes}</span>
          {c.diferencia && <> <b className={c.sentido ? `resumen-totales-dif ${c.sentido}` : 'resumen-totales-dif'}>{c.diferencia}</b></>}
        </small>
      )
    }
    if (c.nota) return <small className="resumen-totales-sec">{c.nota}</small>
    return <small className="resumen-totales-sec vacia" aria-hidden="true">&nbsp;</small>
  }

  const columna = (c: ConceptoResumen, esTotal: boolean, posicion: number) => {
    const clases = ['resumen-totales-concepto', esTotal ? 'resumen-totales-total' : '', c.numero === 0 ? 'es-cero' : ''].filter(Boolean).join(' ')
    return (
      <div key={c.clave} data-clave={c.clave} className={clases} style={{ ['--col' as string]: posicion }}>
        <span>{c.etiqueta}</span>
        <strong>{c.valor}</strong>
        {reservaFila && secundaria(c)}
      </div>
    )
  }

  return (
    <div
      className={clase ? `resumen-totales ${clase}` : 'resumen-totales'}
      style={{ ['--filas' as string]: reservaFila ? 3 : 2 }}
      {...(grupo ? { role: 'group' } : {})}
      aria-label={etiqueta}
    >
      {conceptos.map((c, i) => columna(c, false, i + 1))}
      {columna(total, true, conceptos.length + 1)}
    </div>
  )
}
