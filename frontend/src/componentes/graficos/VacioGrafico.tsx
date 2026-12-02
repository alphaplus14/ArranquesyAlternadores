import './graficos.css'

/** S-147: estado vacío de un gráfico del comparativo; reserva la misma altura para que las tarjetas no salten. */
export default function VacioGrafico({ texto = 'Sin movimientos en estos períodos', alto = 240 }: { texto?: string; alto?: number }) {
  return (
    <div className="grafico-vacio" style={{ height: alto }} role="status">
      <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M4 20h16M6 16v-4M10 16V8M14 16v-6M18 16V5" />
      </svg>
      <span>{texto}</span>
    </div>
  )
}
