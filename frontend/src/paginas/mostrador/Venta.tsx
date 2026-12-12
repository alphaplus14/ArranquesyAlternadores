import Icono from '../../componentes/Icono'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom'
import { RUTA_CARTERA, rutaInicio } from '../../rutas'
import { AxiosError } from 'axios'
import { api, mensajeError } from '../../api/cliente'
import { NOMBRE_CALIDAD, type Calidad, type MetodoCaptura, type OpcionReferenciaVenta, type PagoVentaNuevo, type Pagina, type RespuestaEscaneo, type Venta as TVenta, type VentaAbierta, type VentaItem } from '../../api/tipos'
import { useAviso } from '../../componentes/Avisos'
import { useAuth } from '../../auth/AuthProvider'
import CampoCantidad from '../../componentes/CampoCantidad'
import Dialogo, { DialogoSeccion } from '../../componentes/Dialogo'
import DialogoElegirReferencia from '../../componentes/mostrador/DialogoElegirReferencia'
import { useScanner } from '../../hooks/useScanner'
import { useAngosta } from '../../hooks/useAngosta'
import { CLAVE_ABIERTAS, esDeDiaAnterior, useVentasAbiertas } from '../../hooks/useVentasAbiertas'
import { formatearFecha, formatearFechaHora } from '../../utilidades/fechas'
import { formatoNumero, pesos } from '../../componentes/numeros'
import type { Borrador, Destino, Duplicada, ReversoPendiente } from './venta/tipos'
import { BORRADOR_CONTADO } from './venta/tipos'
import VentasRecientes, { type VentaReciente } from './venta/VentasRecientes'
import BarraVentasAbiertas from './venta/BarraVentasAbiertas'
import FilaItem from './venta/FilaItem'
import DialogoCerrarVenta from './venta/DialogoCerrarVenta'
import { textoUnidades } from './venta/textoUnidades'
import { BusquedaRespaldo } from './venta/BusquedaRespaldo'
import { DialogoReverso } from './venta/DialogoReverso'
import FilaGrupo from './venta/FilaGrupo'
import { agruparVigentes } from './venta/agrupar'
import { DialogoCredito } from './venta/DialogoCredito'
import { DetalleCreditoSoloValor } from './venta/DetalleCreditoSoloValor'
import { Alerta } from '../../componentes/CentroAlertas'
import { useSeguirUltimo } from './venta/useSeguirUltimo'
import './venta.css'
import './movil.css'


/** vence_el llega como aaaa-mm-dd: es un día del calendario, no se convierte de zona (S-38). */
const fechaCorta = formatearFecha



/** S-40: máximo de unidades por lectura con el código del proveedor (igual que el backend). */
const MAX_CANTIDAD = 50

/** S-154: recuerda si «Recientes» está abierto cuando la pantalla es angosta (por dispositivo; sin almacenamiento, cerrado). */
const CLAVE_RECIENTES = 'ventas_recientes_visible'
function leerRecientesVisible(): boolean {
  try { return localStorage.getItem(CLAVE_RECIENTES) === '1' } catch { return false }
}
function guardarRecientesVisible(visible: boolean) {
  try { localStorage.setItem(CLAVE_RECIENTES, visible ? '1' : '0') } catch { /* solo vale para esta carga */ }
}


/**
 * RF-06 / S-33: agrega a la venta en caché los ítems de una lectura, con los totales del backend.
 * Dos lecturas casi seguidas (p. ej. las de la cola de S-46) pueden responder en otro orden. El
 * backend las atiende de a una (bloquea la venta, igual que los reversos), así que la respuesta con
 * el ítem de id más alto trae el total más nuevo, que ya incluye los anteriores. Una respuesta
 * atrasada agrega su ítem en su lugar (por id), pero no pisa ese total.
 */
function agregarItems(venta: TVenta, nuevos: VentaItem[], totales: RespuestaEscaneo['totales']): TVenta {
  const yaEstan = new Set(venta.items.map((i) => i.id))
  const faltan = nuevos.filter((n) => !yaEstan.has(n.id))
  if (faltan.length === 0) return venta
  const ultimoEnVenta = venta.items.reduce((max, i) => Math.max(max, i.id), 0)
  if (faltan.some((n) => n.id > ultimoEnVenta)) {
    return { ...venta, items: [...venta.items, ...faltan], totales: totales ?? venta.totales }
  }
  return { ...venta, items: [...venta.items, ...faltan].sort((a, b) => a.id - b.id) }
}

/**
 * RF-06: venta de mostrador. Cada escaneo descuenta de inmediato (no al cerrar).
 * RF-12: input siempre enfocado para el lector, y búsqueda manual de respaldo (queda "digitado").
 * RF-07: reversos con motivo obligatorio; nada se borra.
 * S-40: el mostrador escanea a lo largo del día y cierra al final; puede tener varias ventas
 * abiertas (la de contado del día y las de crédito) y cambia entre ellas desde la barra de fichas.
 * S-46: "Nueva venta de contado" no llama al servidor: deja un borrador local y la venta nace con el primer
 * escaneo. Sin ventas abiertas, la pantalla entra en un borrador de contado: se escanea de una vez.
 */
