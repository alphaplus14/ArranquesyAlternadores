import { pesos } from '../numeros'
import { pesosCortos } from './comun'
import VacioGrafico from './VacioGrafico'
import './graficos.css'

export interface FilaProveedor { nombre: string; a: number; b: number | null }

/** S-147: barras horizontales por proveedor (top 5 + «Otros»): nombre completo y, por período, su barra con el valor al final. */
export default function ProveedoresComparados({ filas, a, b, resumen }: { filas: FilaProveedor[]; a: string; b: string; resumen: string }) {
  const maximo = Math.max(0, ...filas.flatMap((f) => [f.a, f.b ?? 0]))
  if (maximo === 0) return <VacioGrafico texto="Sin compras en estos períodos" alto={120} />

  return (
    <div className="prov-comp-region" role="region" aria-label="Compras por proveedor" tabIndex={0}>
    <ol className="prov-comp" aria-label={resumen}>
      {filas.map((f) => (
        <li key={f.nombre} className="prov-comp-fila">
          <span className="prov-comp-nombre" title={f.nombre}>{f.nombre}</span>
          <span className="prov-comp-barras">
            {([[a, f.a, 'a'], [b, f.b, 'b']] as const).map(([rotulo, valor, tipo]) => (
              <span key={tipo} className="prov-comp-barra" title={`${f.nombre}, ${rotulo}: ${valor === null ? 'Sin datos' : pesos(valor)}`}>
                <svg viewBox="0 0 100 10" preserveAspectRatio="none" aria-hidden="true">
                  <rect width="100" height="10" rx="2" className="barra-fondo" />
                  {valor !== null && valor > 0 && <rect width={Math.max(1.5, (valor / maximo) * 100)} height="10" rx="2" className={`prov-${tipo}`} />}
                </svg>
                <span className="barra-texto">{valor === null ? 'Sin datos' : pesosCortos(valor)}</span>
              </span>
            ))}
          </span>
        </li>
      ))}
    </ol>
    </div>
  )
}
