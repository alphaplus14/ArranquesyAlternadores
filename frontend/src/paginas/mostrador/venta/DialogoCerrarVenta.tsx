import { useCallback, useEffect, useMemo, useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { api, mensajeError } from '../../../api/cliente'
import { type PagoVentaNuevo, type Venta as TVenta, type VentaItem } from '../../../api/tipos'
import { sumarDias } from '../../../componentes/fechas'
import ChipCalidad from '../../../componentes/ChipCalidad'
import Dialogo from '../../../componentes/Dialogo'
import FormaPagoVenta from '../../../componentes/mostrador/FormaPagoVenta'
import { aPagos, evaluarPago, filasIniciales, type FilaPago } from '../../../utilidades/formaPago'
import { useCuadrePorRegistro, useCuentasPago } from '../../../hooks/useCatalogos'
import { hoyEnBogota } from '../../../utilidades/periodos'
import { formatearFecha } from '../../../utilidades/fechas'
import { rotuloIvaIncluido } from '../../../utilidades/cartera'
import { formatoNumero, leerNumero, pesos } from '../../../componentes/numeros'
import CampoMoneda from '../../../componentes/CampoMoneda' // S-67
import BotonCancelar from '../../../componentes/BotonCancelar'
import { errorPrecio } from './precio'
import { textoUnidades } from './textoUnidades'
import { Alerta } from '../../../componentes/CentroAlertas'
const fechaCorta = formatearFecha

/** S-41: ítems vigentes agrupados por referencia y precio para el resumen del cierre. */
interface GrupoCierre { clave: string; item: VentaItem; ids: number[]; precio: number }

function agruparParaCierre(items: VentaItem[]): GrupoCierre[] {
  const grupos = new Map<string, GrupoCierre>()
  for (const i of items) {
    if (i.reverso_id) continue // los reversados quedan auditados en la venta; no se cobran
    const precio = Number(i.precio_unitario ?? 0)
    const clave = `${i.unidad.referencia?.id ?? i.unidad.referencia_id}-${precio}`
    const g = grupos.get(clave)
    if (g) g.ids.push(i.id)
    else grupos.set(clave, { clave, item: i, ids: [i.id], precio })
  }
  return [...grupos.values()]
}

/**
 * S-42: precio con IVA incluido de un grupo, editable en crédito abierto. Guarda al salir del campo o
 * con Enter (todas las unidades del grupo a la vez); con error vuelve al valor anterior y lo dice.
 */
function PrecioGrupo({ ventaId, grupo, onGuardado, onEstado }: {
  ventaId: number
  grupo: GrupoCierre
  onGuardado: (v: TVenta) => void
  /** Avisa si hay una edición sin guardar o inválida (bloquea "Confirmar cierre"). */
  onEstado: (clave: string, pendiente: boolean) => void
}) {
  // El precio va en la clave del grupo (key de la fila): si cambia, el campo se monta de nuevo con el
  // valor nuevo. Por eso no hace falta un efecto que copie el precio al texto.
  const [texto, setTexto] = useState(() => formatoNumero(grupo.precio))
  const guardar = useMutation({
    mutationFn: async (precio: number) =>
      (await api.patch<TVenta>(`/ventas/${ventaId}/items/precio`, { ids: grupo.ids, precio_unitario: precio })).data,
    onSuccess: onGuardado,
    onError: () => setTexto(formatoNumero(grupo.precio)),
  })
  const error = errorPrecio(texto)
  const n = leerNumero(texto)
  const cambiado = n !== null && !Number.isNaN(n) && n !== grupo.precio
  const pendiente = guardar.isPending || error !== null || cambiado
  useEffect(() => { onEstado(grupo.clave, pendiente) }, [grupo.clave, pendiente, onEstado])
  useEffect(() => () => onEstado(grupo.clave, false), [grupo.clave, onEstado])

  const enviar = () => { if (!error && cambiado && n !== null && !guardar.isPending) guardar.mutate(n) }

  return (
    <span className="precio-grupo">
      <CampoMoneda
        value={texto}
        aria-label={`Precio con IVA incluido de ${grupo.item.unidad.referencia?.codigo_referencia ?? 'la referencia'} (${grupo.ids.length} ${grupo.ids.length === 1 ? 'unidad' : 'unidades'})`}
        aria-invalid={error ? true : undefined}
        disabled={guardar.isPending}
        onChange={(e) => { setTexto(e.target.value); guardar.reset() }}
        onBlur={enviar}
        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); enviar() } }}
      />
      {guardar.isPending && <small className="ayuda">Guardando…</small>}
      {error && <small className="ayuda error">{error}</small>}
      {guardar.isError && <small className="ayuda error" role="alert">{mensajeError(guardar.error)}</small>}
    </span>
  )
}

