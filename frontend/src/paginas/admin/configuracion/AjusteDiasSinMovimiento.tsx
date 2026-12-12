import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api, mensajeError } from '../../../api/cliente'
import TarjetaAjuste from './TarjetaAjuste'

/** S-45 e: días sin venta para que el panel considere estancada una referencia (30 a 730; 120 por defecto). */
const DIAS_MIN = 30
const DIAS_MAX = 730

function errorDias(texto: string): string | null {
  const t = texto.trim()
  if (t === '') return 'Escriba los días.'
  if (!/^\d+$/.test(t)) return 'Use un número entero de días.'
  const n = Number(t)
  return n < DIAS_MIN || n > DIAS_MAX ? `Entre ${DIAS_MIN} y ${DIAS_MAX} días.` : null
}

/** El ancla #panel-gestion la usa «Cambiar valor por defecto» del panel. */
export default function AjusteDiasSinMovimiento() {
  const qc = useQueryClient()
  const actual = useQuery({
    queryKey: ['configuracion', 'dias-sin-movimiento'],
    queryFn: async () => (await api.get<{ valor: number }>('/configuracion/dias-sin-movimiento')).data.valor,
  })
  const [valor, setValor] = useState('')
  const [guardado, setGuardado] = useState(false)
  useEffect(() => {
    if (actual.data !== undefined) setValor(String(actual.data))
  }, [actual.data])

  const guardar = useMutation({
    mutationFn: async () => (await api.put<{ valor: number }>('/configuracion/dias-sin-movimiento', { valor: Number(valor.trim()) })).data.valor,
    onSuccess: (v) => {
      qc.setQueryData(['configuracion', 'dias-sin-movimiento'], v)
      qc.invalidateQueries({ queryKey: ['panel', 'sin-movimiento'] })
      setGuardado(true)
    },
  })
  const error = errorDias(valor)
  const sinCambios = actual.data !== undefined && String(actual.data) === valor.trim()
  const cambiar = (v: string) => { setValor(v); setGuardado(false) }

  return (
    <TarjetaAjuste
      id="panel-gestion"
      titulo="Días sin movimiento"
      efecto="Un producto con existencia que no se vende en estos días se considera estancado."
      afecta="el Panel de gestión, en «Stock estancado»."
      actual={actual.data !== undefined ? `${actual.data} días` : null}
      nuevo={actual.data !== undefined && !sinCambios && error === null ? `${Number(valor.trim())} días` : null}
      cargando={actual.isLoading}
      errorCarga={actual.isError ? mensajeError(actual.error) : null}
      onEnviar={() => { setGuardado(false); guardar.mutate() }}
      deshabilitado={actual.isLoading || guardar.isPending || sinCambios || error !== null}
      pendiente={guardar.isPending}
      hayCambio={actual.data !== undefined && !sinCambios}
      onDeshacer={() => cambiar(String(actual.data))}
      guardado={guardado}
      errorGuardar={guardar.isError ? mensajeError(guardar.error) : null}
      mensajeGuardado="Guardado. El stock estancado del panel ya usa el nuevo valor."
    >
      <label htmlFor="dias-sin-movimiento">Días sin movimiento</label>
      <input
        id="dias-sin-movimiento"
        type="number"
        min={DIAS_MIN}
        max={DIAS_MAX}
        step="1"
        inputMode="numeric"
        value={valor}
        aria-invalid={error !== null}
        aria-describedby="dias-sin-movimiento-ayuda"
        onChange={(e) => cambiar(e.target.value)}
      />
      <p id="dias-sin-movimiento-ayuda" className={error ? 'ayuda error' : 'ayuda'}>
        {error ?? `Entre ${DIAS_MIN} y ${DIAS_MAX} días; 120 por defecto.`}
      </p>
    </TarjetaAjuste>
  )
}