export default function Venta() {
  const qc = useQueryClient()
  const avisos = useAviso()
  const { usuario } = useAuth()
  // RF-18: ?venta=ID abre esa venta (enlace desde la cartera del cliente).
  const [params] = useSearchParams()
  const pedida = Number(params.get('venta')) || null
  const [ventaId, setVentaId] = useState<number | null>(pedida)
  // S-43: el admin no vende. Entra solo con ?venta=ID (enlaces de Cartera) y ve la venta en modo
  // consulta: detalle, totales y reversos con motivo; sin escanear, abrir, cerrar ni editar precios.
  const consulta = usuario?.rol === 'admin'
  const navegar = useNavigate()
  const [respaldo, setRespaldo] = useState(false)
  const [reverso, setReverso] = useState<ReversoPendiente | null>(null)
  // S-154: con menos de 1280 px «Ventas cerradas recientes» se colapsa a un botón «Recientes» (la elección se recuerda
  // en el dispositivo); por debajo de 900 px fluye debajo, sin colapsar.
  const menosDe1280 = useAngosta(1279)
  const menosDe900 = useAngosta(899)
  const colapsable = menosDe1280 && !menosDe900
  const [recientesVisible, setRecientesVisible] = useState(leerRecientesVisible)
  const alternarRecientes = () => setRecientesVisible((a) => { guardarRecientesVisible(!a); return !a })
  const verRecientes = !colapsable || recientesVisible
  // S-152 / S-153: clave de lo que pide confirmación para quitarse en una venta abierta (una sola a la vez).
  const [confirmandoQuitar, setConfirmandoQuitar] = useState<string | null>(null)
  // S-156: la confirmación de «Descartar» vacías (en la tira de ventas abiertas) cuenta como diálogo para el foco.
  const [confirmandoDescartar, setConfirmandoDescartar] = useState(false)
  const [eligiendoCliente, setEligiendoCliente] = useState(false)
  /** RF-14 / S-18: ítem cuyo precio se está editando (solo en una venta a crédito abierta). */
  const [editandoPrecio, setEditandoPrecio] = useState<number | null>(null)
  /** S-31: el código del proveedor está en varias referencias; se espera que quien vende elija. */
  const [eligiendoRef, setEligiendoRef] = useState<{ codigo: string; metodo: MetodoCaptura; cantidad: number; destino: Destino; referencias: OpcionReferenciaVenta[] } | null>(null)
  /** S-40: abrir una venta igual a una ya abierta pregunta antes. */
  const [duplicada, setDuplicada] = useState<Duplicada | null>(null)
  /** S-40: cerrar pide confirmación con el resumen. */
  const [confirmandoCierre, setConfirmandoCierre] = useState(false)
  /** S-41: botón "Cerrar venta"; al volver del modal recibe el foco. */
  const botonCerrarRef = useRef<HTMLButtonElement>(null)
  const focoAlCerrarDialogo = useRef<HTMLElement | null>(null)
  /** S-40: unidades por lectura con el código del proveedor (con una etiqueta siempre es 1). */
  const [cantidad, setCantidad] = useState(1)
  const inputRef = useRef<HTMLInputElement>(null)
  // A 360 px el placeholder largo se corta; el aria-label sigue diciendo qué códigos acepta.
  const angosta = useAngosta()

  /** S-46: borrador de la venta por empezar (ventaId null). Por defecto, de contado. */
  const [borrador, setBorrador] = useState<Borrador>(BORRADOR_CONTADO)
  /** S-46: el mostrador eligió empezar una venta nueva: no se le retoma otra abierta. */
  const [eligioNueva, setEligioNueva] = useState(false)

  // S-40: todas las ventas abiertas (las del usuario; el admin, las de todos). Sin una pedida, se
  // retoma la más antigua CON ítems; sin ninguna, queda el borrador de contado (S-46).
  const abiertas = useVentasAbiertas(!consulta)
  const listaAbiertas = abiertas.data ?? []
  useEffect(() => {
    const retomar = abiertas.data?.find((a) => a.items_count > 0)
    if (ventaId === null && !eligioNueva && retomar) setVentaId(retomar.id)
  }, [abiertas.data, ventaId, eligioNueva])

  const venta = useQuery({
    queryKey: ['venta', ventaId],
    queryFn: async () => (await api.get<TVenta>(`/ventas/${ventaId}`)).data,
    enabled: ventaId !== null,
  })

  const recientes = useQuery({
    queryKey: ['ventas', 'cerradas'],
    queryFn: async () => (await api.get<Pagina<VentaReciente>>('/ventas', { params: { estado: 'cerrada' } })).data,
    enabled: !consulta,
  })

  const enfocarLector = () => setTimeout(() => inputRef.current?.focus({ preventScroll: true }), 0)

  // S-46: empezar una venta nueva no llama al servidor: deja el borrador y enfoca el lector.
  const empezar = useCallback((b: Borrador) => {
    setBorrador(b)
    setEligioNueva(true)
    setVentaId(null)
    setEditandoPrecio(null)
    enfocarLector()
  }, [])

  // S-40: las ventas abiertas propias (el admin ve todas, pero solo pregunta por las suyas).
  const propias = listaAbiertas.filter((a) => a.usuario?.id === usuario?.id)
  const nuevaContado = () => {
    const existente = propias.find((a) => a.forma_pago === 'contado' && a.items_count > 0)
    if (existente) setDuplicada({ existente, abrirOtra: () => empezar(BORRADOR_CONTADO) })
    else empezar(BORRADOR_CONTADO)
  }
  // S-73: la venta a crédito es un registro de solo valor que nace cerrado: no abre escaneo. Aparece
  // de inmediato arriba en "Ventas cerradas recientes" y en la cartera.
  const creditoRegistrado = () => {
    setEligiendoCliente(false)
    qc.invalidateQueries({ queryKey: ['ventas', 'cerradas'] })
    qc.invalidateQueries({ queryKey: ['cartera'] })
    enfocarLector()
  }
  const cambiarA = useCallback((id: number) => {
    setVentaId(id)
    setEligioNueva(false)
    setEditandoPrecio(null)
    enfocarLector()
  }, [])

  /**
   * S-46: mientras el primer escaneo crea la venta (POST /ventas), las lecturas siguientes esperan en
   * cola y luego van a la venta nueva: dos lecturas rápidas nunca crean dos ventas.
   */
  const creandoRef = useRef(false)
  const colaRef = useRef<Array<{ codigo: string; metodo: MetodoCaptura; cantidad: number }>>([])

  // S-31: el código puede ser la etiqueta del local o el del proveedor/fabricante; el backend
  // decide. Con referenciaId se resuelve un código que está en varias referencias. S-40: con
  // cantidad > 1 agrega N unidades del código del proveedor. S-46: con un borrador, la lectura va a
  // POST /ventas y crea la venta con su primer ítem (o nada, si falla).
  const escanear = useMutation({
    mutationFn: async ({ codigo, metodo, referenciaId, cantidad: n, destino }: { codigo: string; metodo: MetodoCaptura; referenciaId?: number; cantidad: number; destino: Destino }) => {
      const lectura = { codigo_barras: codigo, metodo_captura: metodo, referencia_id: referenciaId, cantidad: n }
      if (typeof destino === 'number') return (await api.post<RespuestaEscaneo>(`/ventas/${destino}/escanear`, lectura)).data
      const venta = destino.forma_pago === 'credito'
        ? { forma_pago: 'credito', cliente_id: destino.credito.cliente_id, factura_contapyme: destino.credito.factura_contapyme }
        : { forma_pago: 'contado' }
      return (await api.post<RespuestaEscaneo>('/ventas', { ...venta, ...lectura })).data
    },
    onSuccess: (r, { destino }) => {
      const nuevos = r.items?.length ? r.items : [r.item]
      const porReferencia = r.origen_codigo === 'referencia' ? ' · por referencia' : ''
      const cuales = nuevos.length === 1 ? r.unidad.codigo_barras : `${nuevos.length} unidades`
      const nace = typeof destino === 'number' ? '' : `Venta #${r.venta_id} · `
      avisos.mostrar('ok', `✓ ${nace}${cuales}${porReferencia} · ${r.referencia.codigo_referencia} · ${[r.referencia.proveedor, r.referencia.calidad && NOMBRE_CALIDAD[r.referencia.calidad as Calidad]].filter(Boolean).join(' · ')} — quedan ${r.referencia.existencia} (${r.metodo_captura})`)
      setCantidad(1)
      const clave = ['venta', r.venta_id]
      if (typeof destino !== 'number') {
        // S-46: la venta acaba de nacer y llega completa: queda en caché antes de pasar a ser la
        // activa, así la tabla aparece de una vez, sin pedir GET /ventas/{id} y sin parpadeo.
        if (r.venta) qc.setQueryData(clave, r.venta)
        setVentaId(r.venta_id)
        setEligioNueva(false)
        setBorrador(BORRADOR_CONTADO)
        qc.invalidateQueries({ queryKey: CLAVE_ABIERTAS })
        creandoRef.current = false
        const cola = colaRef.current.splice(0)
        cola.forEach((l) => escanear.mutate({ ...l, destino: r.venta_id }))
      }
      // RF-06: una sola petición por escaneo. Los ítems llegan completos y se agregan a la venta en
      // caché, con los totales nuevos (S-33) que calcula el backend; la ficha de la venta también.
      if (!qc.getQueryData<TVenta>(clave)) {
        qc.invalidateQueries({ queryKey: clave })
        qc.setQueryData<VentaAbierta[]>(CLAVE_ABIERTAS, (lista) => lista?.map((a) => (a.id === r.venta_id
          ? { ...a, items_count: a.items_count + nuevos.length, total: r.totales?.total ?? a.total }
          : a)))
        return
      }
      void qc.cancelQueries({ queryKey: clave })
      const actualizada = qc.setQueryData<TVenta>(clave, (actual) => (actual ? agregarItems(actual, nuevos, r.totales) : actual))
      // La ficha copia la venta ya actualizada: una respuesta atrasada tampoco le pisa el total.
      qc.setQueryData<VentaAbierta[]>(CLAVE_ABIERTAS, (lista) => lista?.map((a) => (a.id === r.venta_id && actualizada
        ? { ...a, items_count: actualizada.items.filter((i) => !i.reverso_id).length, total: actualizada.totales?.total ?? a.total }
        : a)))
    },
    onError: (e, { codigo, metodo, referenciaId, cantidad: n, destino }) => {
      const datos = e instanceof AxiosError ? e.response?.data as { tipo?: string; message?: string; referencias?: OpcionReferenciaVenta[] } | undefined : undefined
      if (datos?.tipo === 'elegir_referencia' && datos.referencias?.length) {
        avisos.limpiar()
        creandoRef.current = false
        setEligiendoRef({ codigo, metodo, cantidad: n, destino, referencias: datos.referencias })
        return
      }
      // S-40: con una etiqueta la cantidad no aplica: se vende esa unidad (1).
      if (n > 1 && datos?.message?.startsWith('Cada etiqueta es una unidad')) {
        setCantidad(1)
        escanear.mutate({ codigo, metodo, referenciaId, cantidad: 1, destino })
        return
      }
      avisos.mostrar('error', mensajeError(e))
      // S-46: con un borrador no hay venta que refrescar (ni que limpiar): el borrador sigue igual y
      // la siguiente lectura en cola intenta crear la venta.
      if (typeof destino === 'number') {
        qc.invalidateQueries({ queryKey: ['venta', destino] })
        qc.invalidateQueries({ queryKey: CLAVE_ABIERTAS })
        return
      }
      const siguiente = colaRef.current.shift()
      creandoRef.current = siguiente !== undefined
      if (siguiente) escanear.mutate({ ...siguiente, destino })
    },
  })

  const cerrar = useMutation({
    // RF-24 (S-48): de contado lleva la forma de pago; a crédito, nada.
    mutationFn: async (pagos?: PagoVentaNuevo[]) => (await api.post<TVenta>(`/ventas/${ventaId}/cerrar`, pagos ? { pagos } : {})).data,
    onSuccess: (v) => {
      qc.setQueryData(['venta', v.id], v)
      qc.invalidateQueries({ queryKey: ['ventas'] })
      setConfirmandoCierre(false)
      avisos.mostrar(
        'ok',
        v.forma_pago === 'credito'
          ? `Venta #${v.id} a crédito cerrada.${v.vence_el ? ` Vence el ${fechaCorta(v.vence_el)}.` : ''} Facture en Contapyme.`
          : `Venta #${v.id} cerrada. Facture en Contapyme.`,
      )
    },
    onError: (e) => { setConfirmandoCierre(false); avisos.mostrar('error', mensajeError(e)) },
  })

  // mutate es estable; el objeto de la mutación cambia en cada render y rehacía leer, onCodigo y el lector.
  const mutarEscaneo = escanear.mutate
  const cantidadRef = useRef(cantidad)
  cantidadRef.current = cantidad
  // S-46: a dónde va la lectura. Una venta abierta en pantalla recibe el ítem; sin venta, el borrador
  // elegido; si se está viendo una venta cerrada, la lectura empieza una venta nueva de contado.
  const destinoActual = useCallback((): Destino => {
    if (ventaId === null) return borrador
    // Mientras carga la venta elegida (p. ej. la que acaba de nacer) la lectura va a ella.
    if (venta.data?.id !== ventaId) return ventaId
    return venta.data.estado === 'abierta' ? ventaId : BORRADOR_CONTADO
  }, [ventaId, borrador, venta.data?.id, venta.data?.estado])
  /** Envía una lectura; si crearía una venta y ya hay una naciendo, espera en la cola. */
  const leer = useCallback((l: { codigo: string; metodo: MetodoCaptura; cantidad: number; referenciaId?: number }, destino: Destino) => {
    if (typeof destino !== 'number') {
      if (creandoRef.current && l.referenciaId === undefined) {
        colaRef.current.push(l)
        return
      }
      creandoRef.current = true
    }
    mutarEscaneo({ ...l, destino })
  }, [mutarEscaneo])
  const onCodigo = useCallback(
    (codigo: string, metodo: MetodoCaptura) => {
      if (inputRef.current) inputRef.current.value = ''
      if (consulta) return
      leer({ codigo, metodo, cantidad: cantidadRef.current }, destinoActual())
    },
    [destinoActual, consulta, leer],
  )
  const scanner = useScanner(onCodigo)

  const v = venta.data
  const abierta = v?.estado === 'abierta'
  const credito = v?.forma_pago === 'credito'
  // S-73: venta a crédito de solo valor: sin escáner ni tabla de ítems; detalle propio.
  const soloValor = !!v?.solo_valor
  // S-18: el precio solo se cambia en crédito abierto y en ítems vigentes. Si la venta se cierra
  // o el ítem se reversa mientras se edita, la edición deja de contar.
  const precioEditable = (i: VentaItem) => !consulta && credito && abierta && !i.reverso_id
  const precioEnEdicion = editandoPrecio !== null && (v?.items.some((i) => i.id === editandoPrecio && precioEditable(i)) ?? false)

  // El input del lector recupera el foco siempre que no haya un diálogo abierto.
  // Editar un precio cuenta como diálogo: el lector no le roba el foco al campo.
  const hayDialogo = respaldo || reverso !== null || eligiendoCliente || precioEnEdicion || eligiendoRef !== null || duplicada !== null || confirmandoCierre || confirmandoQuitar !== null || confirmandoDescartar
  useEffect(() => {
    if (hayDialogo) return
    // S-41: si un diálogo pidió devolver el foco a su botón (p. ej. "Volver" del cierre), va ahí.
    const destino = focoAlCerrarDialogo.current
    focoAlCerrarDialogo.current = null
    if (destino?.isConnected && !(destino as HTMLButtonElement).disabled) destino.focus()
    else inputRef.current?.focus({ preventScroll: true })
  }, [hayDialogo, ventaId, abierta, escanear.isPending])
  // Al pulsar un botón que abre un diálogo, el blur llega antes que el clic: el timeout debe leer
  // si hay diálogo cuando corre, no cuando se pintó el input, o le roba el foco al diálogo.
  const hayDialogoRef = useRef(hayDialogo)
  hayDialogoRef.current = hayDialogo
  const reenfocar = () => setTimeout(() => {
    // El stepper de cantidad y la barra de ventas también se usan con teclado: no se les roba el foco.
    const activo = document.activeElement
    if (activo?.closest('.campo-cantidad, .ventas-abiertas')) return
    if (!hayDialogoRef.current) inputRef.current?.focus({ preventScroll: true })
  }, 0)

  const vigentes = useMemo(() => v?.items.filter((i) => !i.reverso_id) ?? [], [v?.items])
  // Solo cierra la edición de ese ítem: si ya se abrió la de otro, la deja abierta.
  const dejarDeEditar = useCallback((id: number) => setEditandoPrecio((actual) => (actual === id ? null : actual)), [])
  // S-40: callbacks estables para que, con 200 ítems, un escaneo solo pinte la fila nueva (React.memo).
  const cancelarQuitar = useCallback((clave: string) => setConfirmandoQuitar((a) => (a === clave ? null : a)), [])
  // S-153: una o varias unidades de la misma venta abierta, todas o ninguna (un reverso de corrección por unidad, S-152).
  const quitar = useMutation({
    mutationFn: async (ids: number[]) =>
      (await api.post<TVenta>(`/ventas/${v?.id}/quitar-items`, { venta_item_ids: ids })).data,
    onSuccess: (nueva, ids) => {
      qc.setQueryData(['venta', nueva.id], nueva)
      qc.invalidateQueries({ queryKey: ['venta', nueva.id] })
      qc.invalidateQueries({ queryKey: CLAVE_ABIERTAS })
      qc.invalidateQueries({ queryKey: ['inventario'] })
      qc.invalidateQueries({ queryKey: ['referencias'] })
      setConfirmandoQuitar(null)
      avisos.mostrar('ok', ids.length === 1 ? 'Ítem quitado' : `${ids.length} ítems quitados`)
    },
    onError: (e) => { setConfirmandoQuitar(null); avisos.mostrar('error', mensajeError(e)) },
  })
  const quitarItems = quitar.mutate
  // S-153: filas agrupadas (referencia + precio) y resalte de la que acaba de recibir un escaneo.
  const grupos = useMemo(() => agruparVigentes(v?.items ?? []), [v?.items])
  const maxVigente = vigentes.reduce((m, i) => Math.max(m, i.id), 0)
  const previo = useRef<{ venta: number | null; max: number }>({ venta: null, max: 0 })
  const [resalte, setResalte] = useState({ id: 0, tick: 0 })
  useEffect(() => {
    if (!v) return
    if (previo.current.venta !== v.id) { previo.current = { venta: v.id, max: maxVigente }; setResalte({ id: 0, tick: 0 }); return }
    if (maxVigente > previo.current.max) setResalte((r) => ({ id: maxVigente, tick: r.tick + 1 }))
    previo.current.max = maxVigente
  }, [v, maxVigente])
  const seguir = useSeguirUltimo(v?.id ?? null, resalte.tick)
  const pedirReverso = useCallback((item: VentaItem, tipo: ReversoPendiente['tipo']) => setReverso({ item, tipo }), [])
  const precioGuardado = useCallback((nueva: TVenta, item: VentaItem, precio: number) => {
    qc.setQueryData(['venta', nueva.id], nueva)
    dejarDeEditar(item.id)
    avisos.mostrar('ok', `Precio de ${item.unidad.codigo_barras} cambiado a $${formatoNumero(precio)}.`)
  }, [qc, dejarDeEditar, avisos])

  // S-41 / S-46: el aviso de venta vieja solo cuando tiene ítems vigentes (una vacía no apura nada).
  const vieja = abierta && v ? esDeDiaAnterior(v) && vigentes.length > 0 : false
  // S-46: una venta descartada (sin ítems vigentes) no se retoma: el mostrador vuelve al borrador, sin avisos.
  const descartada = v?.estado === 'descartada'
  useEffect(() => {
    if (!consulta && descartada && pedida === null) {
      setVentaId(null)
      qc.invalidateQueries({ queryKey: CLAVE_ABIERTAS })
    }
  }, [consulta, descartada, pedida, qc])
  /** S-46: el mostrador está en un borrador (la venta aún no existe). */
  const enBorrador = !consulta && ventaId === null

  // S-43: sin una venta pedida el admin no tiene nada que hacer aquí: va a su inicio (Cartera).
  if (consulta && pedida === null) return <Navigate to={rutaInicio('admin')} replace />
  // "Volver" regresa al origen (la cartera del cliente); si se entró directo, a Cartera.
  const volver = () => { if (window.history.state?.idx > 0) navegar(-1); else navegar(RUTA_CARTERA) }

  return (
    <div className="pagina-venta">
      <div className="pagina-encabezado">
        <h1>{consulta ? 'Consulta de venta' : 'Venta de mostrador'}</h1>
        {consulta
          ? (
            <p className="aviso-consulta" role="note">
              Modo consulta (administrador): puede revisar la venta y reversarla con motivo; no se escanea, cierra ni cambia precios.
              {' '}<Link to={RUTA_CARTERA} onClick={(e) => { e.preventDefault(); volver() }}>Volver</Link>
            </p>
          )
          : <p>Cada lectura descuenta la unidad al momento. Puede escanear durante el día y cerrar al final. La venta no se borra: se reversa.</p>}
      </div>
      <div className={consulta ? 'venta venta-consulta' : verRecientes ? 'venta' : 'venta venta-sin-recientes'}>
      <section className="panel">
        <div className="fila-titulo">
          <div className="venta-titulo">
            <h2>{v ? `Venta #${v.id}` : enBorrador ? 'Nueva venta' : 'Sin venta'}</h2>
            {v && <p className="venta-subtitulo">{v.estado} · {credito ? 'Crédito' : 'Contado'} · {formatearFecha(v.created_at)}</p>}
            {enBorrador && <p className="venta-subtitulo">{borrador.forma_pago === 'credito' ? 'Crédito' : 'Contado'} · se crea con el primer escaneo</p>}
          </div>
          <div className="acciones">
            {!consulta && (
              <>
                {/* Jerarquía: contado (primario), crédito (secundario) y búsqueda sin escáner (discreto). Misma acción de siempre. */}
                <button type="button" className="primario boton-44 boton-con-icono boton-nueva-venta" onClick={nuevaContado}><Icono nombre="mas" /><span>Nueva venta de contado</span></button>
                <button type="button" className="secundario boton-44 boton-con-icono boton-nueva-venta" onClick={() => setEligiendoCliente(true)}><Icono nombre="billetera" /><span>Nueva venta a crédito</span></button>
                {abierta && <button type="button" className="secundario boton-44 boton-con-icono boton-nueva-venta boton-discreto" onClick={() => setRespaldo(true)}><Icono nombre="buscar" /><span>Buscar sin escáner</span></button>}
                {colapsable && <button type="button" className="secundario boton-44 boton-nueva-venta boton-discreto" aria-expanded={recientesVisible} aria-controls="ventas-recientes" onClick={alternarRecientes}>Recientes</button>}
              </>
            )}
            {v && !abierta && vigentes.length > 0 && (
              <button type="button" className="peligro boton-44" onClick={() => setReverso({ tipo: 'anulacion' })}>Anular venta completa</button>
            )}
            {v && soloValor && !v.anulada && (
              <button type="button" className="peligro boton-44" onClick={() => setReverso({ tipo: 'anulacion' })}>Anular</button>
            )}
          </div>
        </div>

        {!consulta && listaAbiertas.length > 0 && (
          <BarraVentasAbiertas
            ventas={listaAbiertas}
            activa={ventaId === null ? null : (v?.id ?? null)}
            borrador={enBorrador ? borrador : null}
            conUsuario={usuario?.rol === 'admin'}
            onElegir={cambiarA}
            onConfirmandoDescartar={setConfirmandoDescartar}
          />
        )}

        {vieja && v && (
          <Alerta tono="atencion">
            Esta venta se abrió el {formatearFecha(v.created_at)} y sigue abierta. Ciérrala cuando termines de descargar
            {credito ? '; el vencimiento se cuenta desde el cierre.' : '.'}
          </Alerta>
        )}

        {enBorrador && borrador.forma_pago === 'credito' && (
          <p className="venta-credito">
            Cliente: <strong>{borrador.credito.cliente.nombre}</strong>
            {borrador.credito.cliente.documento && <> · {borrador.credito.cliente.documento}</>}
            {borrador.credito.factura_contapyme && <> · Factura Contapyme {borrador.credito.factura_contapyme}</>}
          </p>
        )}

        {v && descartada && (
          <p className="venta-credito">Descartada el {formatearFecha(v.descartada_at ?? v.created_at)} (no tenía ítems vigentes).</p>
        )}

        {v && soloValor && <DetalleCreditoSoloValor venta={v} />}

        {v && credito && !soloValor && (
          <p className="venta-credito">
            Cliente: <strong>{v.cliente?.nombre ?? '—'}</strong>
            {v.cliente?.documento && <> · {v.cliente.documento}</>}
            {v.factura_contapyme && <> · Factura Contapyme {v.factura_contapyme}</>}
            {v.estado === 'cerrada' && v.vence_el && <> · <strong>Vence el {fechaCorta(v.vence_el)}</strong></>}
          </p>
        )}

        {!consulta && !soloValor && (
        <div className="lector-con-cantidad venta-lector">
          <div className="lector-campo">
            <input
              ref={inputRef}
              className="escaner"
              placeholder={abierta ? (angosta ? 'Escanee o digite el código' : 'Escanee la etiqueta o el código del proveedor') : (angosta ? 'Escanee para empezar' : 'Escanee para empezar la venta')}
              aria-label="Etiqueta del local o código del proveedor"
              onKeyDown={scanner.onKeyDown}
              onPaste={scanner.onPaste}
              onBlur={reenfocar}
              autoComplete="off"
            />
          </div>
          <div className="venta-cantidad">
            <CampoCantidad
              id="venta-cantidad"
              etiqueta="Cantidad"
              valor={cantidad}
              max={MAX_CANTIDAD}
              onCambio={setCantidad}
              compacto
              ayuda="Con el código del proveedor. Cada etiqueta es una unidad."
            />
          </div>
        </div>
        )}
        {consulta && venta.isError && <p className="aviso error" role="alert">{mensajeError(venta.error)}</p>}
        {enBorrador && <p className="venta-borrador vacio">Escanee el primer producto: la venta se crea con él.</p>}
        {v && !soloValor && (
          <div className="venta-cuerpo">
            {/* La tabla se desplaza por dentro: la página nunca se desborda. */}
            <div className="tabla-venta-scroll" ref={seguir.caja} onScroll={seguir.onScroll}>
            <table className={abierta ? 'tabla-apilable tabla-venta tabla-venta-grupos' : 'tabla-apilable tabla-venta'}>
              {abierta && <colgroup><col className="col-codigo" /><col className="col-ref" /><col className="col-cant" /><col className="col-precio" /><col className="col-sub" /><col className="col-acc" /></colgroup>}
              <thead>
                {abierta
                  ? <tr><th>Código</th><th>Referencia</th><th className="col-centro" title="Cantidad">Cant.</th><th className="col-numero" title="Precio unitario con IVA incluido">Precio unit.<small>IVA incl.</small></th><th className="col-numero">Subtotal</th><th><span className="solo-lector">Acciones</span></th></tr>
                  : <tr><th>Código</th><th>Referencia</th><th className="col-numero" title="Precio con IVA incluido">Precio (IVA incl.)</th><th><span className="solo-lector">Acciones</span></th></tr>}
              </thead>
              <tbody>
                {abierta ? grupos.map((g) => (
                  <FilaGrupo
                    key={g.clave}
                    grupo={g}
                    ventaId={v.id}
                    editable={precioEditable}
                    editandoPrecio={editandoPrecio}
                    onEditar={setEditandoPrecio}
                    onTerminar={dejarDeEditar}
                    onGuardado={precioGuardado}
                    confirmando={confirmandoQuitar?.startsWith(`${g.clave}#`) ? confirmandoQuitar : null}
                    quitando={quitar.isPending}
                    onPedir={setConfirmandoQuitar}
                    onCancelar={cancelarQuitar}
                    onQuitar={quitarItems}
                    resaltar={g.items.some((i) => i.id === resalte.id)}
                    tick={resalte.tick}
                  />
                )) : v.items.map((i) => (
                  <FilaItem
                    key={i.id}
                    item={i}
                    ventaId={v.id}
                    editable={precioEditable(i)}
                    editando={editandoPrecio === i.id}
                    onEditar={setEditandoPrecio}
                    onTerminar={dejarDeEditar}
                    onGuardado={precioGuardado}
                    onReverso={pedirReverso}
                  />
                ))}
                {(abierta ? grupos.length === 0 : v.items.length === 0) && <tr><td colSpan={abierta ? 6 : 4} className="vacio">Sin ítems todavía.</td></tr>}
              </tbody>
            </table>
            </div>

            {/* S-41: barra delgada con ítems y total; el desglose base / IVA va en el modal de cierre. */}
            <div className="barra-total" aria-live="polite">
              <span>{textoUnidades(vigentes)} · Total <strong>{pesos(v.totales?.total ?? 0)}</strong> (IVA incl.)</span>
              {abierta && !consulta && (
                <button
                  ref={botonCerrarRef}
                  type="button"
                  className="primario boton-44"
                  onClick={() => setConfirmandoCierre(true)}
                  disabled={cerrar.isPending || vigentes.length === 0}
                  title={vigentes.length === 0 ? 'La venta no tiene ítems' : undefined}
                >Cerrar venta</button>
              )}
            </div>
          </div>
        )}

        {v && v.reversos.length > 0 && (
          <div className="venta-reversos">
            <h3>Reversos</h3>
            <ul className="reversos">
              {v.reversos.map((r) => (
                <li key={r.id}>
                  {soloValor
                    ? <><strong>anulación</strong> por {pesos(r.valor ?? 0)}</>
                    : <><strong>{r.tipo}</strong> de {r.venta_item_ids.length} ítem(s)</>}
                  {' '}· {r.usuario.name} · {formatearFechaHora(r.created_at)} — “{r.motivo}”
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      {!consulta && verRecientes && <VentasRecientes ventas={recientes.data?.data} total={recientes.data?.total} onElegir={setVentaId} />}
      </div>

      {respaldo && (
        <BusquedaRespaldo
          onElegir={(codigo) => {
            setRespaldo(false)
            leer({ codigo, metodo: 'digitado', cantidad: 1 }, destinoActual())
          }}
          onCerrar={() => setRespaldo(false)}
        />
      )}

      {eligiendoRef && (
        <DialogoElegirReferencia
          codigo={eligiendoRef.codigo}
          referencias={eligiendoRef.referencias}
          onElegir={(referenciaId) => {
            const { codigo, metodo, cantidad: n, destino } = eligiendoRef
            setEligiendoRef(null)
            leer({ codigo, metodo, referenciaId, cantidad: n }, destino)
          }}
          onCerrar={() => { setEligiendoRef(null); colaRef.current = [] }}
        />
      )}

      {eligiendoCliente && (
        <DialogoCredito
          onRegistrada={creditoRegistrado}
          onCerrar={() => setEligiendoCliente(false)}
        />
      )}

      {duplicada && (
        <Dialogo
          titulo={duplicada.existente.forma_pago === 'credito' ? 'Ya hay una venta a crédito abierta de este cliente' : 'Ya tiene una venta de contado abierta'}
          variante="confirmar"
          confirmarSalida={false}
          onCerrar={() => setDuplicada(null)}
          pie={(
            <>
              <button type="button" className="secundario boton-44" onClick={() => { const otra = duplicada.abrirOtra; setDuplicada(null); otra() }}>Empezar otra</button>
              <button type="button" className="primario boton-44" autoFocus onClick={() => { cambiarA(duplicada.existente.id); setDuplicada(null) }}>Continuar con esa</button>
            </>
          )}
        >
          <DialogoSeccion>
            <p>
              {duplicada.existente.forma_pago === 'credito' ? `${duplicada.existente.cliente?.nombre ?? 'El cliente'} ya tiene` : 'Ya tiene'} una venta {duplicada.existente.forma_pago === 'credito' ? 'a crédito' : 'de contado'} abierta
              {' '}(#{duplicada.existente.id}, {duplicada.existente.items_count} {duplicada.existente.items_count === 1 ? 'ítem' : 'ítems'}, {pesos(duplicada.existente.total)}). ¿Continuar con ella o empezar otra?
            </p>
          </DialogoSeccion>
        </Dialogo>
      )}

      {confirmandoCierre && v && (
        <DialogoCerrarVenta
          venta={v}
          vieja={esDeDiaAnterior(v)}
          onVentaActualizada={(nueva) => qc.setQueryData(['venta', nueva.id], nueva)}
          pendiente={cerrar.isPending}
          onCerrarVenta={(pagos) => cerrar.mutate(pagos)}
          onSeguir={() => { focoAlCerrarDialogo.current = botonCerrarRef.current; setConfirmandoCierre(false) }}
        />
      )}

      {reverso && v && (
        <DialogoReverso
          ventaId={v.id}
          contadoCerrada={v.forma_pago === 'contado' && v.estado === 'cerrada'}
          pendiente={reverso}
          onListo={(nueva) => {
            qc.setQueryData(['venta', nueva.id], nueva)
            qc.invalidateQueries({ queryKey: CLAVE_ABIERTAS })
            setReverso(null)
            avisos.mostrar('ok', 'Reverso registrado; la unidad volvió al inventario.')
          }}
          onCerrar={() => setReverso(null)}
        />
      )}
    </div>
  )
}