/**
 * S-40 / S-41: confirmación del cierre en un modal centrado: todos los ítems vigentes agrupados por
 * referencia y precio (cantidad, precio con IVA incluido, subtotal) y, en el pie, base, IVA incluido
 * y total (los calcula el backend, S-33). En crédito, el vencimiento que se fijará (hoy + plazo, S-11).
 * "Volver" o Esc no cierran la venta; mientras se cierra, el modal no se puede cerrar.
 * S-42: en crédito abierto el precio de cada grupo se corrige aquí (todas sus unidades, auditado);
 * en contado es de solo lectura. "Confirmar cierre" espera a que no quede una edición pendiente.
 * RF-24 (S-48): en contado, "Forma de pago" (cuentas y valores, pago dividido); el botón se habilita
 * solo cuando los pagos suman exactamente el total. En crédito la sección no aparece.
 */
export default function DialogoCerrarVenta({ venta: v, vieja, pendiente, onCerrarVenta, onSeguir, onVentaActualizada }: {
  venta: TVenta
  vieja: boolean
  pendiente: boolean
  onCerrarVenta: (pagos?: PagoVentaNuevo[]) => void
  onSeguir: () => void
  onVentaActualizada: (v: TVenta) => void
}) {
  const credito = v.forma_pago === 'credito'
  const editable = credito && v.estado === 'abierta'
  const vence = credito && v.cliente ? sumarDias(hoyEnBogota(), v.cliente.plazo_dias) : null
  const grupos = useMemo(() => agruparParaCierre(v.items), [v.items])
  const vigentes = useMemo(() => v.items.filter((i) => !i.reverso_id), [v.items])
  const t = v.totales
  const [ediciones, setEdiciones] = useState<Record<string, boolean>>({})
  const marcar = useCallback((clave: string, pend: boolean) => {
    setEdiciones((e) => (Boolean(e[clave]) === pend ? e : { ...e, [clave]: pend }))
  }, [])
  const hayEdicion = Object.values(ediciones).some(Boolean)

  // S-157: desde la vigencia del cuadre por registro, el contado se cierra SIN pagos: solo se confirma el total.
  const cuadre = useCuadrePorRegistro()
  const porRegistro = !credito && cuadre.data?.activo_hoy === true
  const cuadreCargando = !credito && cuadre.isPending
  const cuentas = useCuentasPago()
  const totalVenta = t?.total ?? '0'
  const [filas, setFilas] = useState<FilaPago[] | null>(null)
  useEffect(() => {
    if (!credito && !porRegistro && !cuadreCargando && filas === null && cuentas.data) setFilas(filasIniciales(cuentas.data, totalVenta))
  }, [credito, porRegistro, cuadreCargando, filas, cuentas.data, totalVenta])
  const sinValor = Number(totalVenta) <= 0
  const pago = filas ? evaluarPago(filas, totalVenta) : null
  const pagoListo = credito || sinValor || porRegistro || (!cuadreCargando && (pago?.listo ?? false))

  return (
    <Dialogo
      titulo={`Cerrar venta #${v.id}`}
      descripcion={(
        <p className="cierre-subtitulo">
          {credito ? 'Crédito' : 'Contado'} · abierta el {formatearFecha(v.created_at)}
          {credito && <> · {v.cliente?.nombre ?? '—'}{v.cliente?.documento ? ` (${v.cliente.documento})` : ''}</>}
        </p>
      )}
      variante="cierre"
      // A crédito los precios se guardan al salir de cada campo: no hay nada sin guardar. De contado,
      // la detección automática cubre las filas de pago (estado local hasta confirmar).
      modificado={credito ? false : undefined}
      onCerrar={onSeguir}
      pendiente={pendiente}
      pie={(
        <div className="cierre-pie">
          <div className="cierre-resumen">
            <span className="cierre-unidades">{textoUnidades(vigentes, ' de ')}</span>
            <dl className="cierre-totales">
              <div><dt>Base (sin IVA)</dt><dd>{pesos(t?.base ?? 0)}</dd></div>
              <div><dt>{rotuloIvaIncluido(t?.iva_porcentajes ?? [])}</dt><dd>{pesos(t?.iva_incluido ?? 0)}</dd></div>
              <div className="cierre-total"><dt>Total</dt><dd>{pesos(t?.total ?? 0)}</dd></div>
            </dl>
          </div>
          <div className="cierre-botones">
            <BotonCancelar className="secundario boton-44">Volver</BotonCancelar>
            <button
              type="button"
              className="primario boton-44"
              autoFocus
              disabled={pendiente || hayEdicion || !pagoListo}
              title={hayEdicion ? 'Termine de corregir el precio (Enter o salir del campo) antes de cerrar' : !pagoListo ? 'Los pagos deben sumar exactamente el total' : undefined}
              onClick={() => onCerrarVenta(credito || sinValor || porRegistro || !filas ? undefined : aPagos(filas))}
            >{pendiente ? 'Cerrando…' : 'Confirmar cierre'}</button>
          </div>
        </div>
      )}
    >
      <section className="modal-seccion cierre-cuerpo" aria-label="Ítems de la venta">
        {vieja && <Alerta tono="atencion">Esta venta se abrió el {formatearFecha(v.created_at)}.{credito ? ' El vencimiento se cuenta desde el cierre.' : ''}</Alerta>}
        {vence && <p className="ayuda">Vencerá el <strong>{fechaCorta(vence)}</strong> ({v.cliente?.plazo_dias} días).</p>}
        {editable && <p className="ayuda">Puede corregir el precio de cada grupo (todas sus unidades); queda en la auditoría.</p>}
        <table className="tabla-cierre">
          <caption className="solo-lector">Ítems vigentes agrupados por referencia y precio</caption>
          <thead><tr><th>Referencia</th><th className="col-numero">Cantidad</th><th className="col-numero">Precio unitario (IVA incl.)</th><th className="col-numero">Subtotal</th></tr></thead>
          <tbody>
            {grupos.map((g) => (
              <tr key={g.clave}>
                <td data-etiqueta="Referencia">
                  <span>
                    <strong>{g.item.unidad.referencia?.codigo_referencia}</strong> <small>{g.item.unidad.referencia?.descripcion}</small>
                    <small className="bloque">{g.item.unidad.referencia?.proveedor?.nombre} <ChipCalidad calidad={g.item.unidad.referencia?.calidad} /></small>
                  </span>
                </td>
                <td data-etiqueta="Cantidad" className="col-numero">{g.ids.length}</td>
                <td data-etiqueta="Precio" className="col-numero">
                  {editable
                    ? <PrecioGrupo ventaId={v.id} grupo={g} onGuardado={onVentaActualizada} onEstado={marcar} />
                    : pesos(g.precio)}
                </td>
                <td data-etiqueta="Subtotal" className="col-numero"><strong>{pesos(g.precio * g.ids.length)}</strong></td>
              </tr>
            ))}
          </tbody>
        </table>
        {porRegistro && !sinValor && (
          <p className="aviso" data-testid="cierre-sin-pagos">
            Total a cerrar: <strong>{pesos(totalVenta)}</strong>. El cierre no pide forma de pago: el dinero que recibió se registra en la Caja (Ingreso rápido).
          </p>
        )}
        {!credito && !porRegistro && !cuadreCargando && !sinValor && (
          cuentas.isError ? <p className="aviso error">No se pudieron cargar las cuentas de pago: {mensajeError(cuentas.error)}</p>
            : filas && cuentas.data
              ? <FormaPagoVenta cuentas={cuentas.data} total={totalVenta} filas={filas} deshabilitado={pendiente} onCambio={setFilas} />
              : <p className="ayuda">Cargando las cuentas de pago…</p>
        )}
        <p className="ayuda">Al cerrar, los precios quedan fijos y la venta no se puede editar; solo reversar.</p>
      </section>
    </Dialogo>
  )
}
