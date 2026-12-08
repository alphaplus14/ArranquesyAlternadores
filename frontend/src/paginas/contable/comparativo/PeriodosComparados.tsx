import Muestra from './Muestra'

/**
 * S-147: leyenda de los dos meses, arriba de toda la pantalla. Texto real (no solo color): el nombre del mes,
 * su papel («Período principal» o «Se compara con») y la marca que lo acompaña en cifras, gráficos y tablas.
 */
export default function PeriodosComparados({ a, b }: { a: string; b: string }) {
  return (
    <ul className="comp-periodos" aria-label="Meses que se comparan">
      <li className="comp-periodo comp-periodo-a">
        <Muestra periodo="a" />
        <span className="comp-periodo-texto"><strong>{a}</strong><small>Período principal</small></span>
      </li>
      <li className="comp-periodo comp-periodo-b">
        <Muestra periodo="b" />
        <span className="comp-periodo-texto"><strong>{b}</strong><small>Se compara con</small></span>
      </li>
    </ul>
  )
}
