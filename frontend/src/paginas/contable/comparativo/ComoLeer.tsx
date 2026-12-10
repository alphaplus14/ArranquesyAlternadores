import Icono from '../../../componentes/Icono'
import Muestra from './Muestra'

/**
 * S-175: ayuda plegable para leer la pantalla. Explica las marcas de los meses y la variación con las mismas reglas
 * de S-147 (la variación es neutra: subir no es bueno ni malo por sí solo). No calcula nada.
 */
export default function ComoLeer() {
  return (
    <details className="comp-como-leer">
      <summary><Icono nombre="info" /><span>¿Cómo leer este comparativo?</span></summary>
      <ul>
        <li><Muestra periodo="a" /> <strong>Cuadro lleno:</strong> el mes principal. <Muestra periodo="b" /> <strong>Cuadro a rayas:</strong> el mes con que se compara.</li>
        <li>La flecha y el porcentaje dicen cuánto cambió cada cifra frente al mes de comparación. No dicen si el cambio es bueno o malo: eso depende de la cifra.</li>
        <li><strong>Nuevo:</strong> el mes de comparación estaba en cero. <strong>—:</strong> los dos meses están en cero. <strong>Sin datos:</strong> el mes de comparación es anterior al primer registro del sistema.</li>
        <li>Las cifras son las mismas de los informes. Con «Ver informe de …», al pie de cada bloque, se abre el informe con el mismo período.</li>
      </ul>
    </details>
  )
}
