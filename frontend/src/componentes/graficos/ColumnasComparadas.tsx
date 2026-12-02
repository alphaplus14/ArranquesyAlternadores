import { useAncho } from '../../hooks/useAncho'
import { pesos } from '../numeros'
import { cifraCorta, marcasEje, pesosCortos, topeEje, useIndiceActivo } from './comun'
import VacioGrafico from './VacioGrafico'
import './graficos.css'

export interface PeriodoColumna { etiqueta: string; valor: number; sinDatos?: boolean }

const ALTO = 240
const M = { arriba: 30, derecha: 12, abajo: 40, izquierda: 60 }

/**
 * S-147: dos columnas, período A (azul marino) contra B (gris azulado con rayas). Esquinas superiores redondeadas,
 * valor corto escrito encima y exacto en el tooltip; solo rejilla horizontal. Con A y B en 0 (o B sin datos y A en 0),
 * en vez de ejes vacíos se muestra un estado vacío de la misma altura. Teclado: ← → recorren las columnas.
 */
export default function ColumnasComparadas({ a, b, nombre, resumen }: { a: PeriodoColumna; b: PeriodoColumna; nombre: string; resumen: string }) {
  const { ref, ancho } = useAncho<HTMLDivElement>()
  const { indice, setIndice, onKeyDown, onFocus } = useIndiceActivo(2)
  const columnas = [a, b]
  const vacio = a.valor === 0 && (b.sinDatos || b.valor === 0)
  if (vacio) return <VacioGrafico />

  const anchoUtil = Math.max(0, ancho - M.izquierda - M.derecha)
  const altoUtil = ALTO - M.arriba - M.abajo
  const tope = topeEje(Math.max(...columnas.map((c) => Math.max(0, c.valor))))
  const y = (v: number) => M.arriba + altoUtil - (Math.max(0, v) / tope) * altoUtil
  const paso = anchoUtil / 2
  const grosor = Math.max(40, Math.min(72, paso * 0.55))
  const activa = indice !== null ? columnas[indice] : null

  return (
    <figure className="grafico">
      <div className="grafico-lienzo" ref={ref} style={{ minHeight: ALTO }}>
        {ancho > 0 && (
          <svg
            width={ancho} height={ALTO} role="img" tabIndex={0} className="grafico-svg"
            aria-label={`${resumen}. Use las flechas para recorrer las columnas.`}
            onKeyDown={onKeyDown} onFocus={onFocus} onMouseLeave={() => setIndice(null)}
          >
            <defs>
              <pattern id="rayas-b" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                <rect width="6" height="6" fill="var(--grafico-b)" />
                <rect width="2" height="6" fill="rgba(255,255,255,0.55)" />
              </pattern>
            </defs>
            {marcasEje(tope).map((v) => (
              <g key={v}>
                <line x1={M.izquierda} x2={ancho - M.derecha} y1={y(v)} y2={y(v)} className="grafico-rejilla" opacity={v === 0 ? 1 : 0.6} />
                <text x={M.izquierda - 8} y={y(v)} className="grafico-eje" textAnchor="end" dominantBaseline="middle">{v === 0 ? '0' : cifraCorta(v)}</text>
              </g>
            ))}
            {columnas.map((c, i) => {
              const cx = M.izquierda + paso * i + paso / 2
              const x0 = cx - grosor / 2
              const alto = c.sinDatos ? 0 : Math.max(c.valor > 0 ? 3 : 0, M.arriba + altoUtil - y(c.valor))
              const r = Math.min(8, grosor / 2, alto)
              const arriba = M.arriba + altoUtil - alto
              return (
                <g key={c.etiqueta} onMouseEnter={() => setIndice(i)} opacity={indice === null || indice === i ? 1 : 0.65}>
                  <rect x={cx - paso / 2} y={M.arriba} width={paso} height={altoUtil} fill="transparent" />
                  {alto > 0 && (
                    <path
                      d={`M${x0},${arriba + alto} V${arriba + r} Q${x0},${arriba} ${x0 + r},${arriba} H${x0 + grosor - r} Q${x0 + grosor},${arriba} ${x0 + grosor},${arriba + r} V${arriba + alto} Z`}
                      fill={i === 0 ? 'var(--grafico-a)' : 'url(#rayas-b)'}
                      stroke={i === 0 ? undefined : 'var(--grafico-b)'}
                    />
                  )}
                  <text x={cx} y={arriba - 8} className="grafico-valor" textAnchor="middle">{c.sinDatos ? 'Sin datos' : pesosCortos(c.valor)}</text>
                  <text x={cx} y={ALTO - 14} className="grafico-eje" textAnchor="middle" style={{ textTransform: 'capitalize' }}>{c.etiqueta}</text>
                </g>
              )
            })}
          </svg>
        )}
        {activa && indice !== null && ancho > 0 && (
          <div className="grafico-tooltip" role="status" style={{ left: Math.min(Math.max(0, M.izquierda + paso * indice + paso / 2 - 90), Math.max(0, ancho - 180)), top: 0 }}>
            <strong style={{ textTransform: 'capitalize' }}>{activa.etiqueta}</strong>
            <span>{nombre}: {activa.sinDatos ? 'Sin datos' : pesos(activa.valor)}</span>
          </div>
        )}
      </div>
    </figure>
  )
}
