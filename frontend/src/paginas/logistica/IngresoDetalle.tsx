import { lazy, Suspense, useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import BotonRegresar from '../../componentes/BotonRegresar'
import { urlVolver } from '../contable/cartera'

const RUTA_INGRESOS = '/logistica/ingresos'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api, erroresCampo, mensajeError } from '../../api/cliente'
import { useAviso, useAvisoTexto } from '../../componentes/Avisos'
import { Alerta } from '../../componentes/CentroAlertas'
import type { CorreccionIngreso, Ingreso, IngresoItem } from '../../api/tipos'
import { fechaCorta } from '../../componentes/fechas'
import { NOMBRE_CONDICION, condicionDe } from '../../componentes/ingresos/condicionDescuento'
import { formatoNumero, pesos } from '../../componentes/numeros'
import { useScanner } from '../../hooks/useScanner'
import { useBuscadorReferencias } from '../../componentes/ingresos/BuscadorReferencias'
import Icono from '../../componentes/Icono'
import InsigniaEstado from '../../componentes/InsigniaEstado'
import { useAltoLector } from './useAltoLector'
import { CAMPOS, cambiosDe, erroresDe, valoresDe, type Campo, type Fila, type LineaEditable } from './lineaIngreso'
import { codigoAmbiguo, codigoInexistente, type Ambiguo } from './ingreso/ambiguo'
import { FilaLinea, type AccionesLinea } from './ingreso/FilaLinea'
import { EleccionAmbigua } from './ingreso/EleccionAmbigua'
import { FilaEnEdicion } from './ingreso/FilaEnEdicion'
import { CifrasIngreso } from './ingreso/CifrasIngreso'
import { DialogoCondiciones } from './ingreso/DialogoCondiciones'
import { aplicarReferenciaEnIngreso } from './ingreso/referenciaEnIngreso'

// Las pruebas siguen importando CifrasIngreso desde IngresoDetalle.
export { CifrasIngreso }

const DialogoReferencia = lazy(() => import('./DialogoReferencia'))
const DialogoReferenciaItem = lazy(() => import('../../componentes/ingresos/DialogoReferenciaItem'))
const PanelCorreccion = lazy(() => import('./PanelCorreccion').then((m) => ({ default: m.PanelCorreccion })))
const DialogoCorrecciones = lazy(() => import('./PanelCorreccion').then((m) => ({ default: m.DialogoCorrecciones })))

/**
 * Ayuda del lector en un globo: el texto que antes ocupaba una línea fija sobre la tabla. Se abre con el botón «?»,
 * se cierra con Esc (y el foco vuelve al lector), al salir del botón o al abrirla otra vez.
 */
function AyudaLector({ proveedor, alCerrar }: { proveedor?: string; alCerrar: () => void }) {
  const [abierta, setAbierta] = useState(false)
  const id = useId()
  return (
    <div
      className="ayuda-lector"
      onKeyDown={(e) => { if (e.key === 'Escape' && abierta) { e.stopPropagation(); setAbierta(false); alCerrar() } }}
      onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setAbierta(false) }}
    >
      <button type="button" className="ayuda-lector-boton" aria-label="Cómo se agrega un ítem" aria-expanded={abierta} aria-controls={abierta ? id : undefined} title="Cómo se agrega un ítem" onClick={() => setAbierta((a) => !a)}>?</button>
      {abierta && (
        <div id={id} role="note" className="ayuda-lector-globo">
          <strong>Cómo se agrega un ítem</strong>
          <p>Se busca entre las referencias de {proveedor ?? 'este proveedor'}. Leer el mismo código otra vez suma 1.</p>
          <p>Haga clic en un valor o en el lápiz para editar el ítem: Tab recorre, Enter guarda y Esc cancela.</p>
        </div>
      )}
    </div>
  )
}

/**
 * RF-04 / RF-05: remisión o factura digitada a mano. RF-20: los ítems se agregan escaneando el
 * código de referencia del proveedor; si no existe, se ofrece crearla y se vuelve a escanear.
 * RF-09 / RF-10: descuentos y líneas sin IVA, corregibles en la tabla mientras es borrador.
 * RF-16: forma de pago y vencimiento (diálogo "Editar condiciones"); el total se fija al confirmar.
 * RF-03: al confirmar se crean las unidades y se pasa a imprimir etiquetas.
 * Todas las cifras (subtotal, base, IVA, total) vienen del backend: aquí no se recalculan.
 */
