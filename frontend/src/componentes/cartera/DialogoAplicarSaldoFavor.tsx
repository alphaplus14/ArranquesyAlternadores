import { useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { api, mensajeError } from '../../api/cliente'
import type { DetalleCartera, ResumenCartera } from '../../api/tipos'
import DialogoApilado from '../DialogoApilado'
import { Alerta } from '../CentroAlertas'
import { formatoNumero, pesos } from '../numeros'
import TablaAplicaciones, { type OrdenFacturas } from './TablaAplicaciones'
import { centavos, marcarFacturas, numeroDe, resumirAplicaciones } from '../../utilidades/aplicaciones'

/**
 * RF-15 (S-140): «Aplicar saldo a favor». Reparte lo que el cliente dejó a favor (recibos con
 * excedente) en facturas o remisiones con saldo. No mueve la caja ni la cuenta de pago: el dinero ya
 * entró con su recibo. Sale de los recibos más antiguos primero. El servidor vuelve a validar.
 */
export default function DialogoAplicarSaldoFavor({ cliente, disponible, onGuardado, onCerrar }: {
  cliente: { id: number; nombre: string }
  /** Saldo a favor disponible (texto en pesos). */
  disponible: string
  onGuardado: (resumen: ResumenCartera) => void
  onCerrar: () => void
}) {
  const [aplicar, setAplicar] = useState<Record<number, string>>({})
  const [orden, setOrden] = useState<OrdenFacturas>('antiguas')
  const detalle = useQuery({
    queryKey: ['cartera-cliente', cliente.id],
    queryFn: async () => (await api.get<DetalleCartera>(`/clientes/${cliente.id}/cartera`)).data,
  })
  const base = (detalle.data?.ventas ?? [])
    .filter((v) => Number(v.pendiente) > 0)
    .sort((a, b) => a.cerrada_at.localeCompare(b.cerrada_at) || a.id - b.id)
  const ventas = orden === 'antiguas' ? base : [...base].reverse()

  const disponibleC = centavos(Number(disponible))
  const { centavos: aplicadoC, valido, filas } = resumirAplicaciones(base, aplicar)
  const excede = aplicadoC > disponibleC
  const listo = filas > 0 && valido && !excede

  const guardar = useMutation({
    mutationFn: async () => (await api.post<{ resumen: ResumenCartera }>(`/clientes/${cliente.id}/saldo-a-favor/aplicaciones`, {
      aplicaciones: base.filter((v) => aplicar[v.id] !== undefined).map((v) => ({ venta_id: v.id, valor: numeroDe(aplicar[v.id]) })),
    })).data,
    onSuccess: (d) => onGuardado(d.resumen),
  })

  return (
    <DialogoApilado
      amplio
      modificado={Object.keys(aplicar).length > 0}
      titulo={`Aplicar saldo a favor · ${cliente.nombre}`}
      nota={<p className="nota-obligatorio">Saldo a favor disponible: <strong>{pesos(disponible)}</strong>. No mueve la caja: el dinero ya entró con su abono.</p>}
      onCerrar={onCerrar}
      onEnviar={() => { if (listo && !guardar.isPending) guardar.mutate() }}
      pie={(
        <>
          <button type="button" className="secundario" onClick={onCerrar}>Cancelar</button>
          <button type="submit" className="primario" disabled={!listo || guardar.isPending}>{guardar.isPending ? 'Aplicando…' : 'Aplicar saldo a favor'}</button>
        </>
      )}
    >
      {detalle.isLoading ? <p className="ayuda">Cargando facturas…</p> : ventas.length === 0 ? (
        <p className="aviso info" role="status">Este cliente no tiene facturas con saldo.</p>
      ) : (
        <TablaAplicaciones
          ventas={ventas}
          aplicar={aplicar}
          orden={orden}
          onOrden={setOrden}
          onMarcar={(id, marcada) => {
            guardar.reset()
            setAplicar((a) => {
              if (marcada) return marcarFacturas(base, a, [id], disponibleC, formatoNumero)
              const sig = { ...a }
              delete sig[id]
              return sig
            })
          }}
          onTodas={(ids, marcada) => {
            guardar.reset()
            setAplicar((a) => {
              if (marcada) return marcarFacturas(base, a, ids, disponibleC, formatoNumero)
              const sig = { ...a }
              ids.forEach((id) => delete sig[id])
              return sig
            })
          }}
          onCambio={(id, texto) => { guardar.reset(); setAplicar((a) => ({ ...a, [id]: texto })) }}
        />
      )}
      <dl className="resumen-recibo" aria-label="Resumen de la aplicación" aria-live="polite">
        <div><dt>Saldo a favor</dt><dd>{pesos(disponibleC / 100)}</dd></div>
        <div><dt>Aplicado a facturas</dt><dd>{pesos(aplicadoC / 100)}</dd></div>
        <div><dt>Queda a favor</dt><dd>{pesos(Math.max(0, disponibleC - aplicadoC) / 100)}</dd></div>
        {excede && <div className="por-aplicar error" role="alert"><dt>Por aplicar</dt><dd>Supera el saldo a favor en {pesos((aplicadoC - disponibleC) / 100)}</dd></div>}
      </dl>
      {guardar.isError && <Alerta tono="error">{mensajeError(guardar.error)}</Alerta>}
    </DialogoApilado>
  )
}
