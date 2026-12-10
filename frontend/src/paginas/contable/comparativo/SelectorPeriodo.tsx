import { useId } from 'react'
import ControlSegmentado, { type OpcionSegmento } from '../../../componentes/ControlSegmentado'
import Icono from '../../../componentes/Icono'
import { diaActual, mesActual, mesesPorAnio, moverMes, nombreMes } from './meses'

/** Filtros del Comparativo en la URL (los mismos de S-147: `periodo`, `comparar`, `mes_b`, `alcance`). */
export type FiltrosComparativo = { periodo: string; comparar: string; mes_b: string; alcance: string }
type Comparar = 'mes_anterior' | 'anio_anterior' | 'mes'
type Alcance = 'hasta_hoy' | 'mes_completo'

const COMPARAR: OpcionSegmento<Comparar>[] = [
  { valor: 'mes_anterior', texto: 'Mes anterior' },
  { valor: 'anio_anterior', texto: 'Mismo mes del año pasado' },
  { valor: 'mes', texto: 'Otro mes' },
]

/** Lista de meses (del más reciente hacia atrás, agrupada por año), con nombres en español en cualquier navegador. */
function ListaMeses({ id, valor, sinMes, onCambio, describedBy }: { id: string; valor: string; sinMes?: string; onCambio: (mes: string) => void; describedBy?: string }) {
  const actual = mesActual()
  return (
    <select id={id} className="comp-lista-meses" value={valor} onChange={(e) => onCambio(e.target.value)} aria-describedby={describedBy}>
      {mesesPorAnio(actual, 36, [valor]).map((g) => (
        <optgroup key={g.anio} label={g.anio}>
          {g.meses.filter((m) => m !== sinMes).map((m) => <option key={m} value={m}>{nombreMes(m)}{m === actual ? ' (este mes)' : ''}</option>)}
        </optgroup>
      ))}
    </select>
  )
}

/**
 * S-175: controles del Comparativo, de izquierda a derecha en el orden en que se deciden:
 * 1) el mes (flechas de 44 px para ir un mes atrás o adelante, la lista de meses y «Volver a este mes»);
 * 2) con qué se compara (opciones a la vista, no escondidas en una lista); con «Otro mes», la lista de ese mes;
 * 3) qué días: solo cuando el mes es el vigente (en un mes cerrado siempre se comparan los meses completos).
 * No se puede elegir un mes futuro ni el mismo mes en los dos lados: así no hay errores que corregir.
 * `mesB` es el mes que ya se está comparando (de la respuesta): al pasar a «Otro mes» se conserva, y las cifras no saltan.
 */
export default function SelectorPeriodo({ filtros, fijar, mesB }: { filtros: FiltrosComparativo; fijar: (cambios: Partial<FiltrosComparativo>) => void; mesB?: string }) {
  const id = useId()
  const actual = mesActual()
  const mesA = filtros.periodo || actual
  const esActual = mesA === actual
  const comparar: Comparar = filtros.comparar === 'anio_anterior' || filtros.comparar === 'mes' ? filtros.comparar : 'mes_anterior'
  const alcance: Alcance = filtros.alcance === 'mes_completo' ? 'mes_completo' : 'hasta_hoy'
  const anterior = moverMes(mesA, -1)
  const siguiente = moverMes(mesA, 1)

  const irAlMes = (mes: string) => {
    const cambios: Partial<FiltrosComparativo> = { periodo: mes === actual ? '' : mes }
    // Con «Otro mes», el mes de comparación nunca puede quedar igual al principal.
    if (comparar === 'mes' && filtros.mes_b === mes) cambios.mes_b = moverMes(mes, -1)
    fijar(cambios)
  }
  const cambiarComparar = (v: Comparar) => {
    if (v === 'mes') fijar({ comparar: 'mes', mes_b: filtros.mes_b || (mesB && mesB !== mesA ? mesB : anterior) })
    else fijar({ comparar: v, mes_b: '' })
  }

  return (
    <div className="comp-controles">
      <div className="comp-campo comp-campo-mes">
        <label className="etiqueta-campo" htmlFor={`${id}-mes`}>Mes</label>
        <div className="comp-paso">
          <button
            type="button" className="boton secundario comp-paso-boton comp-paso-anterior"
            aria-label={`Ver el mes anterior: ${nombreMes(anterior)}`} title={`Ver el mes anterior: ${nombreMes(anterior)}`}
            onClick={() => irAlMes(anterior)}
          ><Icono nombre="abrir" /></button>
          <ListaMeses id={`${id}-mes`} valor={mesA} onCambio={irAlMes} />
          <button
            type="button" className="boton secundario comp-paso-boton"
            aria-label={esActual ? 'Ver el mes siguiente: no disponible, este es el mes actual' : `Ver el mes siguiente: ${nombreMes(siguiente)}`}
            title={esActual ? 'Este es el mes actual: no hay un mes siguiente con datos' : `Ver el mes siguiente: ${nombreMes(siguiente)}`}
            disabled={esActual} onClick={() => irAlMes(siguiente)}
          ><Icono nombre="abrir" /></button>
          {/* En el mes actual no se ve, pero reserva su lugar: aparecer o desaparecer no mueve los demás controles. */}
          <button
            type="button" className="boton secundario comp-boton-hoy" data-oculto={esActual || undefined}
            aria-hidden={esActual || undefined} tabIndex={esActual ? -1 : undefined} disabled={esActual}
            onClick={() => irAlMes(actual)}
          >Volver a este mes</button>
        </div>
      </div>

      <div className="comp-campo comp-campo-comparar">
        <ControlSegmentado id={`${id}-comparar`} etiqueta="Comparar con" opciones={COMPARAR} valor={comparar} onCambio={cambiarComparar} />
        {comparar === 'mes' && (
          <div className="comp-campo comp-campo-mes-b">
            <label className="etiqueta-campo" htmlFor={`${id}-mes-b`}>Mes de comparación</label>
            <ListaMeses id={`${id}-mes-b`} valor={filtros.mes_b || anterior} sinMes={mesA} onCambio={(m) => fijar({ mes_b: m })} />
          </div>
        )}
      </div>

      <div className="comp-campo comp-campo-alcance">
        {esActual ? (
          <ControlSegmentado<Alcance>
            id={`${id}-alcance`} etiqueta="Días que se comparan" valor={alcance}
            opciones={[{ valor: 'hasta_hoy', texto: `Hasta el día ${diaActual()}` }, { valor: 'mes_completo', texto: 'Mes completo' }]}
            onCambio={(v) => fijar({ alcance: v === 'hasta_hoy' ? '' : 'mes_completo' })}
          />
        ) : (
          <>
            <span className="etiqueta-campo">Días que se comparan</span>
            <p className="comp-nota-cerrado"><Icono nombre="calendario" /><span>Mes cerrado: se comparan los meses completos.</span></p>
          </>
        )}
      </div>
    </div>
  )
}
