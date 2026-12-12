import Muestra from './Muestra'

interface Lado { nombre: string; dias: string }

/**
 * S-147: leyenda de los dos meses, arriba de toda la pantalla. Texto real (no solo color): el nombre del mes,
 * su papel («Período principal» o «Se compara con») y la marca que lo acompaña en cifras, gráficos y tablas.
 * S-175: dice también qué días entran de cada mes y, mientras llegan las cifras de otro mes, «Actualizando las cifras…»
 * (las que se ven todavía son las anteriores y se muestran atenuadas).
 */
export default function PeriodosComparados({ a, b, actualizando = false }: { a: Lado; b: Lado; actualizando?: boolean }) {
  return (
    <div className="comp-meses-fila">
      <ul className="comp-periodos" aria-label="Meses que se comparan">
        <li className="comp-periodo comp-periodo-a">
          <Muestra periodo="a" />
          <span className="comp-periodo-texto"><strong>{a.nombre}</strong><small>Período principal · {a.dias}</small></span>
        </li>
        <li className="comp-periodo comp-periodo-b">
          <span className="comp-periodo-frente" aria-hidden="true">frente a</span>
          <Muestra periodo="b" />
          <span className="comp-periodo-texto"><strong>{b.nombre}</strong><small>Se compara con · {b.dias}</small></span>
        </li>
      </ul>
      <p className="comp-actualizando" role="status">
        {actualizando && <><span className="comp-girando" aria-hidden="true" />Actualizando las cifras…</>}
      </p>
    </div>
  )
}
