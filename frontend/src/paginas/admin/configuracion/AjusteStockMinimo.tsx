import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api, mensajeError } from '../../../api/cliente'
import CampoStockMinimo from '../../../componentes/CampoStockMinimo'
import { formatoNumero } from '../../../componentes/numeros'
import { aValorMinimo, errorStockMinimo } from '../../../utilidades/stockMinimo'
import TarjetaAjuste from './TarjetaAjuste'

/** 0 o vacío = sin mínimo general (la ayuda del campo lo dice así). */
const sinMinimo = (v: number | null | undefined) => v == null || v === 0
const unidades = (v: number) => `${formatoNumero(v)} ${v === 1 ? 'unidad' : 'unidades'}`

/** RF-22 (S-28): stock mínimo general. Cada cambio queda auditado. */
export default function AjusteStockMinimo() {
  const qc = useQueryClient()
  const general = useQuery({
    queryKey: ['configuracion', 'stock-minimo'],
    queryFn: async () => (await api.get<{ valor: number | null }>('/configuracion/stock-minimo')).data,
  })
  const [valor, setValor] = useState('')
  const [guardado, setGuardado] = useState(false)

  useEffect(() => {
    if (general.data) setValor(general.data.valor == null ? '' : String(general.data.valor))
  }, [general.data])

  const guardar = useMutation({
    mutationFn: async () => (await api.put<{ valor: number | null }>('/configuracion/stock-minimo', { valor: aValorMinimo(valor) })).data,
    onSuccess: (d) => {
      qc.setQueryData(['configuracion', 'stock-minimo'], d)
      // Cambia el mínimo efectivo de muchos productos.
      qc.invalidateQueries({ queryKey: ['referencias'] })
      qc.invalidateQueries({ queryKey: ['bajo-minimo'] })
      setGuardado(true)
    },
  })

  const actual = general.data?.valor
  const original = actual == null ? '' : String(actual)
  const sinCambios = original === valor.trim()
  const valido = errorStockMinimo(valor) === null
  const nuevo = aValorMinimo(valor)
  const cambiar = (v: string) => { setValor(v); setGuardado(false) }

  return (
    <TarjetaAjuste
      id="stock-minimo"
      titulo="Stock mínimo general"
      efecto="Cuántas unidades debería haber, como mínimo, de cada producto que no tenga un mínimo propio."
      afecta="el informe Bajo mínimo."
      actual={sinMinimo(actual) ? 'Sin mínimo general' : unidades(actual as number)}
      vacio={sinMinimo(actual)}
      nuevo={general.data && !sinCambios && valido ? (sinMinimo(nuevo) ? 'sin mínimo general' : unidades(nuevo as number)) : null}
      cargando={general.isLoading}
      errorCarga={general.isError ? mensajeError(general.error) : null}
      onEnviar={() => { setGuardado(false); guardar.mutate() }}
      deshabilitado={general.isLoading || guardar.isPending || sinCambios || !valido}
      pendiente={guardar.isPending}
      hayCambio={general.data !== undefined && !sinCambios}
      onDeshacer={() => cambiar(original)}
      guardado={guardado}
      errorGuardar={guardar.isError ? mensajeError(guardar.error) : null}
      mensajeGuardado="Guardado. El informe Bajo mínimo ya usa el nuevo valor."
    >
      <CampoStockMinimo
        id="stock-minimo-general"
        etiqueta="Unidades mínimas por producto"
        ayuda="Se aplica a los productos que no tengan uno propio. 0 o vacío = sin mínimo general."
        valor={valor}
        onCambio={cambiar}
      />
    </TarjetaAjuste>
  )
}
