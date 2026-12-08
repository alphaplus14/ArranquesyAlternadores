import { useId, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import BotonFila from '../../../componentes/BotonFila'
import Icono, { type IconoNombre } from '../../../componentes/Icono'
import LeyendaPeriodos from '../../../componentes/graficos/LeyendaPeriodos'
import Muestra from './Muestra'

/** S-147: cada área tiene su icono (los del menú) y su acento (tokens --comp-* de `comparativo.css`). */
export type Area = 'compras' | 'ventas' | 'cartera' | 'proveedores' | 'devoluciones'
const ICONOS: Record<Area, IconoNombre> = { compras: 'ingreso', ventas: 'venta', cartera: 'billetera', proveedores: 'edificio', devoluciones: 'devolucion' }

export function AreaIcono({ area }: { area: Area }) {
  return <span className="comp-area-icono" aria-hidden="true"><Icono nombre={ICONOS[area]} /></span>
}

/** Cifra principal del bloque y, a su lado (o debajo, si no cabe), el gráfico A contra B con la leyenda de los meses. */
export function Destacado({ cifra, grafico, a, b }: { cifra: ReactNode; grafico: ReactNode; a: string; b: string }) {
  return (
    <div className="comp-destacado">
      {cifra}
      <div className="comp-destacado-grafico">
        <LeyendaPeriodos a={a} b={b} />
        {grafico}
      </div>
    </div>
  )
}

/** Cifras secundarias del bloque, agrupadas bajo «Detalle». */
export function Detalle({ children }: { children: ReactNode }) {
  return (
    <div className="comp-detalle">
      <h3>Detalle</h3>
      <ul className="comp-filas">{children}</ul>
    </div>
  )
}

/**
 * Bloque de un área: cabecera con icono, nombre y «Ver informe»; el contenido (de lo general a lo particular) y, al pie,
 * la tabla plegable equivalente a los gráficos. En la tabla, las columnas de los meses llevan la misma marca que en la leyenda.
 */
export default function Bloque({ area, titulo, informe, desde, hasta, resumen, children, tabla }: {
  area: Area; titulo: string; informe: string; desde: string; hasta: string; resumen: string; children: ReactNode; tabla: { cabeza: string[]; filas: string[][] }
}) {
  const id = useId()
  const navegar = useNavigate()
  const [tablaVisible, setTablaVisible] = useState(false)
  const idTabla = `${id}-tabla`
  return (
    <section className="panel comp-bloque" data-area={area} aria-labelledby={id}>
      <div className="comp-bloque-cabeza">
        <h2 id={id} className="comp-bloque-titulo"><AreaIcono area={area} />{titulo}</h2>
        {/* Botón del sistema de botones de fila (S-78): misma ruta y período de siempre, sin subrayado de enlace. */}
        <BotonFila
          variante="abrir"
          etiqueta="Ver informe"
          descripcion={`Ver informe de ${titulo}`}
          onClick={() => navegar(`/contable/informes?informe=${informe}&desde=${desde}&hasta=${hasta}`)}
        />
      </div>
      <p className="solo-lector">{resumen}</p>
      <div className="comp-contenido">{children}</div>
      {/* Botón estándar (BotonFila): plegar y desplegar la tabla equivalente del gráfico. */}
      <div className="comp-tabla-accion">
        <BotonFila
          variante="tabla"
          etiqueta={tablaVisible ? 'Ocultar tabla' : 'Ver datos en tabla'}
          descripcion={`${tablaVisible ? 'Ocultar' : 'Ver'} la tabla de datos de ${titulo}`}
          expandido={tablaVisible}
          controla={idTabla}
          onClick={() => setTablaVisible((v) => !v)}
        />
      </div>
      <div className="comp-tabla" id={idTabla} hidden={!tablaVisible} role="region" aria-label={`Datos de ${titulo}`} tabIndex={0}>
        <table>
          <caption className="solo-lector">{titulo}: datos del gráfico</caption>
          <thead>
            <tr>
              {tabla.cabeza.map((c, j) => (
                <th key={j} scope="col" className={j === 0 ? undefined : 'col-numero'}>
                  {j === 1 && <Muestra periodo="a" />}{j === 2 && <Muestra periodo="b" />}{c}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {tabla.filas.map((f, i) => (
              <tr key={i}>
                {f.map((c, j) => (j === 0 ? <th key={j} scope="row">{c}</th> : <td key={j} className={`col-numero${j === 1 ? ' comp-col-a' : ''}`}>{c}</td>))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}
