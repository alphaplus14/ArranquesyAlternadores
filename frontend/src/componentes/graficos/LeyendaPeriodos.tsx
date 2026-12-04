import './graficos.css'

/** S-147: leyenda de los dos períodos del comparativo. Color y patrón (B lleva rayas): nunca solo color. */
export default function LeyendaPeriodos({ a, b }: { a: string; b: string }) {
  return (
    <ul className="comp-leyenda" aria-label="Leyenda de los períodos">
      <li><span className="grafico-muestra comp-a" aria-hidden="true" />{a}</li>
      <li><span className="grafico-muestra comp-b rayas" aria-hidden="true" />{b}</li>
    </ul>
  )
}
