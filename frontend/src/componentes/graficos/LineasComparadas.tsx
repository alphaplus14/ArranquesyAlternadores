import { useAncho } from '../../hooks/useAncho'
import { pesos } from '../numeros'
import { cifraCorta, marcasEje, topeEje, useIndiceActivo } from './comun'
import VacioGrafico from './VacioGrafico'
import './graficos.css'

export interface PuntoAcumulado { dia: number; a: number | null; b: number | null }

const ALTO = 240
const M = { arriba: 16, derecha: 14, abajo: 34, izquierda: 60 }

/**
 * S-147: acumulado por día del mes, A con línea sólida y área suave, B punteada; los puntos solo aparecen al pasar el
 * cursor (o recorrer con ← →) y el tooltip trae ambos valores del mismo día. Sin movimientos: estado vacío de la misma altura.
 */
export default function LineasComparadas({ puntos, a, b, nombre, resumen }: { puntos: PuntoAcumulado[]; a: string; b: string; nombre: string; resumen: string }) {
  const { ref, ancho } = useAncho<HTMLDivElement>()
  const { indice, setIndice, onKeyDown, onFocus } = useIndiceActivo(puntos.length)
  const maximo = Math.max(0, ...puntos.flatMap((p) => [p.a ?? 0, p.b ?? 0]))
  if (maximo === 0) return <VacioGrafico />

  const n = puntos.length
  const util = Math.max(0, ancho - M.izquierda - M.derecha)
  const tope = topeEje(maximo)
  const x = (i: number) => M.izquierda + (n > 1 ? (util * i) / (n - 1) : util / 2)
  const y = (v: number) => M.arriba + (ALTO - M.arriba - M.abajo) * (1 - v / tope)
  const trazo = (clave: 'a' | 'b') => puntos.map((p, i) => ({ p, i })).filter(({ p }) => p[clave] !== null)
    .map(({ p, i }, k) => `${k === 0 ? 'M' : 'L'}${x(i)},${y(p[clave] as number)}`).join(' ')
  const conA = puntos.map((p, i) => ({ p, i })).filter(({ p }) => p.a !== null)
  const area = conA.length > 1
    ? `${trazo('a')} L${x(conA[conA.length - 1].i)},${y(0)} L${x(conA[0].i)},${y(0)} Z`
    : ''
  const marcasX = puntos.map((p) => p.dia).filter((d, i, l) => d === 1 || d % 5 === 0 || (i === l.length - 1 && d - (Math.floor(d / 5) * 5) >= 3))
  const activo = indice !== null ? puntos[indice] : null
  const alMover = (e: React.MouseEvent<SVGSVGElement>) => {
    const caja = e.currentTarget.getBoundingClientRect()
    const i = n > 1 ? Math.round(((e.clientX - caja.left - M.izquierda) / util) * (n - 1)) : 0
    setIndice(Math.min(n - 1, Math.max(0, i)))
  }

  return (
    <figure className="grafico">
      <div className="grafico-lienzo" ref={ref} style={{ minHeight: ALTO }}>
        {ancho > 0 && (
          <svg
            width={ancho} height={ALTO} role="img" tabIndex={0} className="grafico-svg"
            aria-label={`${resumen}. Use las flechas para recorrer los días.`}
            onKeyDown={onKeyDown} onFocus={onFocus} onMouseMove={alMover} onMouseLeave={() => setIndice(null)}
          >
            {marcasEje(tope).map((v) => (
              <g key={v}>
                <line x1={M.izquierda} x2={ancho - M.derecha} y1={y(v)} y2={y(v)} className="grafico-rejilla" opacity={v === 0 ? 1 : 0.6} />
                <text x={M.izquierda - 8} y={y(v)} className="grafico-eje" textAnchor="end" dominantBaseline="middle">{v === 0 ? '0' : cifraCorta(v)}</text>
              </g>
            ))}
            {marcasX.map((d) => <text key={d} x={x(d - 1)} y={ALTO - 12} className="grafico-eje" textAnchor="middle">{d}</text>)}
            {area && <path d={area} fill="var(--grafico-a)" opacity="0.1" />}
            <path d={trazo('b')} className="grafico-linea" stroke="var(--grafico-b)" strokeWidth="2.5" strokeDasharray="6 4" />
            <path d={trazo('a')} className="grafico-linea" stroke="var(--grafico-a)" strokeWidth="2.5" />
            {activo && indice !== null && (
              <g>
                <line x1={x(indice)} x2={x(indice)} y1={M.arriba} y2={y(0)} className="grafico-guia" />
                {activo.b !== null && <circle cx={x(indice)} cy={y(activo.b)} r="4.5" className="grafico-punto" stroke="var(--grafico-b)" />}
                {activo.a !== null && <circle cx={x(indice)} cy={y(activo.a)} r="4.5" className="grafico-punto" stroke="var(--grafico-a)" />}
              </g>
            )}
          </svg>
        )}
        {activo && indice !== null && ancho > 0 && (
          <div className="grafico-tooltip" role="status" style={{ left: Math.min(Math.max(0, x(indice) + 12), Math.max(0, ancho - 180)), top: 0 }}>
            <strong>Día {activo.dia}</strong>
            <span><svg width="22" height="8" aria-hidden="true"><line x1="0" x2="22" y1="4" y2="4" stroke="var(--grafico-a)" strokeWidth="3" /></svg><span style={{ textTransform: 'capitalize' }}>{a}</span>: {activo.a === null ? '—' : pesos(activo.a)}</span>
            <span><svg width="22" height="8" aria-hidden="true"><line x1="0" x2="22" y1="4" y2="4" stroke="var(--grafico-b)" strokeWidth="3" strokeDasharray="5 3" /></svg><span style={{ textTransform: 'capitalize' }}>{b}</span>: {activo.b === null ? 'Sin datos' : pesos(activo.b)}</span>
            <span className="solo-lector">{nombre}</span>
          </div>
        )}
      </div>
      <p className="grafico-pie">Línea sólida: {a}. Línea punteada: {b}.</p>
    </figure>
  )
}
