import { useEffect, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { api, mensajeError } from '../../../api/cliente'
import Confirmar from '../../../componentes/Confirmar'
import Icono from '../../../componentes/Icono'
import { CLAVE_CUADRE, useCuadrePorRegistro } from '../../../hooks/useCatalogos'
import { formatearFecha } from '../../../utilidades/fechas'
import TarjetaAjuste from './TarjetaAjuste'

/** Lo que el diálogo de confirmación explica antes de guardar. */
function consecuencia(fecha: string, hoy: string | undefined) {
  if (fecha === '') {
    return {
      titulo: '¿Quitar la fecha del cuadre por registro?',
      texto: 'El cuadre por registro queda desactivado y la caja sigue como siempre. Puede programarlo de nuevo cuando quiera.',
      accion: 'Sí, desactivarlo',
    }
  }
  const cuando = fecha === hoy ? 'hoy mismo' : `el ${formatearFecha(fecha)}`
  const candado = fecha === hoy
    ? 'Como empieza hoy, una vez guardada la fecha ya no se podrá cambiar ni desactivar.'
    : 'Cuando llegue ese día, la fecha ya no se podrá cambiar ni desactivar.'
  return {
    titulo: '¿Programar el cuadre por registro?',
    texto: `Empezará a regir ${cuando}. Desde ese día, cerrar una venta de contado ya no pide forma de pago y los ingresos se registran a mano en la Caja. ${candado} Los días anteriores y los cierres ya hechos no cambian.`,
    accion: 'Sí, programarlo',
  }
}

/**
 * S-157 (provisional, por confirmar con el dueño, Frank y el contador): vigencia del cuadre por registro. Desde esa fecha la
 * venta de contado no toca la caja y los ingresos se registran a mano; los días anteriores no cambian. Una vez rige no se mueve,
 * por eso guardar pide confirmación.
 */
export default function AjusteCuadrePorRegistro() {
  const qc = useQueryClient()
  const actual = useCuadrePorRegistro()
  const [fecha, setFecha] = useState('')
  const [guardado, setGuardado] = useState(false)
  const [confirmando, setConfirmando] = useState(false)
  useEffect(() => {
    if (actual.data) setFecha(actual.data.desde ?? '')
  }, [actual.data])

  const hoy = actual.data?.hoy
  const desde = actual.data?.desde ?? null
  const yaRige = desde != null && hoy != null && desde <= hoy
  const error = fecha !== '' && hoy && fecha < hoy ? 'La vigencia no puede ser anterior a hoy.' : null
  const sinCambios = actual.data !== undefined && (actual.data.desde ?? '') === fecha
  const guardar = useMutation({
    mutationFn: async () => (await api.put(`/configuracion/cuadre-por-registro`, { desde: fecha === '' ? null : fecha })).data,
    onSuccess: (d) => {
      qc.setQueryData(CLAVE_CUADRE, d)
      qc.invalidateQueries({ queryKey: ['caja'] })
      setGuardado(true)
    },
  })
  const cambiar = (v: string) => { setFecha(v); setGuardado(false) }
  const deshabilitado = actual.isLoading || guardar.isPending || sinCambios || error !== null || yaRige
  const textoFecha = (f: string) => (f === '' ? 'Desactivado' : `Desde el ${formatearFecha(f)}`)
  const dialogo = consecuencia(fecha, hoy)

  const estado = desde == null
    ? null
    : yaRige
      ? <span className="config-chip rige"><Icono nombre="candado" />Ya rige</span>
      : <span className="config-chip programado"><Icono nombre="calendario" />Programado</span>

  return (
    <TarjetaAjuste
      id="cuadre-por-registro"
      titulo="Cuadre de caja por registro"
      efecto="Desde la fecha que elija, la caja se cuadra con lo que se registra a mano y no con las ventas de contado."
      afecta="el cierre de ventas del mostrador y la Caja."
      marcas={(
        <>
          <span className="config-chip provisional">Provisional</span>
          {!yaRige && <span className="config-chip confirma"><Icono nombre="candado" />Pide confirmación</span>}
        </>
      )}
      actual={actual.data ? textoFecha(desde ?? '') : null}
      detalle={estado}
      vacio={desde == null}
      nuevo={actual.data && !sinCambios && error === null && !yaRige ? textoFecha(fecha) : null}
      cargando={actual.isLoading}
      errorCarga={actual.isError ? mensajeError(actual.error) : null}
      nota={(
        <div className="config-nota">
          <ul className="config-puntos">
            <li>
              <strong>Desde la fecha de vigencia</strong>: cerrar una venta de contado ya no pide forma de pago ni mueve el efectivo ni las
              cuentas (sigue contando para el índice y la meta del día); los ingresos se registran en la Caja («Ingreso rápido») y el cierre
              muestra el «Resultado del día».
            </li>
            <li><strong>Lo anterior no se toca</strong>: los días previos a la fecha y los cierres ya hechos se calculan igual que hoy.</li>
            <li>Los gastos pagados por transferencia no se registran en la caja.</li>
          </ul>
          <p className="config-nota-pie">Por confirmar con el dueño, Frank y el contador.</p>
        </div>
      )}
      onEnviar={() => { if (!deshabilitado) setConfirmando(true) }}
      deshabilitado={deshabilitado}
      pendiente={guardar.isPending}
      hayCambio={actual.data !== undefined && !sinCambios && !yaRige}
      onDeshacer={() => cambiar(desde ?? '')}
      guardado={guardado}
      errorGuardar={guardar.isError ? mensajeError(guardar.error) : null}
      mensajeGuardado="Guardado."
    >
      <label htmlFor="cuadre-desde">Rige desde (vacía = desactivado)</label>
      <input id="cuadre-desde" type="date" value={fecha} min={hoy} disabled={yaRige} aria-invalid={error !== null} onChange={(e) => cambiar(e.target.value)} />
      {yaRige && desde && (
        <p className="ayuda config-bloqueo" role="status"><Icono nombre="candado" />Rige desde el {formatearFecha(desde)}. Ya no se puede cambiar ni desactivar: movería días ya cuadrados.</p>
      )}
      {!yaRige && desde && <p className="ayuda" role="status">Empezará a regir el {formatearFecha(desde)}; hasta entonces todo sigue como siempre.</p>}
      {error && <p className="ayuda error">{error}</p>}
      {confirmando && (
        <Confirmar
          titulo={dialogo.titulo}
          texto={dialogo.texto}
          accion={dialogo.accion}
          pendiente={guardar.isPending}
          onCancelar={() => setConfirmando(false)}
          onConfirmar={() => { setGuardado(false); guardar.mutate(undefined, { onSettled: () => setConfirmando(false) }) }}
        />
      )}
    </TarjetaAjuste>
  )
}
