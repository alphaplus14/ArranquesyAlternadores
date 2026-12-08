/**
 * S-147: marca fija de cada período en toda la pantalla (leyenda, cifras y encabezados de tabla).
 * A: cuadro lleno del color del período principal. B: cuadro a rayas. Nunca solo color: también cambia la forma.
 */
export default function Muestra({ periodo }: { periodo: 'a' | 'b' }) {
  return <span className={`comp-muestra comp-muestra-${periodo}`} aria-hidden="true" />
}

/** Trama a rayas del período B para las barras SVG por proveedor (la toma `comparativo.css` con `url(#comp-rayas-b)`). */
export function TramaPeriodoB() {
  return (
    <svg className="comp-tramas" width="0" height="0" aria-hidden="true" focusable="false">
      <defs>
        <pattern id="comp-rayas-b" width="3" height="10" patternUnits="userSpaceOnUse">
          <rect width="3" height="10" className="comp-trama-fondo" />
          <rect width="1.1" height="10" className="comp-trama-raya" />
        </pattern>
      </defs>
    </svg>
  )
}
