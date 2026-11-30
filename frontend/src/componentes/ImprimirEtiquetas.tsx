import { useState } from 'react'
import { mensajeError } from '../api/cliente'
import { useImprimirEtiquetas, useTamanosEtiqueta } from '../hooks/useEtiquetas'
import { Alerta } from './CentroAlertas'

/**
 * RF-03 / S-39: elegir el tamaño e imprimir (abrir el PDF) las etiquetas de unas unidades o de las
 * unidades creadas por un ajuste de entrada. Imprimirlas las marca como etiquetadas (S-31).
 */
export default function ImprimirEtiquetas({ cuerpo, cantidad }: {
  /** { ajuste_id } o { unidad_ids }. */
  cuerpo: { ajuste_id: number } | { unidad_ids: number[] }
  cantidad: number
}) {
  const [tamano, setTamano] = useState('pequeno')
  const tamanos = useTamanosEtiqueta()
  const imprimir = useImprimirEtiquetas()

  return (
    <div className="imprimir-etiquetas">
      <label>Tamaño de la etiqueta
        <select value={tamano} onChange={(e) => setTamano(e.target.value)}>
          {(tamanos.data ?? []).map((t) => <option key={t.clave} value={t.clave}>{t.nombre} ({t.ancho}×{t.alto} mm)</option>)}
        </select>
      </label>
      <button type="button" className="primario boton-44" disabled={imprimir.isPending || !tamanos.data} onClick={() => imprimir.mutate({ ...cuerpo, tamano })}>
        {imprimir.isPending ? 'Generando…' : `Imprimir ${cantidad === 1 ? 'la etiqueta' : `${cantidad} etiquetas`}`}
      </button>
      {imprimir.enlace && <a className="enlace" href={imprimir.enlace} target="_blank" rel="noreferrer">Abrir PDF</a>}
      {imprimir.isError && <Alerta tono="error">{mensajeError(imprimir.error)}</Alerta>}
    </div>
  )
}
