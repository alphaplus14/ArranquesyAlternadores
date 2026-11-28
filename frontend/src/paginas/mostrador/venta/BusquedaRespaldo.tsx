import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { api } from '../../../api/cliente'
import { NOMBRE_CALIDAD, type Referencia } from '../../../api/tipos'
import Dialogo, { DialogoSeccion } from '../../../componentes/Dialogo'
import ListaEleccion, { type FilaEleccion } from '../../../componentes/ListaEleccion'
import { useDebounce } from '../../../hooks/useDebounce'
import BotonCancelar from '../../../componentes/BotonCancelar'

/**
 * RF-12: buscar por código de barras, referencia, código universal o descripción y elegir la unidad.
 * El orden lo da el backend (código antes que descripción, con existencia primero); aquí no se reordena.
 */
export function BusquedaRespaldo({ onElegir, onCerrar }: { onElegir: (codigo: string) => void; onCerrar: () => void }) {
  // Es el tipo Unidad de api/tipos; se deriva aquí para no tocar los imports del archivo.
  type Unidad = NonNullable<Referencia['unidades_disponibles']>[number]
  const [q, setQ] = useState('')
  const termino = useDebounce(q.trim())

  const resultado = useQuery({
    queryKey: ['buscar', termino],
    queryFn: async () => (await api.get<{ unidad: Unidad | null; referencias: Referencia[] }>('/buscar', { params: { q: termino } })).data,
    enabled: termino.length >= 2,
  })

  const filas: FilaEleccion[] = []
  const unidad = resultado.data?.unidad
  if (unidad) {
    filas.push({
      id: `unidad-${unidad.id}`,
      titulo: unidad.codigo_barras,
      meta: [unidad.referencia?.codigo_referencia, unidad.referencia?.descripcion].filter(Boolean).join(' · '),
      detalle: unidad.estado === 'disponible' ? 'Unidad leída' : 'Esta unidad ya no está disponible',
      onElegir: unidad.estado === 'disponible' ? () => onElegir(unidad.codigo_barras) : undefined,
    })
  }
  for (const r of resultado.data?.referencias ?? []) {
    const disponibles = r.unidades_disponibles ?? []
    const meta = [r.codigo_universal?.codigo, r.calidad && NOMBRE_CALIDAD[r.calidad], r.proveedor?.nombre, `existencia ${r.existencia}`].filter(Boolean).join(' · ')
    if (disponibles.length === 1) {
      filas.push({
        id: r.id,
        titulo: r.codigo_referencia,
        meta,
        detalle: r.descripcion,
        agotada: r.existencia <= 0,
        onElegir: () => onElegir(disponibles[0].codigo_barras),
      })
    } else {
      filas.push({
        id: r.id,
        titulo: r.codigo_referencia,
        meta,
        detalle: disponibles.length === 0 ? 'Sin unidades disponibles' : r.descripcion,
        agotada: r.existencia <= 0,
        acciones: disponibles.map((u) => ({ id: String(u.id), texto: u.codigo_barras, mono: true, onElegir: () => onElegir(u.codigo_barras) })),
      })
    }
  }

  return (
    <Dialogo
      titulo="Buscar sin escáner"
      descripcion="Código de barras, referencia, universal o descripción"
      variante="ancha"
      confirmarSalida={false}
      onCerrar={onCerrar}
      pie={<BotonCancelar>Cerrar</BotonCancelar>}
    >
      <DialogoSeccion>
        <input autoFocus placeholder="Ej. alternador hilux" aria-label="Buscar unidad" value={q} onChange={(e) => setQ(e.target.value)} />
        <ListaEleccion
          filas={termino.length < 2 ? [] : filas}
          pendiente={resultado.isFetching}
          vacio={termino.length < 2 ? 'Escriba al menos 2 caracteres.' : 'Sin resultados.'}
        />
      </DialogoSeccion>
    </Dialogo>
  )
}
