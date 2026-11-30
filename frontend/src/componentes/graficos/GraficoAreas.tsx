import { type MouseEvent } from 'react'
import { useAncho } from '../../hooks/useAncho'
import { cifraCorta, topeEje, useIndiceActivo } from './comun'
import './graficos.css'

export interface SerieArea {
  clave: string
  nombre: string
  /** Variable CSS del color, p. ej. 'var(--grafico-contado)'. */
  color: string
  /** Rayado diagonal además del color (la serie no depende solo del color). */
  rayas?: boolean
  /** Barras (por defecto la primera serie) o línea con marcadores cuadrados y trazo punteado (las demás). */
  forma?: 'barras' | 'linea'
}

export interface PuntoArea {
  /** Texto corto del eje (p. ej. "10/11"). */
  etiqueta: string
  /** Texto largo para el tooltip y lectores de pantalla (p. ej. "lunes 10/11/2026"). */
  detalle: string
  valores: Record<string, number>
}

const ALTO = 240
const M = { arriba: 12, derecha: 12, abajo: 28, izquierda: 64 }
/** Separación mínima entre los centros de dos fechas del eje X ("24/11" mide unos 30 px). */
const SEPARACION_EJE = 56

/** Con pocos días se escribe el valor de cada barra; con muchos, solo el del máximo (resaltado en amarillo). */
const MAX_DIAS_CON_VALOR = 12

/**
 * RF-23: ventas por día. Contado en barras, crédito en línea punteada con marcadores cuadrados (series
 * independientes, no apiladas); el día de mayor total se resalta en amarillo con su valor escrito.
 * SVG propio que se ajusta al ancho del contenedor. Teclado: foco en el gráfico y ← → Inicio Fin recorren los días; el valor
 * del día activo se anuncia en una región viva.
 */
