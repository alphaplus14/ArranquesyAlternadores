import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api, mensajeError } from '../../../api/cliente'
import CampoMoneda from '../../../componentes/CampoMoneda'
import { formatoNumero, leerNumero, pesos } from '../../../componentes/numeros'
import TarjetaAjuste from './TarjetaAjuste'

/** RF-25 (S-51): meta de venta diaria (pesos enteros). La caja compara el total del día contra ella. */
export default function AjusteMetaVenta() {
  const qc = useQueryClient()
  const actual = useQuery({
    queryKey: ['configuracion', 'meta-venta'],
    queryFn: async () => (await api.get<{ valor: string }>('/configuracion/meta-venta')).data.valor,
  })
  const [valor, setValor] = useState('')
  const [guardado, setGuardado] = useState(false)
  useEffect(() => {
    if (actual.data !== undefined) setValor(formatoNumero(Math.round(Number(actual.data))))
  }, [actual.data])

  const n = leerNumero(valor)
  const error = valor.trim() === '' ? 'Escriba la meta.' : n === null || Number.isNaN(n) || !Number.isInteger(n) ? 'Use pesos enteros.' : null
  const sinCambios = actual.data !== undefined && n !== null && Number(actual.data) === n
  const guardar = useMutation({
    mutationFn: async () => (await api.put<{ valor: string }>('/configuracion/meta-venta', { valor: n })).data.valor,
    onSuccess: (v) => {
      qc.setQueryData(['configuracion', 'meta-venta'], v)
      qc.invalidateQueries({ queryKey: ['caja'] })
      setGuardado(true)
    },
  })
  const cambiar = (v: string) => { setValor(v); setGuardado(false) }

  return (
    <TarjetaAjuste
      id="meta-venta"
      titulo="Meta de venta diaria"
      efecto="Lo que se espera vender cada día."
      afecta="la Caja, que muestra cada día cuánto falta para llegar a la meta."
      actual={actual.data !== undefined ? pesos(actual.data) : null}
      nuevo={actual.data !== undefined && !sinCambios && error === null ? pesos(n ?? 0) : null}
      cargando={actual.isLoading}
      errorCarga={actual.isError ? mensajeError(actual.error) : null}
      onEnviar={() => { setGuardado(false); guardar.mutate() }}
      deshabilitado={actual.isLoading || guardar.isPending || sinCambios || error !== null}
      pendiente={guardar.isPending}
      hayCambio={actual.data !== undefined && !sinCambios}
      onDeshacer={() => cambiar(formatoNumero(Math.round(Number(actual.data))))}
      guardado={guardado}
      errorGuardar={guardar.isError ? mensajeError(guardar.error) : null}
      mensajeGuardado="Guardado."
    >
      <label htmlFor="meta-venta-valor">Meta diaria (pesos)</label>
      <CampoMoneda entero id="meta-venta-valor" value={valor} aria-invalid={error !== null} aria-describedby="meta-venta-ayuda" onChange={(e) => cambiar(e.target.value)} />
      <p id="meta-venta-ayuda" className={error ? 'ayuda error' : 'ayuda'}>
        {error ?? 'Pesos enteros. La caja compara contra ella el total del día (ventas de contado y a crédito y otros ingresos; sin recaudo de cartera).'}
      </p>
    </TarjetaAjuste>
  )
}
