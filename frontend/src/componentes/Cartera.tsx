import BotonCancelar from './BotonCancelar'
import { useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { api, erroresCampo, mensajeError } from '../api/cliente'
import { NOMBRE_MEDIO_DINERO, NOMBRE_RANGO, type MovimientoDinero, type RangoAntiguedad, type ResumenSaldo } from '../api/tipos'
import { useCuadrePorRegistro, useCuentasPagoProveedor } from '../hooks/useCatalogos'
import { useAvisoTexto } from './Avisos'
import BotonFila from './BotonFila'
import ErrorCarga from './ErrorCarga'
import Dialogo, { DialogoSeccion } from './Dialogo'
import { fechaCorta, hoy } from './fechas'
import { formatoNumero, leerNumero, pesos } from './numeros'
import CampoMoneda from './CampoMoneda'
import './cartera.css'

const RANGOS = Object.keys(NOMBRE_RANGO) as RangoAntiguedad[]

/** S-79: rangos de más de 30 días que, con valor, se marcan en color de advertencia. */
const RANGOS_ALERTA: RangoAntiguedad[] = ['d31_60', 'd61_90', 'mas_90']

/**
 * Saldo por antigüedad. Las cifras vienen del backend: aquí no se recalculan. S-79: "Saldo" va
 * resaltado y los rangos de más de 30 días con valor se marcan en advertencia (con el valor en
 * negrita y el texto "vencido", no solo con color).
 */
export function Antiguedad({ resumen }: { resumen: Pick<ResumenSaldo, 'rangos' | 'saldo'> }) {
  return (
    <div className="antiguedad" aria-label="Saldo por antigüedad">
      {RANGOS.map((r) => {
        const conValor = Number(resumen.rangos[r]) > 0
        const alerta = conValor && RANGOS_ALERTA.includes(r)
        const clase = alerta ? 'vencida antiguedad-alerta' : r !== 'al_dia' && conValor ? 'vencida' : ''
        return (
          <div key={r} className={clase}>
            <span>{r === 'al_dia' ? NOMBRE_RANGO[r] : `${NOMBRE_RANGO[r]} días`}{alerta && <span className="solo-lector"> (vencido)</span>}</span>
            <strong>{pesos(resumen.rangos[r])}</strong>
          </div>
        )
      })}
      <div className="antiguedad-saldo">
        <span>Saldo</span>
        <strong>{pesos(resumen.saldo)}</strong>
      </div>
    </div>
  )
}

/**
 * RF-15 / RF-17: abonos o pagos recientes. Un anulado sigue visible con su motivo: nada se borra.
 * Solo el admin anula (onAnular); el mostrador ve la lista sin esa acción. S-79: vacía, solo el
 * mensaje (sin encabezados); "Anular" es un BotonFila de peligro.
 */
export function TablaMovimientos({ movimientos, vacio, titular, onAnular }: {
  movimientos: MovimientoDinero[]
  vacio: string
  /** Para el aria-label de "Anular" (p. ej. "de Molpartes SAS"). */
  titular?: string
  onAnular?: (m: MovimientoDinero) => void
}) {
  if (movimientos.length === 0) return <p className="vacio">{vacio}</p>

  return (
    <div role="region" aria-label="Cartera (desplazable)" tabIndex={0} className="tabla-desplazable">
      <table>
        <thead>
          <tr><th>Fecha</th><th className="cifra">Valor</th><th>Medio</th><th>Referencia</th><th>Registró</th><th>Estado</th>{onAnular && <th className="boton-fila-columna boton-fila-icono">Acciones</th>}</tr>
        </thead>
        <tbody>
          {movimientos.map((m) => (
            <tr key={m.id} className={m.anulacion ? 'reversado' : ''}>
              <td>{fechaCorta(m.fecha)}</td>
              <td className="cifra">{pesos(m.valor)}</td>
              <td>{m.cuenta?.nombre ?? NOMBRE_MEDIO_DINERO[m.medio] ?? m.medio}</td>
              <td>
                {m.referencia ?? '—'}
                {m.ingreso && <><br /><small>A {m.ingreso.tipo === 'factura' ? 'factura' : 'remisión'} {m.ingreso.numero_documento}</small></>}
                {m.nota && <><br /><small>{m.nota}</small></>}
              </td>
              <td>{m.usuario?.name ?? '—'}</td>
              <td>
                {m.anulacion
                  ? <><span className="chip">Anulado</span> <small>{m.anulacion.motivo} · {m.anulacion.usuario?.name}</small></>
                  : 'Vigente'}
              </td>
              {onAnular && (
                <td className="boton-fila-columna boton-fila-icono">
                  {!m.anulacion && (
                    <BotonFila
                      variante="anular"
                      soloIcono
                      descripcion={`Anular el pago de ${pesos(m.valor)} del ${fechaCorta(m.fecha)}${titular ? ` de ${titular}` : ''}`}
                      onClick={() => onAnular(m)}
                    />
                  )}
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/** S-79: el documento al que va un pago (siempre uno): valor original, lo ya pagado y lo pendiente. */
export interface DocumentoAPagar {
  id: number
  nombre: string
  valor: string
  abonado: string
  pendiente: string
}

/**
 * RF-17 / S-79: registrar un pago a UNA factura o remisión a crédito (obligatoria; sin FIFO ni saldo
 * a favor). Valor por defecto = pendiente, editable hacia abajo para un pago parcial; máximo = pendiente.
 * Fecha de hoy por defecto, editable hacia atrás, nunca futura; pesos enteros > 0; cuenta activa
 * (RF-24, S-48: el medio lo deriva el backend del tipo de la cuenta). El backend vuelve a validar con
 * el documento bloqueado.
 */
export function DialogoMovimiento({ titulo, titular, ruta, documento, onGuardado, onCerrar }: {
  titulo: string
  titular: string
  /** POST que registra el pago (/proveedores/{id}/pagos). */
  ruta: string
  documento: DocumentoAPagar
  onGuardado: (m: MovimientoDinero) => void
  onCerrar: () => void
}) {
  const [fecha, setFecha] = useState(hoy())
  // S-67: el valor se muestra con separador de miles.
  const [valor, setValor] = useState(formatoNumero(Math.round(Number(documento.pendiente))))
  const [cuenta, setCuenta] = useState<number | ''>('')
  // S-110: solo se paga desde las cuentas habilitadas; Efectivo viene marcada.
  const cuentas = useCuentasPagoProveedor()
  const lista = cuentas.data ?? []
  const cuentaElegida: number | '' = cuenta !== '' ? cuenta : (lista.find((c) => c.tipo === 'efectivo') ?? lista.at(0))?.id ?? ''
  const esEfectivo = lista.find((c) => c.id === cuentaElegida)?.tipo === 'efectivo'
  // S-157: con el cuadre por registro este pago no mueve el cajón (el efectivo se registra como gasto «Proveedor» en la Caja).
  const cuadre = useCuadrePorRegistro()
  const avisoCajon = esEfectivo && ruta.includes('/proveedores/') && cuadre.data?.activo_hoy === true
  const [referencia, setReferencia] = useState('')

  const numero = leerNumero(valor)
  const errorValor = valor.trim() === '' ? null
    : numero === null || Number.isNaN(numero) || !Number.isInteger(numero) || numero < 1 ? 'Escriba un valor en pesos enteros, mayor que 0.'
    : numero > Number(documento.pendiente) ? `No puede superar lo pendiente de ${documento.nombre} (${pesos(documento.pendiente)}).` : null
  const cancela = numero !== null && numero === Math.round(Number(documento.pendiente))

  const guardar = useMutation({
    mutationFn: async () => (await api.post<MovimientoDinero>(ruta, {
      fecha,
      valor: numero,
      cuenta_pago_id: cuentaElegida,
      referencia: esEfectivo ? null : referencia.trim() || null,
      ingreso_id: documento.id,
    })).data,
    onSuccess: onGuardado,
  })
  const errores = guardar.isError ? erroresCampo(guardar.error) : {}
  const general = guardar.isError && Object.keys(errores).length === 0 ? mensajeError(guardar.error) : null
  useAvisoTexto(general)

  return (
    <Dialogo
      titulo={titulo}
      descripcion={`${titular} · ${documento.nombre}`}
      onCerrar={onCerrar}
      pendiente={guardar.isPending}
      textoSalir={{ titulo: 'Tienes un pago sin registrar. ¿Salir?', descripcion: 'Si sale ahora, el pago no se registra y se pierde lo digitado.' }}
      onEnviar={() => guardar.mutate()}
      pie={(
        <>
          <BotonCancelar />
          <button type="submit" className="primario" disabled={guardar.isPending || numero === null || errorValor !== null || cuentaElegida === ''}>
            {guardar.isPending ? 'Guardando…' : 'Registrar'}
          </button>
        </>
      )}
    >
      <DialogoSeccion>
        <p className="documento-a-pagar" aria-label={`${documento.nombre}: valor ${pesos(documento.valor)}, abonado ${pesos(documento.abonado)}, pendiente ${pesos(documento.pendiente)}`}>
          <span>Valor <strong>{pesos(documento.valor)}</strong></span>
          <span aria-hidden="true">·</span>
          <span>Abonado <strong>{pesos(documento.abonado)}</strong></span>
          <span aria-hidden="true">·</span>
          <span>Pendiente <strong>{pesos(documento.pendiente)}</strong></span>
        </p>
        <fieldset className="grupo-cuenta">
          <legend>Pagar desde</legend>
          {cuentas.isLoading ? <p className="ayuda" role="status">Cargando cuentas…</p>
            : cuentas.isError ? <ErrorCarga texto="No se pudieron cargar las cuentas." onReintentar={() => { void cuentas.refetch() }} />
            : lista.length === 0 ? <p className="aviso info" role="status">No hay cuentas habilitadas para pagar a proveedores. Pida al administrador que las habilite en Catálogos de caja.</p>
            : (
              <div className="opciones-cuenta" role="radiogroup" aria-label="Cuenta de donde sale el pago">
                {lista.map((c) => (
                  <label key={c.id} className="opcion-cuenta">
                    <input
                      type="radio"
                      name="cuenta-pago-proveedor"
                      checked={c.id === cuentaElegida}
                      onChange={() => setCuenta(c.id)}
                    />
                    {c.nombre}
                  </label>
                ))}
              </div>
            )}
          {errores.cuenta_pago_id && <small className="ayuda error" role="alert">{errores.cuenta_pago_id}</small>}
        </fieldset>
        <div className="campos-dos">
          <label>Valor
            <CampoMoneda
              autoFocus
              required
              aria-invalid={!!(errorValor ?? errores.valor)}
              aria-describedby="movimiento-valor-ayuda"
              value={valor}
              onChange={(e) => setValor(e.target.value)}
            />
          </label>
          <label>Fecha
            <input type="date" required max={hoy()} aria-invalid={!!errores.fecha} value={fecha} onChange={(e) => setFecha(e.target.value)} />
            {errores.fecha && <small className="ayuda error">{errores.fecha}</small>}
          </label>
        </div>
        <small id="movimiento-valor-ayuda" className={errorValor ?? errores.valor ? 'ayuda error' : 'ayuda'}>
          {errorValor ?? errores.valor ?? (numero === null ? `Hasta ${pesos(documento.pendiente)}.`
            : cancela ? 'Cancela la factura.' : 'Pago parcial: la factura sigue con saldo.')}
        </small>
        {avisoCajon && (
          <p className="aviso atencion" role="status" data-testid="aviso-pago-cajon">
            Si este dinero salió del cajón, registra también el gasto «Proveedor» en la Caja. Este pago no mueve el cuadre del cajón.
          </p>
        )}
        {!esEfectivo && cuentaElegida !== '' && (
          <label>N.º de transferencia o comprobante (opcional)
            <input maxLength={60} value={referencia} onChange={(e) => setReferencia(e.target.value)} />
            {errores.referencia && <small className="ayuda error">{errores.referencia}</small>}
          </label>
        )}
      </DialogoSeccion>
    </Dialogo>
  )
}

/** RF-15 / RF-17: anular es un movimiento nuevo con motivo obligatorio; el original no se toca. */
export function DialogoAnular({ titulo, descripcion, ruta, onHecho, onCerrar, textoBoton = 'Anular', textoPendiente = 'Anulando…', ayuda = 'El movimiento seguirá visible como anulado y el saldo vuelve a subir.' }: {
  titulo: string
  descripcion: string
  /** POST de la anulación (/abonos/{id}/anulaciones o /pagos/{id}/anulaciones). */
  ruta: string
  onHecho: () => void
  onCerrar: () => void
  /** Texto del botón y su estado pendiente (por defecto «Anular»; al reabrir una caja, «Reabrir caja»). */
  textoBoton?: string
  textoPendiente?: string
  /** Ayuda bajo el motivo: debe decir el efecto real de la acción. */
  ayuda?: string
}) {
  const [motivo, setMotivo] = useState('')
  const anular = useMutation({
    mutationFn: () => api.post(ruta, { motivo: motivo.trim() }),
    onSuccess: onHecho,
  })
  useAvisoTexto(anular.isError ? mensajeError(anular.error) : null)

  return (
    <Dialogo
      titulo={titulo}
      descripcion={descripcion}
      alertdialog
      onCerrar={onCerrar}
      pendiente={anular.isPending}
      onEnviar={() => anular.mutate()}
      pie={(
        <>
          <button type="button" className="secundario" disabled={anular.isPending} onClick={onCerrar}>Cancelar</button>
          <button type="submit" className="peligro" disabled={anular.isPending || motivo.trim().length < 3}>{anular.isPending ? textoPendiente : textoBoton}</button>
        </>
      )}
    >
      <DialogoSeccion>
        <label>Motivo
          <textarea autoFocus required minLength={3} maxLength={500} rows={3} value={motivo} onChange={(e) => setMotivo(e.target.value)} />
        </label>
        <p className="ayuda">{ayuda}</p>
      </DialogoSeccion>
    </Dialogo>
  )
}