export default function GraficoAreas({ datos, series, formato, resumen, alto = ALTO, leyendaArriba = false }: {
  datos: PuntoArea[]
  series: SerieArea[]
  formato: (n: number) => string
  /** Resumen de la serie para aria-label (p. ej. "Ventas de 30 días: total $…"). */
  resumen: string
  /** Alto del lienzo en px. El del panel es más bajo para no dejar un bloque vacío. */
  alto?: number
  /** La leyenda va arriba del gráfico (junto al subtítulo) y no al pie de la tarjeta. */
  leyendaArriba?: boolean
}) {
  const { ref, ancho } = useAncho<HTMLDivElement>()
  const { indice, setIndice, onKeyDown, onFocus } = useIndiceActivo(datos.length)

  const anchoUtil = Math.max(0, ancho - M.izquierda - M.derecha)
  const altoUtil = alto - M.arriba - M.abajo
  const totales = datos.map((d) => series.reduce((s, x) => s + (d.valores[x.clave] ?? 0), 0))
  const formaDe = (k: number) => series[k].forma ?? (k === 0 ? 'barras' : 'linea')
  const tope = topeEje(Math.max(0, ...datos.flatMap((d) => series.map((s) => d.valores[s.clave] ?? 0))))
  const paso = datos.length > 0 ? anchoUtil / datos.length : 0
  // Las barras y los puntos comparten el centro de cada día.
  const x = (i: number) => M.izquierda + paso * i + paso / 2
  const y = (v: number) => M.arriba + altoUtil - (v / tope) * altoUtil
  const anchoBarra = Math.max(3, Math.min(40, paso * 0.62))
  const iMax = totales.reduce((m, t, i) => (t > (totales[m] ?? -1) ? i : m), 0)
  const hayMax = datos.length > 0 && totales[iMax] > 0
  const valorEnCada = datos.length <= MAX_DIAS_CON_VALOR
  const linea = (k: number) => `M${datos.map((d, i) => `${x(i)},${y(d.valores[series[k].clave] ?? 0)}`).join(' L')}`

  const rayas = [0, 0.25, 0.5, 0.75, 1].map((f) => f * tope)
  // Fechas del eje X: una cada `saltoEje` días, con al menos SEPARACION_EJE px entre centros, y siempre la
  // última. Si la última queda muy cerca de la marca anterior, se quita esa marca (no se encima).
  const ultimo = datos.length - 1
  const anchoPorDia = ultimo > 0 ? (anchoUtil - paso) / ultimo : anchoUtil
  const saltoEje = ultimo > 0 ? Math.max(1, Math.ceil(SEPARACION_EJE / Math.max(anchoPorDia, 1))) : 1
  const marcas: number[] = []
  for (let i = 0; i < ultimo; i += saltoEje) marcas.push(i)
  while (marcas.length > 0 && (ultimo - marcas[marcas.length - 1]) * anchoPorDia < SEPARACION_EJE) marcas.pop()
  if (datos.length > 0) marcas.push(ultimo)

  const alMover = (e: MouseEvent<SVGSVGElement>) => {
    if (datos.length === 0 || anchoUtil <= 0) return
    const caja = e.currentTarget.getBoundingClientRect()
    const px = e.clientX - caja.left - M.izquierda
    setIndice(Math.max(0, Math.min(datos.length - 1, Math.floor(px / paso))))
  }

  const activo = indice !== null ? datos[indice] : null
  const textoActivo = activo
    ? `${activo.detalle}: ${series.map((s) => `${s.nombre} ${formato(activo.valores[s.clave] ?? 0)}`).join(', ')}; total ${formato(totales[indice!])}`
    : ''

  // Corta: la muestra ya distingue el rayado (no depende solo del color); el detalle va en el tooltip.
  const leyenda = (
    <figcaption className={leyendaArriba ? 'grafico-leyenda panel-leyenda-arriba' : 'grafico-leyenda'}>
      {series.map((s, k) => (
        <span key={s.clave}><i className={`grafico-muestra ${formaDe(k) === 'linea' ? 'punteada' : 'barra'}`} style={{ background: s.color, color: s.color }} aria-hidden /> {s.nombre} ({formaDe(k) === 'linea' ? 'línea punteada' : 'barras'})</span>
      ))}
      {hayMax && (
        <span><i className="grafico-muestra barra resaltada" aria-hidden /> Mayor día: {datos[iMax].detalle}</span>
      )}
    </figcaption>
  )

  return (
    <figure className="grafico">
      {leyendaArriba && leyenda}
      <div className="grafico-lienzo" ref={ref}>
        {ancho > 0 && (
          <svg
            width={ancho}
            height={alto}
            role="img"
            aria-label={`${resumen}. Use las flechas para recorrer los días.`}
            tabIndex={0}
            onKeyDown={onKeyDown}
            onFocus={onFocus}
            onMouseMove={alMover}
            onMouseLeave={() => { if (document.activeElement !== ref.current?.querySelector('svg')) setIndice(null) }}
            className="grafico-svg"
          >
            {rayas.map((v) => (
              <g key={v}>
                <line x1={M.izquierda} x2={ancho - M.derecha} y1={y(v)} y2={y(v)} className="grafico-rejilla" />
                <text x={M.izquierda - 8} y={y(v)} className="grafico-eje" textAnchor="end" dominantBaseline="middle">{cifraCorta(v)}</text>
              </g>
            ))}
            {series.map((s, k) => formaDe(k) === 'barras' && datos.map((d, i) => {
              const v = d.valores[s.clave] ?? 0
              const alto = Math.max(v > 0 ? 2 : 0, y(0) - y(v))
              const maxima = hayMax && k === 0 && i === iMax
              return (
                <g key={`${s.clave}-${i}`}>
                  <rect
                    x={x(i) - anchoBarra / 2} y={y(0) - alto} width={anchoBarra} height={alto} rx="2"
                    style={{ fill: maxima ? 'var(--resalte, #F8C800)' : s.color, stroke: maxima ? s.color : 'none' }}
                    className={maxima ? 'grafico-barra grafico-barra-max' : 'grafico-barra'}
                  />
                  {v > 0 && (valorEnCada || maxima) && (
                    <text x={x(i)} y={y(0) - alto - 5} className="grafico-valor" textAnchor="middle">{cifraCorta(v)}</text>
                  )}
                </g>
              )
            }))}
            {series.map((s, k) => formaDe(k) === 'linea' && (
              <g key={s.clave}>
                <path d={linea(k)} style={{ stroke: s.color }} className="grafico-linea" strokeDasharray="6 4" />
                {datos.map((d, i) => {
                  const v = d.valores[s.clave] ?? 0
                  return (
                    <g key={i}>
                      <rect x={x(i) - 3.5} y={y(v) - 3.5} width="7" height="7" className="grafico-marcador" style={{ stroke: s.color, fill: s.color }} />
                      {v > 0 && (valorEnCada || (hayMax && i === iMax)) && (
                        <text x={x(i)} y={y(v) - 9} className="grafico-valor grafico-valor-linea" textAnchor="middle" style={{ fill: s.color }}>{cifraCorta(v)}</text>
                      )}
                    </g>
                  )
                })}
              </g>
            ))}
            {marcas.map((i) => (
                            <text key={i} x={x(i)} y={alto - 8} className="grafico-eje" textAnchor="middle">{datos[i].etiqueta}</text>
            ))}
            {indice !== null && (
              <g>
                <line x1={x(indice)} x2={x(indice)} y1={M.arriba} y2={M.arriba + altoUtil} className="grafico-guia" />
                {series.map((s) => (
                  <circle key={s.clave} cx={x(indice)} cy={y(activo!.valores[s.clave] ?? 0)} r="5" style={{ stroke: s.color }} className="grafico-punto" />
                ))}
              </g>
            )}
          </svg>
        )}
        {activo && ancho > 0 && (
          <div
            className="grafico-tooltip"
            aria-hidden
            style={{ left: Math.min(Math.max(x(indice!) - 90, 0), Math.max(0, ancho - 190)), top: 4 }}
          >
            <strong>{activo.detalle}</strong>
            {series.map((s) => (
              <span key={s.clave}><i className={`grafico-muestra ${s.rayas ? 'punteada' : 'barra'}`} style={{ background: s.color, color: s.color }} /> {s.nombre}: {formato(activo.valores[s.clave] ?? 0)}</span>
            ))}
            <span>Total: <strong>{formato(totales[indice!])}</strong></span>
          </div>
        )}
      </div>
      {!leyendaArriba && leyenda}
      <p className="solo-lector" aria-live="polite">{textoActivo}</p>
    </figure>
  )
}
