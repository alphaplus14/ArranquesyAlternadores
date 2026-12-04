import { useEffect, useRef, useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { AxiosError } from 'axios'
import { api, erroresCampo, mensajeError } from '../../api/cliente'
import { etiquetaCuenta, type DetalleCartera, type Recibo, type ResumenCartera } from '../../api/tipos'
import { useCuentasPago } from '../../hooks/useCatalogos'
import DialogoApilado from '../DialogoApilado'
import BotonCancelar from '../BotonCancelar'
import { Alerta } from '../CentroAlertas'
import CampoMoneda from '../CampoMoneda'
import { formatoNumero, pesos } from '../numeros'
import TablaAplicaciones, { type OrdenFacturas } from './TablaAplicaciones'
import { centavos, marcarFacturas, numeroDe, repartir, resumirAplicaciones } from '../../utilidades/aplicaciones'

/**
 * RF-15 (S-140, ajusta S-79; presentación S-141): «Registrar abono». UN pago del cliente (valor, cuenta,
 * referencia y nota) repartido en las facturas o remisiones. S-144: el valor se distribuye solo, en el orden
 * «Distribuir en orden» (más antiguas primero por defecto), cada una min(pendiente, lo que falta); si la cajera
 * edita un monto o una casilla pasa a modo manual hasta que cambie el orden o el valor. Lo que sobra queda como SALDO A FAVOR; el
 * excedente lo calcula el servidor. El botón se habilita cuando cuadra (aplicado ≤ recibido) y dice por
 * qué no, si no; el servidor es el juez. La fecha es siempre hoy (S-105).
 */
export default function DialogoRegistrarAbono({ cliente, saldo, onGuardado, onCerrar, onAtras }: {
  cliente: { id: number; nombre: string }
  /** Saldo actual (texto en pesos); negativo = saldo a favor. */
  saldo: string
  onGuardado: (recibo: Recibo, resumen: ResumenCartera) => void
  onCerrar: () => void
  /** S-105: si viene, el pie ofrece «Atrás» (el flujo de la Caja vuelve a elegir cliente). */
  onAtras?: () => void
}) {
  const [f, setF] = useState({ cuenta: '' as number | '', referencia: '', nota: '' })
  const [valorTexto, setValorTexto] = useState('')
  const [orden, setOrden] = useState<OrdenFacturas>('antiguas')
  /** S-144: con `manual` los montos son los de la cajera; si no, se derivan del valor recibido y del orden. */
  const [manual, setManual] = useState(false)
  const [aplicarManual, setAplicarManual] = useState<Record<number, string>>({})
  const cuentas = useCuentasPago()
  const cuentaElegida = f.cuenta !== '' ? f.cuenta : (cuentas.data?.find((c) => c.tipo === 'efectivo')?.id ?? '')
  const campoValor = useRef<HTMLInputElement>(null)
  // Dentro de un portal `autoFocus` no toma el foco: se pone al montar.
  useEffect(() => { campoValor.current?.focus() }, [])

  const detalle = useQuery({
    queryKey: ['cartera-cliente', cliente.id],
    queryFn: async () => (await api.get<DetalleCartera>(`/clientes/${cliente.id}/cartera`)).data,
  })
  // Con saldo, de la más antigua a la más nueva (cierre, luego id) o al revés según el orden elegido.
  const base = (detalle.data?.ventas ?? [])
    .filter((v) => Number(v.pendiente) > 0)
    .sort((a, b) => a.cerrada_at.localeCompare(b.cerrada_at) || a.id - b.id)
  const ventas = orden === 'antiguas' ? base : [...base].reverse()
  const sinFacturas = !detalle.isLoading && base.length === 0
  const favorPrevio = Number(detalle.data?.resumen.a_favor_disponible ?? 0)

  const recibido = numeroDe(valorTexto)
  const valorInvalido = valorTexto.trim() !== '' && (recibido === null || recibido <= 0)
  const recibidoC = recibido !== null && recibido > 0 && !valorInvalido ? centavos(recibido) : 0
  // Texto del valor a aplicar de cada factura marcada (id de venta → texto).
  const aplicar = manual ? aplicarManual : repartir(ventas, recibidoC, formatoNumero)
  const { centavos: aplicadoC, valido: filasValidas } = resumirAplicaciones(base, aplicar)
  const sobraC = recibidoC - aplicadoC
  const excede = aplicadoC > recibidoC
  const listo = recibidoC > 0 && !valorInvalido && filasValidas && !excede && cuentaElegida !== ''
  const motivo = listo ? null
    : recibidoC <= 0 || valorInvalido ? 'Escriba el valor recibido.'
      : cuentaElegida === '' ? 'Elija la cuenta de pago.'
        : !filasValidas ? 'Revise el valor de las facturas marcadas.'
          : excede ? 'Lo aplicado supera lo recibido.' : null

  const guardar = useMutation({
    mutationFn: async () => (await api.post<{ recibo: Recibo; resumen: ResumenCartera }>(`/clientes/${cliente.id}/recibos`, {
      valor: recibido,
      cuenta_pago_id: cuentaElegida,
      referencia: f.referencia.trim() || null,
      nota: f.nota.trim() || null,
      aplicaciones: base
        .filter((v) => aplicar[v.id] !== undefined)
        .map((v) => ({ venta_id: v.id, valor: numeroDe(aplicar[v.id]) })),
    })).data,
    onSuccess: (d) => onGuardado(d.recibo, d.resumen),
  })

  const errores: Record<string, string> = guardar.isError ? erroresCampo(guardar.error) : {}
  if (guardar.isError && guardar.error instanceof AxiosError) {
    const datos = guardar.error.response?.data as { campo?: string; message?: string } | undefined
    if (datos?.campo && datos.message) errores[datos.campo] = datos.message
  }
  const general = guardar.isError && Object.keys(errores).length === 0 ? mensajeError(guardar.error) : null
  const limpiarError = () => guardar.reset()
  const fijarManual = (sig: Record<number, string>) => { setAplicarManual(sig); setManual(true); limpiarError() }

  const marcar = (id: number, marcada: boolean) => {
    if (marcada) return fijarManual(marcarFacturas(base, aplicar, [id], recibidoC, formatoNumero))
    const sig = { ...aplicar }
    delete sig[id]
    fijarManual(sig)
  }
  const todas = (ids: number[], marcada: boolean) => {
    if (marcada) return fijarManual(marcarFacturas(base, aplicar, ids, recibidoC, formatoNumero))
    const sig = { ...aplicar }
    ids.forEach((id) => delete sig[id])
    fijarManual(sig)
  }
  // Cambiar el valor o el orden vuelve a repartir de cero.
  const cambiarOrden = (o: OrdenFacturas) => { setOrden(o); setManual(false); limpiarError() }
  const saldoNum = Number(saldo)

  return (
    <DialogoApilado
      amplio
      titulo={`Registrar abono · ${cliente.nombre}`}
      nota={(
        <p className="nota-obligatorio">
          Saldo actual: <strong>{saldoNum < 0 ? `${pesos(-saldoNum)} a favor` : pesos(saldoNum)}</strong>
          {favorPrevio > 0 && <> · a favor por aplicar: <strong>{pesos(favorPrevio)}</strong></>}
        </p>
      )}
      modificado={valorTexto !== '' || manual || f.referencia !== '' || f.nota !== ''}
      onCerrar={onCerrar}
      onEnviar={() => { if (listo && !guardar.isPending) guardar.mutate() }}
      pendiente={guardar.isPending}
      pie={(
        <div className="pie-recibo">
          <dl className="resumen-recibo" aria-label="Resumen del abono" aria-live="polite">
            <div><dt>Recibido</dt><dd>{pesos(recibidoC / 100)}</dd></div>
            <div><dt>Aplicado a facturas</dt><dd>{pesos(aplicadoC / 100)}</dd></div>
            {sobraC > 0 && <div className="a-favor"><dt>Saldo a favor</dt><dd>{pesos(sobraC / 100)}</dd></div>}
            {excede && <div className="por-aplicar error" role="alert"><dt>Por aplicar</dt><dd>Aplicó {pesos((aplicadoC - recibidoC) / 100)} de más</dd></div>}
          </dl>
          {sobraC > 0 && !excede && <p className="ayuda a-favor-frase">El resto queda como saldo a favor del cliente.</p>}
          <div className="pie-recibo-botones">
            {motivo && <small className="ayuda motivo-bloqueo" id="recibo-motivo">{motivo}</small>}
            {general && <Alerta tono="error">{general}</Alerta>}
            {onAtras && <button type="button" className="secundario" disabled={guardar.isPending} onClick={onAtras}>Atrás</button>}
            <BotonCancelar />
            <button type="submit" className="primario" disabled={!listo || guardar.isPending} aria-describedby={motivo ? 'recibo-motivo' : undefined}>{guardar.isPending ? 'Guardando…' : 'Registrar abono'}</button>
          </div>
        </div>
      )}
    >
      <div className="recibo-cuerpo">
        <div className="recibo-datos">
          <label>
            <span className="etiqueta-campo">Valor recibido<span className="obligatorio" aria-hidden="true">*</span></span>
            <CampoMoneda
              ref={campoValor}
              required
              placeholder="Ej: 800.000"
              aria-invalid={valorInvalido || !!errores.valor}
              value={valorTexto}
              onChange={(e) => { setValorTexto(e.target.value); setManual(false); limpiarError() }}
            />
            {(errores.valor || valorInvalido) && <small className="ayuda error" role="alert">{errores.valor ?? 'Mayor que 0, hasta 2 decimales.'}</small>}
          </label>
          <label>
            <span className="etiqueta-campo">Cuenta de pago<span className="obligatorio" aria-hidden="true">*</span></span>
            <select value={cuentaElegida} aria-invalid={!!errores.cuenta_pago_id} onChange={(e) => { setF({ ...f, cuenta: e.target.value === '' ? '' : Number(e.target.value) }); limpiarError() }}>
              {cuentaElegida === '' && <option value="">{cuentas.isLoading ? 'Cargando…' : 'Elija…'}</option>}
              {(cuentas.data ?? []).map((c) => <option key={c.id} value={c.id}>{etiquetaCuenta(c)}</option>)}
            </select>
            {errores.cuenta_pago_id && <small className="ayuda error" role="alert">{errores.cuenta_pago_id}</small>}
          </label>
          <label>
            <span className="etiqueta-campo">Referencia (opcional)</span>
            <input maxLength={60} placeholder="N.º de transferencia o recibo" value={f.referencia} onChange={(e) => { setF({ ...f, referencia: e.target.value }); limpiarError() }} />
          </label>
        </div>
        <label className="recibo-nota">
          <span className="etiqueta-campo">Nota (opcional)</span>
          <textarea rows={1} maxLength={255} value={f.nota} onChange={(e) => { setF({ ...f, nota: e.target.value }); limpiarError() }} />
        </label>

        <div className="recibo-facturas">
          <div className="atajos-reparto">
            <span className="etiqueta-campo">Facturas o remisiones a las que aplica</span>
            {!sinFacturas && (
              <label className="aplicaciones-orden">
                <span className="etiqueta-campo">Distribuir en orden</span>
                <select value={orden} onChange={(e) => cambiarOrden(e.target.value as OrdenFacturas)}>
                  <option value="antiguas">Más antiguas primero</option>
                  <option value="nuevas">Más nuevas primero</option>
                </select>
              </label>
            )}
          </div>
          {manual && <small className="ayuda" role="status">Distribución manual; cambia el orden para repartir de nuevo.</small>}
          {detalle.isLoading ? <p className="ayuda">Cargando facturas…</p> : sinFacturas ? (
            <p className="aviso info" role="status">Este cliente no tiene facturas con saldo: lo recibido queda como saldo a favor.</p>
          ) : (
            <TablaAplicaciones
              ventas={ventas}
              aplicar={aplicar}
              orden={orden}
              onOrden={cambiarOrden}
              ocultarOrden
              onMarcar={marcar}
              onTodas={todas}
              onCambio={(id, texto) => fijarManual({ ...aplicar, [id]: texto })}
            />
          )}
          {errores.aplicaciones && <small className="ayuda error" role="alert">{errores.aplicaciones}</small>}
        </div>
      </div>
    </DialogoApilado>
  )
}