export default function IngresoDetalle() {
  const { id } = useParams()
  const qc = useQueryClient()
  const avisos = useAviso()
  const [creando, setCreando] = useState<string | null>(null)
  const [fila, setFilaEstado] = useState<Fila | null>(null)
  // Copia sincrónica: el blur de una fila y el clic en otra llegan en el mismo ciclo.
  const filaRef = useRef<Fila | null>(null)
  const ponerFila = (f: Fila | null) => { filaRef.current = f; setFilaEstado(f) }
  const [quitando, setQuitando] = useState<number | null>(null)
  /** S-25: el código leído coincide con varias referencias; se elige una. */
  const [ambiguo, setAmbiguo] = useState<Ambiguo | null>(null)
  const [condiciones, setCondiciones] = useState(false)
  /** RF-09: referencia abierta desde la tabla de ítems (ventana de movimientos y edición). */
  const [referenciaAbierta, setReferenciaAbierta] = useState<number | null>(null)
  /** RF-28: modo corrección de un ingreso confirmado y la última corrección hecha aquí. */
  const [corrigiendo, setCorrigiendo] = useState(false)
  const [corregido, setCorregido] = useState<CorreccionIngreso | null>(null)
  /** RF-28: historial de correcciones en una modal; el foco vuelve al botón que la abrió (lo hace Dialogo). */
  const [verCorrecciones, setVerCorrecciones] = useState(false)
  /** Última lectura, en una sola línea: no mueve la tabla. */
  const [ultima, setUltima] = useState<string | null>(null)
  const ordenEscaneo = useRef(0)
  const ordenAplicado = useRef(0)
  const inputRef = useRef<HTMLInputElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  /** RF-28: al cerrar la corrección (cancelar o guardar) el foco vuelve a "Corregir". */
  const botonCorregir = useRef<HTMLButtonElement>(null)
  const terminarCorreccion = () => {
    setCorrigiendo(false)
    requestAnimationFrame(() => botonCorregir.current?.focus())
  }
  const zonaLector = useRef<HTMLDivElement>(null)
  // Las filas memoizadas reciben funciones estables que llaman a la versión vigente.
  const accionesRef = useRef<AccionesLinea | null>(null)
  const acciones = useMemo<AccionesLinea>(() => ({
    abrir: (it, campo) => accionesRef.current?.abrir(it, campo),
    pedirQuitar: (it) => accionesRef.current?.pedirQuitar(it),
    cancelarQuitar: () => accionesRef.current?.cancelarQuitar(),
    quitar: (itemId) => accionesRef.current?.quitar(itemId),
    verReferencia: (referenciaId) => accionesRef.current?.verReferencia(referenciaId),
  }), [])

  const ingreso = useQuery({
    queryKey: ['ingreso', id],
    queryFn: async () => (await api.get<Ingreso>(`/ingresos/${id}`)).data,
  })
  const i = ingreso.data
  const borrador = i?.estado === 'borrador'
  // S-22 (borrador): descuento del documento y descuentos de línea son excluyentes; un 0 no cuenta.
  const descuentoBloqueado = !!i && borrador && (Number(i.descuento_documento) > 0 || Number(i.descuento_documento_porcentaje ?? 0) > 0)
  const lineasConDescuento = !!i && borrador && i.items.some((it) => Number(it.descuento_porcentaje) > 0)
  useAltoLector(panelRef, zonaLector, borrador)

  const actualizar = (nuevo: Ingreso) => qc.setQueryData(['ingreso', id], nuevo)

  const guardarLinea = async (f: Fila, cambios: Partial<Record<Campo, number>>) =>
    (await api.patch<Ingreso>(`/ingresos/${id}/items/${f.itemId}`, cambios)).data

  /** Al salir de una fila sin Enter ni Esc: guarda si es válida y cambió; si no, la descarta. */
  const guardarAlSalir = (f: Fila) => {
    const cambios = cambiosDe(f)
    if (Object.values(erroresDe(f)).some(Boolean) || Object.keys(cambios).length === 0) return
    guardarLinea(f, cambios)
      .then(actualizar)
      .catch((e) => avisos.mostrar('error', `No se guardó el ítem ${f.codigo}: ${mensajeError(e)}`))
  }

  const abrirFila = (it: LineaEditable, foco: Campo) => {
    const actual = filaRef.current
    if (actual?.itemId === it.id) return
    if (actual && !actual.guardando) guardarAlSalir(actual)
    setQuitando(null)
    const valores = valoresDe(it)
    ponerFila({ descuentoBloqueado, itemId: it.id, codigo: it.referencia?.codigo_referencia ?? '', foco, valores, originales: valores, intentado: false, errorServidor: null, guardando: false })
  }

  const cambiarValor = (campo: Campo, valor: string) => {
    const f = filaRef.current
    if (f) ponerFila({ ...f, valores: { ...f.valores, [campo]: valor }, errorServidor: null })
  }

  /** Enter o "Guardar": la fila completa en una petición. Con error, la fila sigue abierta. */
  const guardarFila = async () => {
    const f = filaRef.current
    if (!f || f.guardando) return
    if (Object.values(erroresDe(f)).some(Boolean)) { ponerFila({ ...f, intentado: true }); return }
    const cambios = cambiosDe(f)
    if (Object.keys(cambios).length === 0) { ponerFila(null); return }
    ponerFila({ ...f, guardando: true, errorServidor: null })
    try {
      actualizar(await guardarLinea(f, cambios))
      if (filaRef.current?.itemId === f.itemId) ponerFila(null)
      // Un error anterior (por ejemplo, "falta el costo") ya no aplica tras corregir.
      avisos.limpiarSi('error')
    } catch (e) {
      const actual = filaRef.current
      // El foco va al campo que señala el backend (422), si lo señala.
      const conError = Object.keys(erroresCampo(e))
      const foco = CAMPOS.find((c) => conError.includes(c)) ?? f.foco
      const campos = erroresCampo(e)
      const mensaje = campos.descuento_porcentaje ?? mensajeError(e)
      if (actual?.itemId === f.itemId) ponerFila({ ...actual, foco, guardando: false, intentado: true, errorServidor: mensaje })
      else avisos.mostrar('error', `No se guardó el ítem ${f.codigo}: ${mensaje}`)
    }
  }

  const cancelarFila = () => ponerFila(null)

  const salirDeFila = (itemId: number) => {
    const f = filaRef.current
    if (!f || f.itemId !== itemId || f.guardando) return
    ponerFila(null)
    guardarAlSalir(f)
  }

  const escanear = useMutation({
    // RF-20: el POST ya trae el ingreso (líneas y totales). No se vuelve a pedir el documento.
    // S-107: `costoUnitario` solo lo manda el diálogo «Crear referencia»: la línea nace con ese costo.
    mutationFn: async ({ codigo, referenciaId, costoUnitario }: { codigo: string; referenciaId?: number; costoUnitario?: number }) => {
      const orden = ++ordenEscaneo.current
      const data = (await api.post<Ingreso & { item_escaneado_id: number }>(`/ingresos/${id}/escanear`, { codigo, referencia_id: referenciaId, costo_unitario: costoUnitario || undefined })).data
      const { item_escaneado_id: itemId, ...documento } = data
      return { documento, orden, itemId }
    },
    onSuccess: ({ documento, orden, itemId }) => {
      if (orden < ordenAplicado.current) return
      ordenAplicado.current = orden
      actualizar(documento)
      const linea = documento.items.find((it) => it.id === itemId)
      if (!linea) return
      // La tabla tiene su propio scroll: se lleva hasta la línea agregada (el foco no sale del lector).
      requestAnimationFrame(() => tablaRef.current?.querySelector(`[data-item-id="${itemId}"]`)?.scrollIntoView?.({ block: 'nearest' }))
      const sinCosto = Number(linea.costo_unitario) <= 0
      // El foco sale del lector solo si falta el costo. Con costo, la ráfaga sigue.
      if (sinCosto) abrirFila(linea, 'costo_unitario')
      const texto = `${linea.referencia?.codigo_referencia} · ${linea.referencia?.descripcion} — cantidad ${linea.cantidad}`
      setUltima(sinCosto ? `${texto} · escriba el costo` : texto)
      avisos.mostrar(
        sinCosto ? 'atencion' : 'ok',
        `✓ ${texto}${sinCosto ? ' · escriba el costo en la tabla' : ''}`,
        undefined,
        5000, // S-65: el aviso del ítem agregado se va solo a los 5 s, también si falta el costo
      )
    },
    onError: (e, { codigo }) => {
      const inexistente = codigoInexistente(e)
      if (inexistente !== null) {
        avisos.mostrar('atencion', `El código ${inexistente} no es una referencia de este proveedor. Créela para agregarla.`)
        setCreando(inexistente || codigo)
        return
      }
      const varias = codigoAmbiguo(e)
      if (varias) {
        avisos.limpiar()
        setAmbiguo(varias)
        return
      }
      avisos.mostrar('error', mensajeError(e))
    },
  })

  const quitar = useMutation({
    mutationFn: async (itemId: number) => (await api.delete<Ingreso>(`/ingresos/${id}/items/${itemId}`)).data,
    onSuccess: actualizar,
    onError: (e) => avisos.mostrar('error', mensajeError(e)),
    onSettled: () => { setQuitando(null); inputRef.current?.focus() },
  })
  const confirmar = useMutation({
    mutationFn: async () => (await api.post<Ingreso>(`/ingresos/${id}/confirmar`)).data,
    onSuccess: (nuevo) => { actualizar(nuevo); qc.invalidateQueries({ queryKey: ['ingresos'] }); avisos.limpiar() },
    onError: (e) => avisos.mostrar('error', mensajeError(e)),
  })

  const onCodigo = useCallback((codigo: string) => {
    if (inputRef.current) inputRef.current.value = ''
    escanear.mutate({ codigo })
  }, [escanear])
  const scanner = useScanner(onCodigo)
  // S-134: el lector también sugiere referencias del proveedor del documento. El escaneo no cambia.
  const buscador = useBuscadorReferencias({
    proveedorId: i?.proveedor_id,
    entrada: inputRef,
    alElegir: (r) => { scanner.reiniciar(); escanear.mutate({ codigo: r.codigo_referencia, referenciaId: r.id }) },
    alCrear: (texto) => setCreando(texto),
  })

  // El lector recupera el foco salvo que haya un diálogo abierto, una fila en edición o una
  // confirmación de quitar. Así lo que se digita en ellos no lo captura el escáner.
  const hayDialogo = creando !== null || fila !== null || quitando !== null || ambiguo !== null || condiciones || referenciaAbierta !== null
  useEffect(() => {
    if (!hayDialogo && borrador) inputRef.current?.focus()
  }, [hayDialogo, borrador, escanear.isPending])
  // El blur llega antes que el clic que abre el diálogo: el timeout lee el valor vigente. Si el
  // foco pasó a la tabla de líneas (Tab o clic en un valor), se deja ahí; si no, vuelve al lector.
  const hayDialogoRef = useRef(hayDialogo)
  hayDialogoRef.current = hayDialogo
  const tablaRef = useRef<HTMLTableElement>(null)
  const reenfocar = () => setTimeout(() => {
    if (hayDialogoRef.current) return
    if (tablaRef.current?.contains(document.activeElement)) return
    if ((document.activeElement as HTMLElement | null)?.closest('.ayuda-lector')) return
    inputRef.current?.focus()
  }, 0)

  useAvisoTexto(ingreso.isError ? mensajeError(ingreso.error) : null)
  if (ingreso.isError) return <div className="panel">No se pudo cargar el ingreso.</div>
  if (!i) return <div className="panel">Cargando…</div>

  // S-66 (ajuste): el borrador muestra el total visible (nunca negativo); confirmado, el de siempre.
  const pendiente = i.totales ? Number(i.totales.descuento_pendiente) : 0
  const descuentoDoc = Number(i.descuento_documento)
  const sinDescuento = descuentoDoc <= 0 && condicionDe(0, i.items.map((it) => Number(it.descuento_porcentaje))) === 'ninguno'


  // S-169: documento de solo valor de la carga de la cartera: sin líneas ni etiquetas; solo su resumen.
  const saldoInicial = i.saldo_inicial === true

  /** Quitar: directo con cantidad 1 y sin costo; si no, confirmación breve en la fila. */
  const pedirQuitar = (it: IngresoItem) => {
    if (it.cantidad > 1 || Number(it.costo_unitario) > 0) setQuitando(it.id)
    else quitar.mutate(it.id)
  }
  accionesRef.current = { abrir: abrirFila, pedirQuitar, cancelarQuitar: () => setQuitando(null), quitar: (itemId) => quitar.mutate(itemId), verReferencia: setReferenciaAbierta }

  return (
    // RF-28: en corrección, un solo scroll (el de la página); ver .detalle-compra.corrigiendo en index.css.
    <div className={`pila detalle-compra${corrigiendo ? ' corrigiendo' : ''}`}>
      <div className="pagina-encabezado encabezado-volver">
        <BotonRegresar alternativa={urlVolver(RUTA_INGRESOS, RUTA_INGRESOS)} destino="Compras" />
        <div className="ingreso-titulo">
          <div className="ingreso-titulo-fila">
            <h1>{saldoInicial ? 'Saldo inicial' : i.tipo === 'factura' ? 'Factura' : 'Remisión'} {i.numero_documento}</h1>
            {/* Estado que la pantalla ya conoce (no se consulta nada nuevo): corrigiendo, borrador o confirmada. */}
            <span className="estado-ingreso">
              {corrigiendo
                ? <InsigniaEstado variante="por-vencer">En corrección</InsigniaEstado>
                : i.estado === 'confirmado'
                  ? <InsigniaEstado variante="al-dia" icono="check">Confirmada</InsigniaEstado>
                  : <InsigniaEstado variante="por-vencer">Borrador</InsigniaEstado>}
            </span>
          </div>
          {/* Solo presentación: proveedor, fecha dd/mm/aaaa y asesor, separados por «·» (CSS). */}
          <p className="ingreso-subtitulo">
            <span className="dato-ingreso"><strong>{i.proveedor?.nombre}</strong></span>
            <span className="dato-ingreso fecha-ingreso">{fechaCorta(i.fecha)}</span>
            {i.proveedor?.asesor && (
              <span className="dato-ingreso asesor-linea"><span><span className="asesor-etiqueta">Asesor:</span> <span className="asesor-nombre">{i.proveedor.asesor}</span></span></span>
            )}
          </p>
        </div>
        {!borrador && !corrigiendo && (
          <div className="ingreso-acciones">
            {/* RF-28: única vía para cambiar un ingreso confirmado (auditada). Un saldo inicial no tiene líneas que corregir. */}
            {!saldoInicial && <button ref={botonCorregir} type="button" className="secundario" onClick={() => { setCorregido(null); setCorrigiendo(true) }}>Corregir</button>}
            {(i.correcciones?.length ?? 0) > 0 && (
              <button type="button" className="secundario" aria-haspopup="dialog" onClick={() => setVerCorrecciones(true)}>
                Correcciones ({i.correcciones?.length})
              </button>
            )}
            {!saldoInicial && <Link className="boton primario" to={`/logistica/etiquetas?ingreso=${i.id}`}>Imprimir etiquetas</Link>}
          </div>
        )}
      </div>
      {corregido && !corrigiendo && (
        <Alerta tono="ok">
          Corrección guardada: {corregido.unidades_creadas} unidad(es) creada(s) y {corregido.unidades_retiradas} retirada(s). Total {pesos(corregido.total_nuevo)}.
          {corregido.unidades_creadas > 0 && <> <Link to={`/logistica/etiquetas?ingreso=${i.id}&pendientes=1`}>Imprimir etiquetas pendientes</Link></>}
        </Alerta>
      )}
      {corrigiendo && (
        <Suspense fallback={<div className="panel">Cargando…</div>}>
          <PanelCorreccion
            ingreso={i}
            onCancelar={terminarCorreccion}
            onCorregido={(r) => {
              actualizar(r.ingreso)
              setCorregido(r.correccion)
              terminarCorreccion()
              qc.invalidateQueries({ queryKey: ['ingresos'] })
              qc.invalidateQueries({ queryKey: ['ingreso', String(i.id), 'unidades'] })
            }}
          />
        </Suspense>
      )}
      {saldoInicial ? (
        <section className="panel resumen-saldo-inicial" aria-label="Resumen del saldo inicial">
          <dl>
            <div><dt>Proveedor</dt><dd>{i.proveedor?.nombre}</dd></div>
            <div><dt>Número</dt><dd>{i.numero_documento}</dd></div>
            <div><dt>Fecha</dt><dd>{fechaCorta(i.fecha)}</dd></div>
            <div><dt>Valor</dt><dd>{pesos(i.total ?? '0')}</dd></div>
            <div><dt>Vence</dt><dd>{i.vence_el ? fechaCorta(i.vence_el) : '—'}</dd></div>
            <div><dt>Estado</dt><dd><InsigniaEstado variante="al-dia" icono="check">Confirmada</InsigniaEstado></dd></div>
          </dl>
          <p className="nota-tenue">Saldo de cartera cargado de Contapyme: sin líneas, sin unidades ni etiquetas. Se paga desde Cuentas por pagar.</p>
        </section>
      ) : (
      <div ref={panelRef} className={borrador ? 'panel ingreso-con-barra' : 'panel ingreso-confirmado'} hidden={corrigiendo}>
        <div className="condiciones-documento">
          <ul className="condiciones-chips" aria-label="Condiciones del documento">
            {i.forma_pago === 'credito' ? (
              <>
                <li>{borrador ? <span className="chip credito">Crédito</span> : <InsigniaEstado variante="lejana">Crédito</InsigniaEstado>}</li>
                <li>
                  {i.vence_el
                    ? <span className="chip chip-vence">{!borrador && <Icono nombre="calendario" />}Vence {fechaCorta(i.vence_el)}</span>
                    : <span className="chip atencion">Falta el vencimiento</span>}
                </li>
              </>
            ) : <li>{borrador ? <span className="chip">Contado</span> : <InsigniaEstado variante="al-dia">Contado</InsigniaEstado>}</li>}
            <li>
              <span className={!borrador && sinDescuento ? 'chip chip-tenue' : 'chip'}>
                {i.descuento_documento_porcentaje !== null && Number(i.descuento_documento_porcentaje) > 0
                  ? `Descuento ${formatoNumero(i.descuento_documento_porcentaje)} % (${pesos(i.descuento_documento)})`
                  : descuentoDoc > 0 ? `Descuento ${pesos(i.descuento_documento)}`
                    // S-95: misma condición que la corrección (por producto, mixto o sin descuento).
                    : NOMBRE_CONDICION[condicionDe(0, i.items.map((it) => Number(it.descuento_porcentaje)))]}
              </span>
            </li>
          </ul>
          {/* En confirmado no hay botón: la corrección va por RF-28. */}
          {borrador && (
            <button type="button" className="secundario boton-44" aria-label="Editar las condiciones del documento" onClick={() => setCondiciones(true)}>
              <Icono nombre="editar" /> Editar condiciones
            </button>
          )}
        </div>

        {!borrador && <CifrasIngreso ingreso={i} borrador={false} />}

        {borrador && (
          // RF-09: resumen fijo (el mismo que el confirmado) justo sobre el lector; ambos quedan a la vista.
          <div className="ingreso-fijo">
          <CifrasIngreso ingreso={i} borrador />
          <div ref={zonaLector} className="ingreso-lector">
            <div className="ingreso-lector-fila">
              <div className="buscador-ref">
                <input
                  ref={inputRef}
                  className="escaner"
                  placeholder="Escanee el código del producto (o escríbalo y pulse Enter)"
                  aria-label="Lector de código de referencia"
                  {...buscador.propsEntrada}
                  onKeyDown={(e) => buscador.alTeclear(e, scanner.onKeyDown)}
                  onPaste={scanner.onPaste}
                  onBlur={() => { buscador.cerrar(); reenfocar() }}
                  autoComplete="off"
                />
                {buscador.panel}
              </div>
              <AyudaLector proveedor={i.proveedor?.nombre} alCerrar={() => inputRef.current?.focus()} />
            </div>
            <p className="ultima-lectura" aria-live="polite">{ultima ?? ''}</p>
            {ambiguo && <EleccionAmbigua ambiguo={ambiguo} onElegir={(o) => { setAmbiguo(null); escanear.mutate({ codigo: ambiguo.codigo, referenciaId: o.id }) }} onCancelar={() => setAmbiguo(null)} />}
          </div>
          </div>
        )}
        {borrador && i.totales && i.items.length === 0 && descuentoDoc > 0 && (
          <Alerta tono="info">
            El descuento de {pesos(i.totales.descuento_documento)} se guardó y se aplicará cuando agregue los ítems.
          </Alerta>
        )}
        {borrador && i.totales && i.items.length > 0 && pendiente > 0 && (
          <Alerta tono="atencion">
            El descuento ({pesos(i.totales.descuento_documento)}) es mayor que el subtotal de los ítems ({pesos(i.totales.subtotal_neto)}):
            faltan {pesos(i.totales.descuento_pendiente)} por aplicar. Agregue ítems o corrija el descuento antes de confirmar.
          </Alerta>
        )}
        <div role="region" aria-label="Líneas del ingreso (desplazable)" tabIndex={0} className={borrador ? 'tabla-desplazable ingreso-tabla' : 'tabla-desplazable ingreso-tabla ingreso-tabla-confirmada'}>
        {/* S-96: la columna de acciones solo existe en el borrador ("Quitar"); confirmado no hay acciones por fila. */}
        <table ref={tablaRef} className={borrador ? 'tabla-lineas' : 'tabla-lineas confirmado'} aria-label={`Ítems de ${i.tipo === 'factura' ? 'la factura' : 'la remisión'} ${i.numero_documento}`}>
          <thead>
            <tr>
              <th>Referencia</th>
              {['Cant.', 'Costo', 'Desc. %', 'IVA %', 'Neto', 'IVA'].map((t) => <th key={t} className={borrador ? undefined : 'col-numero'}>{t}</th>)}
              {borrador && <th>Acciones</th>}
            </tr>
          </thead>
          <tbody>
            {i.items.map((it) => {
              if (borrador && fila?.itemId === it.id) {
                return (
                  <FilaEnEdicion
                    key={it.id}
                    it={it}
                    fila={fila}
                    onCambiar={cambiarValor}
                    onGuardar={guardarFila}
                    onCancelar={cancelarFila}
                    onSalir={() => salirDeFila(it.id)}
                    onVerReferencia={setReferenciaAbierta}
                  />
                )
              }
              return (
                <FilaLinea
                  key={it.id}
                  it={it}
                  borrador={borrador}
                  descuentoBloqueado={descuentoBloqueado}
                  confirmandoQuitar={quitando === it.id}
                  quitandoPendiente={quitar.isPending}
                  acciones={acciones}
                />
              )
            })}
            {i.items.length === 0 && <tr><td colSpan={borrador ? 8 : 7} className="vacio">Escanee el primer producto.</td></tr>}
          </tbody>
        </table>
        </div>

        {borrador && (
          // Barra fija al pie del área visible: con muchas líneas el botón sigue a la vista.
          <div className="ingreso-barra">
            <span className="ingreso-barra-resumen">
              {i.items.length} {i.items.length === 1 ? 'ítem' : 'ítems'}
            </span>
            <div className="ingreso-barra-acciones">
              <button type="button" className="primario" disabled={i.items.length === 0 || confirmar.isPending} onClick={() => confirmar.mutate()}>
                Confirmar ingreso y crear unidades
              </button>
            </div>
          </div>
        )}
      </div>
      )}

      {verCorrecciones && !borrador && (i.correcciones?.length ?? 0) > 0 && (
        <Suspense fallback={null}>
          <DialogoCorrecciones ingreso={i} onCerrar={() => setVerCorrecciones(false)} />
        </Suspense>
      )}

      {referenciaAbierta !== null && (
        <Suspense fallback={null}>
          <DialogoReferenciaItem
            referenciaId={referenciaAbierta}
            // El foco vuelve al lector (se escanea sin mouse); en un documento confirmado no hay lector y queda en el botón.
            onCerrar={() => { setReferenciaAbierta(null); setTimeout(() => inputRef.current?.focus(), 0) }}
            onActualizada={(r) => aplicarReferenciaEnIngreso(qc, id ?? '', r)}
          />
        </Suspense>
      )}

      {condiciones && (
        <DialogoCondiciones
          ingreso={i}
          descuentoBloqueado={lineasConDescuento}
          onGuardado={(nuevo) => {
            actualizar(nuevo)
            setCondiciones(false)
            avisos.limpiar()
            requestAnimationFrame(() => inputRef.current?.focus())
          }}
          onCerrar={() => setCondiciones(false)}
        />
      )}

      {creando !== null && i.proveedor && (
        // S-25 / S-24: el diálogo del ingreso pregunta si el código es de barras o de referencia y
        // avisa coincidencias en otros proveedores (la ficha general de Productos no lo hace).
        <Suspense fallback={<div className="panel">Cargando…</div>}>
          <DialogoReferencia
            codigo={creando}
            proveedor={i.proveedor}
            // S-107: la línea se agrega con el costo escrito en el diálogo; no se pide otra vez en la tabla.
            onCreada={() => { setCreando(null); escanear.mutate({ codigo: creando }) }}
            onCerrar={() => setCreando(null)}
          />
        </Suspense>
      )}
    </div>
  )
}
