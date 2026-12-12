import { RANGOS, type RangoAntiguedad } from '../../api/tipos'
import { pesos } from '../numeros'

/** S-79: rangos de más de 30 días que, con valor, se marcan en advertencia. */
const ALERTA: RangoAntiguedad[] = ['d31_60', 'd61_90', 'mas_90']

/**
 * S-13: cartera por rango de antigüedad (al día, 1-30, 31-60, 61-90, +90 días vencidos), compacta (S-124): barra
 * delgada proporcional y una línea con punto, nombre y monto de cada rango. No depende solo del color; los de más de
 * 30 días con valor van además en negrita, en advertencia y con «(vencido)» (S-79). Las cifras vienen del backend.
 */
export default function BarraAntiguedad({ valores, titulo = 'Antigüedad de la cartera', cajas = false }: {
  valores: Record<RangoAntiguedad, string>
  titulo?: string
  /** S-124 (detalles de cartera y cuentas): título a la vista y cinco cajitas iguales en vez de la línea de la lista. */
  cajas?: boolean
}) {
  const total = RANGOS.reduce((s, r) => s + Number(valores[r.clave]), 0)

  return (
    <figure className={cajas ? 'cartera-antiguedad en-cajas' : 'cartera-antiguedad'}>
      <figcaption className={cajas ? 'cartera-antiguedad-titulo' : 'solo-lector'}>{titulo}</figcaption>
      <div className="cartera-antiguedad-barra" aria-hidden>
        {total > 0 && RANGOS.map((r) => {
          const v = Number(valores[r.clave])
          return v > 0 ? <span key={r.clave} className={`tramo ${r.clave}`} style={{ flexGrow: v }} /> : null
        })}
      </div>
      <ul className="cartera-antiguedad-rangos">
        {RANGOS.map((r) => {
          const conValor = Number(valores[r.clave]) > 0
          const alerta = conValor && ALERTA.includes(r.clave)
          return (
            <li key={r.clave} className={alerta ? 'con-valor antiguedad-alerta' : conValor ? 'con-valor' : ''}>
              <span className={`punto ${r.clave}`} aria-hidden />
              <span className="rango-nombre">{r.clave === 'al_dia' ? r.texto : `${r.texto} días`}{alerta && <span className="solo-lector"> (vencido)</span>}</span>
              <strong>{pesos(valores[r.clave] ?? '0')}</strong>
            </li>
          )
        })}
      </ul>
    </figure>
  )
}
