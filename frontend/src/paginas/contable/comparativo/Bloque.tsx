import { useId, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import BotonFila from '../../../componentes/BotonFila'
import Icono, { type IconoNombre } from '../../../componentes/Icono'
import Muestra from './Muestra'
import { idBloque } from './navegacion'

/** S-147: cada área tiene su icono (los del menú) y su acento (tokens --comp-* de `comparativo.css`). */
export type Area = 'compras' | 'ventas' | 'cartera' | 'proveedores' | 'devoluciones'
const ICONOS: Record<Area, IconoNombre> = { compras: 'ingreso', ventas: 'venta', cartera: 'billetera', proveedores: 'edificio', devoluciones: 'devolucion' }

export function AreaIcono({ area }: { area: Area }) {
  return <span className="comp-area-icono" aria-hidden="true"><Icono nombre={ICONOS[area]} /></span>
}

/** Cifra principal del bloque y, a su lado si el bloque es ancho, el detalle. */
export function Destacado({ cifra, children }: { cifra: ReactNode; children: ReactNode }) {
  return (
    <div className="comp-destacado">
      {cifra}
      {children}
    </div>
  )
}

/**
 * Cifras secundarias del bloque, agrupadas bajo «Detalle». En bloques anchos, una fila de encabezados con la marca de
 * cada mes (solo visual: cada valor ya dice su mes a los lectores de pantalla).
 */
export function Detalle({ a, b, children }: { a: string; b: string; children: ReactNode }) {
  return (
    <div className="comp-detalle">
      <h4>Detalle</h4>
      <div className="comp-detalle-cabeza" aria-hidden="true">
        <span />
        <span><Muestra periodo="a" />{a}</span>
        <span><Muestra periodo="b" />{b}</span>
        <span>Cambio</span>
      </div>
      <ul className="comp-filas">{children}</ul>
    </div>
  )
}

/**
 * Bloque de un área: cabecera con icono, nombre y qué mide; el contenido (de lo general a lo particular); la tabla
 * plegable equivalente a los gráficos; y, al pie, las dos acciones del bloque siempre en el mismo lugar:
 * «Ver datos en tabla» y «Ver informe de …» (enlace con forma de botón: también se puede abrir en otra pestaña).
 * En la tabla, las columnas de los meses llevan la misma marca que en la leyenda.
 */
export default function Bloque({ area, titulo, descripcion, informe, nombreInforme, desde, hasta, resumen, children, tabla }: {
  area: Area; titulo: string; descripcion: string; informe: string; nombreInforme: string; desde: string; hasta: string
  resumen: string; children: ReactNode; tabla: { cabeza: string[]; filas: string[][] }
}) {
  const id = useId()
  const [tablaVisible, setTablaVisible] = useState(false)
  const idTabla = `${id}-tabla`
  return (
    <section id={idBloque(area)} tabIndex={-1} className="panel comp-bloque" data-area={area} aria-labelledby={id}>
      <div className="comp-bloque-cabeza">
        <h3 id={id} className="comp-bloque-titulo"><AreaIcono area={area} />{titulo}</h3>
        <p className="ayuda comp-bloque-descripcion">{descripcion}</p>
      </div>
      <p className="solo-lector">{resumen}</p>
      <div className="comp-contenido">{children}</div>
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
      <div className="comp-bloque-pie">
        {/* Botón estándar (BotonFila): plegar y desplegar la tabla equivalente del gráfico, justo encima de este pie. */}
        <BotonFila
          variante="tabla"
          etiqueta={tablaVisible ? 'Ocultar tabla' : 'Ver datos en tabla'}
          descripcion={`${tablaVisible ? 'Ocultar' : 'Ver'} la tabla de datos de ${titulo}`}
          expandido={tablaVisible}
          controla={idTabla}
          onClick={() => setTablaVisible((v) => !v)}
        />
        <Link
          className="boton secundario comp-boton-informe"
          to={`/contable/informes?informe=${informe}&desde=${desde}&hasta=${hasta}`}
          title="Abre el informe con el mismo período"
        >
          <span>Ver informe de {nombreInforme}</span><Icono nombre="abrir" />
        </Link>
      </div>
    </section>
  )
}
