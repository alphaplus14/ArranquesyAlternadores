import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api, mensajeError } from '../../../api/cliente'
import CampoMoneda from '../../../componentes/CampoMoneda'
import Confirmar from '../../../componentes/Confirmar'
import Icono from '../../../componentes/Icono'
import { formatoNumero, leerNumero, pesos } from '../../../componentes/numeros'
import { useCuadrePorRegistro } from '../../../hooks/useCatalogos'
import TarjetaAjuste from './TarjetaAjuste'

/** S-98 / S-143: base fija de caja (pesos enteros): con ella abre la caja de cada día. Cambiarla pide confirmación. */
export default function AjusteBaseCaja() {
  const qc = useQueryClient()
  const cuadre = useCuadrePorRegistro() // S-157: con el cuadre por registro el texto no habla de «efectivo esperado»
  const actual = useQuery({
    queryKey: ['configuracion', 'base-caja'],
    queryFn: async () => (await api.get<{ valor: string }>('/configuracion/base-caja')).data.valor,
  })
  const [valor, setValor] = useState('')
  const [guardado, setGuardado] = useState(false)
  const [confirmando, setConfirmando] = useState(false)
  useEffect(() => {
    if (actual.data !== undefined) setValor(formatoNumero(Math.round(Number(actual.data))))
  }, [actual.data])

  const n = leerNumero(valor)
  const error = valor.trim() === '' ? 'Escriba la base.' : n === null || Number.isNaN(n) || !Number.isInteger(n) || n < 0 ? 'Use pesos enteros, 0 o mayor.' : null
  const sinCambios = actual.data !== undefined && n !== null && Number(actual.data) === n
  const guardar = useMutation({
    mutationFn: async () => (await api.put<{ valor: string }>('/configuracion/base-caja', { valor: n })).data.valor,
    onSuccess: (v) => {
      qc.setQueryData(['configuracion', 'base-caja'], v)
      qc.invalidateQueries({ queryKey: ['caja'] })
      setGuardado(true)
    },
  })
  const cambiar = (v: string) => { setValor(v); setGuardado(false) }
  const deshabilitado = actual.isLoading || guardar.isPending || sinCambios || error !== null

  return (
    <TarjetaAjuste
      id="base-caja"
      titulo="Base de caja"
      efecto="El dinero con el que abre la caja todos los días."
      afecta="la apertura y el cierre de la Caja de los días que aún no se han cerrado."
      marcas={<span className="config-chip confirma"><Icono nombre="candado" />Pide confirmación</span>}
      actual={actual.data !== undefined ? pesos(actual.data) : null}
      nuevo={actual.data !== undefined && !sinCambios && error === null ? pesos(n ?? 0) : null}
      cargando={actual.isLoading}
      errorCarga={actual.isError ? mensajeError(actual.error) : null}
      onEnviar={() => { if (!deshabilitado) setConfirmando(true) }}
      deshabilitado={deshabilitado}
      pendiente={guardar.isPending}
      hayCambio={actual.data !== undefined && !sinCambios}
      onDeshacer={() => cambiar(formatoNumero(Math.round(Number(actual.data))))}
      guardado={guardado}
      errorGuardar={guardar.isError ? mensajeError(guardar.error) : null}
      mensajeGuardado="Guardado."
    >
      <label htmlFor="base-caja-valor">Base fija (pesos)</label>
      <CampoMoneda entero id="base-caja-valor" value={valor} aria-invalid={error !== null} aria-describedby="base-caja-ayuda" onChange={(e) => cambiar(e.target.value)} />
      <p id="base-caja-ayuda" className={error ? 'ayuda error' : 'ayuda'}>
        {error ?? `Es la apertura de la caja de cada día, sin importar lo que quedó del día anterior: ${cuadre.data?.activo_hoy ? 'en el cajón debe haber esta base más el saldo en caja del día' : 'el efectivo esperado es esta base más el efectivo neto del día'}. Un cambio vale para los días sin cerrar y no reescribe los cierres anteriores.`}
      </p>
      {confirmando && (
        <Confirmar
          titulo="¿Cambiar la base de caja?"
          texto={`La base pasa de ${pesos(actual.data ?? 0)} a ${pesos(n ?? 0)}. Con ese valor abren todos los días que aún no se han cerrado, también los anteriores que sigan abiertos, y con él se cuadra su cierre. Los cierres ya hechos no cambian.`}
          accion="Sí, cambiar la base"
          pendiente={guardar.isPending}
          onCancelar={() => setConfirmando(false)}
          onConfirmar={() => { setGuardado(false); guardar.mutate(undefined, { onSettled: () => setConfirmando(false) }) }}
        />
      )}
    </TarjetaAjuste>
  )
}
