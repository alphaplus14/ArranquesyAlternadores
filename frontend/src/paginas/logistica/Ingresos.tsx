import { useCallback, useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { guardarVolver } from '../contable/cartera'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AxiosError } from 'axios'
import { api, erroresCampo, mensajeError } from '../../api/cliente'
import { useAvisoTexto } from '../../componentes/Avisos'
import Dialogo, { DialogoSeccion } from '../../componentes/Dialogo'
import type { FormaPago, Ingreso, Pagina, TipoIngreso } from '../../api/tipos'
import { sumarDias } from '../../componentes/fechas'
import { formatearFecha, formatearFechaHora } from '../../utilidades/fechas'
import { hoyEnBogota } from '../../utilidades/periodos'
import ControlSegmentado, { type OpcionSegmento } from '../../componentes/ControlSegmentado'
import SelectorProveedor from '../../componentes/SelectorProveedor'
import { useFiltrosUrl } from '../../hooks/useFiltrosUrl'
import { useFilasPorPagina } from '../../preferencias/preferencias'
import BarraFiltros, { CampoFiltro, VacioFiltros } from '../../componentes/BarraFiltros'
import { useProveedores } from '../../hooks/useCatalogos'
import Paginacion from '../../componentes/Paginacion'
import Icono from '../../componentes/Icono'
import { TituloOculto } from '../../componentes/TituloOculto'
import ErrorCarga from '../../componentes/ErrorCarga'
import InsigniaEstado from '../../componentes/InsigniaEstado'
import BotonFila from '../../componentes/BotonFila'
import BotonCancelar from '../../componentes/BotonCancelar'

interface FilaIngreso {
  id: number
  tipo: TipoIngreso
  numero_documento: string
  fecha: string
  /** S-125: cuándo se creó el documento (instante ISO en UTC). */
  created_at?: string
  estado: string
  /** S-169: documento de solo valor de la carga de la cartera (sin líneas ni inventario). */
  saldo_inicial?: boolean
  unidades: string | null
  proveedor: { nombre: string; asesor?: string | null }
  usuario: { name: string }
  /** RF-28: el ingreso confirmado tiene correcciones. */
  corregido?: boolean
  correcciones_count?: number
}

const TIPO: Record<TipoIngreso, string> = { remision: 'Remisión', factura: 'Factura' }

/** id del ingreso que ya tiene ese documento confirmado, si el backend lo rechazó por eso. */
function ingresoExistente(error: unknown): number | null {
  if (!(error instanceof AxiosError)) return null
  const datos = error.response?.data as { motivo?: string; ingreso_id?: number } | undefined
  return datos?.motivo === 'documento_confirmado' && datos.ingreso_id ? datos.ingreso_id : null
}

/**
 * RF-04 / RF-05: remisiones y facturas se crean a mano (tipo, proveedor, número y fecha) y los
 * ítems se escanean en el detalle (RF-20). Un documento repetido en borrador se reabre.
 * RF-16: contado o crédito; a crédito el vencimiento se prellena con el plazo del proveedor y se
 * corrige con el que trae el documento. El backend valida.
 */
export default function Ingresos() {
  const qc = useQueryClient()
  const [creando, setCreando] = useState(false)
  const botonNuevo = useRef<HTMLButtonElement>(null)
  const cerrar = useCallback(() => {
    setCreando(false)
    // Al cerrar, el foco vuelve al botón que abrió la modal.
    requestAnimationFrame(() => botonNuevo.current?.focus())
  }, [])

  // S-91: filtros y página en la URL (?q=&mes=&corregidos=1&desde=&hasta=&proveedor=&estado=&tipo=&orden=&page=), con
  // los valores por defecto omitidos, para volver de un documento sin perder el estado. Todo filtra
  // en el servidor; cambiar un filtro vuelve a la página 1.
  const { filtros: f, fijar, pagina, irA, activos, limpiar } = useFiltrosUrl(
    { q: '', mes: '', borradores: '', corregidos: '', desde: '', hasta: '', proveedor: '', estado: '', tipo: '', orden: '' }, '', 'page',
  )
  // S-91: período "Por mes" (select Mes) o "Personalizada" (Desde/Hasta). Con fechas en la URL abre
  // solo en Personalizada; mes y fechas no conviven: elegir uno limpia el otro.
  // S-124: «Regresar» de un documento vuelve aquí con estos filtros y esta página aunque se haya entrado directo.
  const ubicacion = useLocation()
  useEffect(() => { guardarVolver('/logistica/ingresos', `${ubicacion.pathname}${ubicacion.search}`) }, [ubicacion.pathname, ubicacion.search])
  const [personalAbierta, setPersonalAbierta] = useState(() => f.desde !== '' || f.hasta !== '')
  const personalizada = personalAbierta || f.desde !== '' || f.hasta !== ''
  const rangoMalo = f.desde !== '' && f.hasta !== '' && f.hasta < f.desde
  const cambiarModo = (modo: ModoPeriodo) => {
    if (modo === 'personalizada') { setPersonalAbierta(true); fijar({ mes: '' }) } else { setPersonalAbierta(false); fijar({ desde: '', hasta: '' }) }
  }
  // El período cuenta una sola vez (Desde y Hasta son un filtro).
  // El orden no filtra (no cuenta como filtro activo); ?borradores=1 es un enlace viejo = estado Borrador.
  const estadoActual = f.estado || (f.borradores === '1' ? 'borrador' : '')
  useEffect(() => {
    if (f.borradores === '1') fijar({ borradores: '', estado: f.estado || 'borrador' }, { conservarPagina: true })
  }, [f.borradores, f.estado, fijar])
  /** S-125: fecha del documento (por defecto), de creación o de última edición; un valor desconocido en la URL vale «fecha». */
  const ordenActual: 'fecha' | 'creados' | 'editados' = f.orden === 'editados' ? 'editados' : f.orden === 'creados' ? 'creados' : 'fecha'
  const activosBarra = activos - (f.desde !== '' && f.hasta !== '' ? 1 : 0) - (f.orden !== '' ? 1 : 0) - (f.borradores === '1' && f.estado !== '' ? 1 : 0)
  const porPagina = useFilasPorPagina(25) // S-70
  const filtrosServidor = {
    q: f.q || undefined,
    corregidos: f.corregidos ? 1 : undefined,
    proveedor_id: f.proveedor || undefined,
    estado: estadoActual || undefined,
    tipo: f.tipo || undefined,
  }
  const paramsEscritos = {
    ...filtrosServidor,
    orden: ordenActual === 'fecha' ? undefined : ordenActual, // por defecto, por fecha del documento

    mes: f.mes || undefined,
    desde: f.mes ? undefined : f.desde || undefined,
    hasta: f.mes ? undefined : f.hasta || undefined,
  }
  // Con Hasta anterior a Desde no se consulta: la tabla se queda con la última consulta válida.
  // Si se entra con el rango ya invertido, la última válida es la misma consulta sin fechas.
  const ultimosValidos = useRef(rangoMalo ? { ...paramsEscritos, desde: undefined, hasta: undefined } : paramsEscritos)
  if (!rangoMalo) ultimosValidos.current = paramsEscritos
  const params = rangoMalo ? ultimosValidos.current : paramsEscritos
  const forma = JSON.stringify(['ingresos', params, porPagina])
  const lista = useQuery({
    queryKey: ['ingresos', params, porPagina, pagina],
    queryFn: async () => (await api.get<Pagina<FilaIngreso>>('/ingresos', { params: { ...params, page: pagina, por_pagina: porPagina } })).data,
    // Solo entre páginas de la misma consulta: con otros filtros se muestra "Cargando…", no filas ajenas.
    placeholderData: (previo, anterior) => (JSON.stringify(anterior?.queryKey.slice(0, 3)) === forma ? previo : undefined),
  })
  const meses = useQuery({
    queryKey: ['ingresos-meses', filtrosServidor],
    queryFn: async () => (await api.get<{ data: MesConCompras[] }>('/ingresos/meses', { params: filtrosServidor })).data.data,
    placeholderData: (previo) => previo,
  })
  // Si el mes elegido deja de tener documentos (p. ej. con otro filtro), vuelve a "Todos los meses".
  useEffect(() => {
    if (f.mes && meses.data && !meses.isPlaceholderData && !meses.data.some((m) => m.mes === f.mes)) fijar({ mes: '' })
  }, [f.mes, meses.data, meses.isPlaceholderData, fijar])

  const resultado = lista.data
  const filas = resultado?.data ?? []
  const limpiarTodo = () => { setPersonalAbierta(false); limpiar() }
  const precargar = (id: number) => {
    const clave = String(id)
    void qc.prefetchQuery({
      queryKey: ['ingreso', clave],
      queryFn: async () => (await api.get<Ingreso>(`/ingresos/${clave}`)).data,
    })
  }

  return (
    <div className="pila pagina-tabla-fija pagina-compras">
      <TituloOculto>Compras</TituloOculto>
      <section className="tarjeta-pagina tarjeta-tabla">
        <div className="fila-titulo">
          <div className="fila-titulo-inicio titulo-con-medida rojo">
            <span className="medida-icono rojo" aria-hidden><Icono nombre="ingreso" /></span>
            <h2>Documentos</h2>
          </div>
          <button ref={botonNuevo} type="button" className="primario" onClick={() => setCreando(true)}>Nuevo ingreso</button>
        </div>
        <BarraFiltros
          // S-87: factura, proveedor o NIT; con menos de 2 caracteres no se envía y la tabla conserva lo anterior.
          busqueda={{ valor: f.q, onCambio: (v) => { if (v === '' || v.length >= 2) fijar({ q: v.slice(0, 60) }) }, placeholder: 'Factura o proveedor', etiqueta: 'Buscar compras' }}
          activos={activosBarra}
          onLimpiar={limpiarTodo}
          clase="barra-compras"
        >
          <div className="barra-filtros-campo">
            <span className="etiqueta-campo" aria-hidden>Proveedor</span>
            <SelectorProveedor className="filtro" aria-label="Proveedor" value={f.proveedor} onChange={(v) => fijar({ proveedor: v })} opcionTodos="Todos" />
          </div>
          <CampoFiltro etiqueta="Estado">
            <select value={estadoActual} onChange={(e) => fijar({ estado: e.target.value, borradores: '' })}>
              <option value="">Todos</option>
              <option value="borrador">Borrador</option>
              <option value="confirmado">Confirmado</option>
            </select>
          </CampoFiltro>
          <CampoFiltro etiqueta="Tipo">
            <select value={f.tipo} onChange={(e) => fijar({ tipo: e.target.value })}>
              <option value="">Todos</option>
              <option value="factura">Factura</option>
              <option value="remision">Remisión</option>
            </select>
          </CampoFiltro>
          <CampoFiltro etiqueta="Orden">
            <select value={ordenActual} onChange={(e) => fijar({ orden: e.target.value === 'fecha' ? '' : e.target.value })}>
              <option value="fecha">Fecha del documento</option>
              <option value="creados">Fecha de creación</option>
              <option value="editados">Más recientemente editados</option>
            </select>
          </CampoFiltro>
          {/* Corte de fila: arriba buscar y filtrar; abajo el período y «Solo corregidas». */}
          <span className="barra-corte" aria-hidden />
          <CampoFiltro etiqueta="Mes">
            <select className="filtro-mes" disabled={personalizada} value={personalizada ? '' : f.mes} onChange={(e) => fijar({ mes: e.target.value, desde: '', hasta: '' })}>
              <option value="">Todos los meses</option>
              {f.mes && !meses.data?.some((m) => m.mes === f.mes) && <option value={f.mes}>{nombreMes(f.mes)}</option>}
              {(meses.data ?? []).map((m) => <option key={m.mes} value={m.mes}>{nombreMes(m.mes)} · {m.total.toLocaleString('es-CO')}</option>)}
            </select>
          </CampoFiltro>
          <ControlSegmentado<ModoPeriodo>
            id="compras-periodo"
            etiqueta="Período"
            clase="filtro-periodo"
            valor={personalizada ? 'personalizada' : 'mes'}
            onCambio={cambiarModo}
            opciones={[{ valor: 'mes', texto: 'Por mes' }, { valor: 'personalizada', texto: 'Personalizada' }]}
          />
          {personalizada && (
            <>
              <CampoFiltro etiqueta="Desde">
                <input type="date" value={f.desde} onChange={(e) => fijar({ desde: e.target.value, mes: '' })} />
              </CampoFiltro>
              <label className="barra-filtros-campo">
                <span className="etiqueta-campo">Hasta</span>
                <input
                  type="date"
                  value={f.hasta}
                  aria-invalid={rangoMalo}
                  aria-describedby={rangoMalo ? 'compras-hasta-error' : undefined}
                  onChange={(e) => fijar({ hasta: e.target.value, mes: '' })}
                />
                {rangoMalo && <small id="compras-hasta-error" className="ayuda error" role="alert">No puede ser antes de Desde.</small>}
              </label>
            </>
          )}
          <button
            type="button"
            className={f.corregidos === '1' ? 'chip-cuenta chip-filtro activa' : 'chip-cuenta chip-filtro'}
            aria-pressed={f.corregidos === '1'}
            onClick={() => fijar({ corregidos: f.corregidos === '1' ? '' : '1' })}
          >
            {f.corregidos === '1' && <span className="chip-check" aria-hidden>✓</span>}
            Solo corregidas
          </button>
        </BarraFiltros>
        {!resultado && lista.isError ? (
          <ErrorCarga texto={mensajeError(lista.error)} onReintentar={() => void lista.refetch()} />
        ) : !resultado ? (
          <div className="cargando">Cargando…</div>
        ) : filas.length === 0 ? (
          <p className="vacio vacio-recuadro"><VacioFiltros hayFiltros={activosBarra > 0} sinFiltros="Aún no hay compras." onLimpiar={limpiarTodo} /></p>
        ) : (
        <div role="region" aria-label="Compras (desplazable)" tabIndex={0} className="tabla-desplazable tabla-viva llena tabla-compras-caja" aria-busy={lista.isFetching}>
        <table className="tabla-compras">
          {/* Columnas de ancho fijo y simétricas (desde 769 px; ver .tabla-compras en index.css). */}
          <colgroup>
            <col className="c-fecha" /><col className="c-creado" /><col className="c-tipo" /><col className="c-documento" /><col className="c-proveedor" />
            <col className="c-unidades" /><col className="c-estado" /><col className="c-usuario" /><col className="c-accion" />
          </colgroup>
          <thead><tr><th className="col-fecha">Fecha</th><th className="col-creado">Creado</th><th className="col-tipo">Tipo</th><th className="col-documento">Documento</th><th className="col-proveedor">Proveedor</th><th className="col-unidades">Unidades</th><th className="col-estado">Estado</th><th className="col-usuario">Usuario</th><th className="boton-fila-columna col-acciones">Acciones</th></tr></thead>
          <tbody>
            {filas.map((i) => (
              <tr key={i.id}>
                <td className="col-fecha">{formatearFecha(i.fecha.slice(0, 10))}</td>
                <td className="col-creado" title={`Creado el ${formatearFechaHora(i.created_at)} (hora de Colombia)`}>{formatearFecha(i.created_at)}</td>
                <td className="col-tipo">{i.saldo_inicial ? <InsigniaEstado variante="lejana">Saldo inicial</InsigniaEstado> : (TIPO[i.tipo] ?? i.tipo)}</td>
                <td className="col-documento">
                  <span className="celda-documento">
                    <span className="celda-recorte" title={i.numero_documento}>{i.numero_documento}</span>
                    {i.corregido && <span className="chip corregida" title={`${i.correcciones_count ?? 1} corrección(es) auditada(s)`}>Corregida</span>}
                  </span>
                </td>
                <td className="col-proveedor" title={i.proveedor.asesor ? `${i.proveedor.nombre} · Asesor: ${i.proveedor.asesor}` : i.proveedor.nombre}>
                  <span className="celda-nombre">{i.proveedor.nombre}</span>
                  {i.proveedor.asesor && <small className="asesor celda-recorte">Asesor: {i.proveedor.asesor}</small>}
                </td>
                {i.saldo_inicial
                  ? <td className="col-unidades cero" data-etiqueta="Unidades" title="Saldo inicial: sin líneas ni unidades">—</td>
                  : <td className={Number(i.unidades ?? 0) === 0 ? 'col-unidades cero' : 'col-unidades'} data-etiqueta="Unidades">{i.unidades ?? 0}</td>}
                <td className="col-estado">
                  <InsigniaEstado variante={i.estado === 'borrador' ? 'por-vencer' : 'al-dia'}>{i.estado === 'borrador' ? 'Borrador' : 'Confirmado'}</InsigniaEstado>
                </td>
                <td className="col-usuario"><span className="celda-recorte" title={i.usuario.name}>{i.usuario.name}</span></td>
                {/* S-69: la compra se abre con un botón, no con el número. */}
                <td className="boton-fila-columna col-acciones">
                  <BotonFila variante="abrir" soloIcono to={`/logistica/ingresos/${i.id}`} descripcion={`Abrir ${TIPO[i.tipo] ?? 'documento'} ${i.numero_documento}`} onMouseEnter={() => precargar(i.id)} onFocus={() => precargar(i.id)} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        </div>
        )}
        <Paginacion pagina={resultado} onCambiar={irA} />
      </section>

      {creando && <DialogoNuevoIngreso onCerrar={cerrar} />}
    </div>
  )
}

interface MesConCompras { mes: string; total: number }
type ModoPeriodo = 'mes' | 'personalizada'

/** '2026-11' → 'Noviembre 2026'. */
function nombreMes(mes: string): string {
  const [a, m] = mes.split('-').map(Number)
  const texto = new Date(a, m - 1, 1).toLocaleDateString('es-CO', { month: 'long', year: 'numeric' }).replace(' de ', ' ')
  return texto.charAt(0).toUpperCase() + texto.slice(1)
}

const TIPOS: OpcionSegmento<TipoIngreso>[] = [{ valor: 'factura', texto: 'Factura' }, { valor: 'remision', texto: 'Remisión' }]
const PAGOS: OpcionSegmento<FormaPago>[] = [{ valor: 'contado', texto: 'Contado' }, { valor: 'credito', texto: 'Crédito' }]

/** Marca visible de campo obligatorio; el lector de pantalla ya lo anuncia por `required`. */
function Obligatorio() {
  return <span className="obligatorio" aria-hidden="true">*</span>
}

/**
 * Modal "Nuevo ingreso": tipo, proveedor, número, fecha, pago y vencimiento. El descuento del
 * documento no se pide aquí (queda en 0): se fija en el detalle con "Cambiar condiciones".
 * Se monta al abrir, así que cada apertura empieza con los valores iniciales.
 * Solo se cierra sola cuando la creación tiene éxito (navega al detalle); con error queda abierta.
 */
function DialogoNuevoIngreso({ onCerrar }: { onCerrar: () => void }) {
  const navegar = useNavigate()
  const proveedores = useProveedores()
  const [form, setForm] = useState({
    tipo: 'factura' as TipoIngreso,
    proveedor_id: '',
    numero_documento: '',
    fecha: hoyEnBogota(), // S-38: el día en Colombia, no el del navegador
    forma_pago: 'credito' as FormaPago, // S-64: casi toda compra es a crédito
  })
  const campoNumero = useRef<HTMLInputElement>(null)
  /** null = sin tocar: se sugiere fecha + plazo del proveedor. */
  const [venceEscrito, setVenceEscrito] = useState<string | null>(null)
  const plazo = proveedores.data?.find((p) => String(p.id) === form.proveedor_id)?.plazo_dias ?? null
  const venceSugerido = plazo !== null && form.fecha ? sumarDias(form.fecha, plazo) : ''
  const venceEl = venceEscrito ?? venceSugerido
  const credito = form.forma_pago === 'credito'
  // Solo evita envíos vacíos; quien valida es el backend.
  const completo = form.proveedor_id !== '' && form.numero_documento.trim() !== '' && form.fecha !== '' && (!credito || venceEl !== '')

  const crear = useMutation({
    mutationFn: async () =>
      (await api.post<Ingreso>('/ingresos', {
        ...form,
        // Sin espacios al inicio ni al final, ni repetidos por dentro; mayúsculas como se digitaron.
        numero_documento: form.numero_documento.trim().replace(/\s+/g, ' '),
        vence_el: credito ? venceEl || null : null,
      })).data,
    onSuccess: (i) => navegar(`/logistica/ingresos/${i.id}`),
  })
  const existente = crear.isError ? ingresoExistente(crear.error) : null
  const errores = crear.isError ? erroresCampo(crear.error) : {}
  useAvisoTexto(
    crear.isError ? mensajeError(crear.error) : null,
    'error',
    existente ? { to: `/logistica/ingresos/${existente}`, texto: `Ver el ingreso #${existente}` } : null,
  )

  return (
    <Dialogo
      titulo="Nuevo ingreso"
      descripcion={<p className="nota-obligatorio">Los campos con <span className="obligatorio">*</span> son obligatorios.</p>}
      variante="ingreso"
      onCerrar={onCerrar}
      pendiente={crear.isPending}
      onEnviar={() => crear.mutate()}
      pie={(
        <>
          <BotonCancelar />
          <button type="submit" className="primario" disabled={!completo || crear.isPending}>{crear.isPending ? 'Creando…' : 'Crear y escanear'}</button>
        </>
      )}
    >
        <DialogoSeccion modo="cuerpo">
          <div className="ingreso-campos">
            <ControlSegmentado id="nuevo-ingreso-tipo" etiqueta="Tipo" opciones={TIPOS} valor={form.tipo} onCambio={(tipo) => setForm({ ...form, tipo })} />
            <ControlSegmentado id="nuevo-ingreso-pago" etiqueta="Pago" opciones={PAGOS} valor={form.forma_pago} onCambio={(forma_pago) => setForm({ ...form, forma_pago })} />
            <label className="campo-ancho">
              <span className="etiqueta-campo">Proveedor<Obligatorio /></span>
              <SelectorProveedor
                autoFocus
                required
                value={form.proveedor_id}
                onChange={(proveedor_id) => setForm((f) => ({ ...f, proveedor_id }))}
                alElegir={() => campoNumero.current?.focus()}
                permitirCrear
                error={errores.proveedor_id}
              />
            </label>
            <div className="campo-con-ayuda">
              <label>
                <span className="etiqueta-campo">N.º del documento<Obligatorio /></span>
                <input ref={campoNumero} required maxLength={60} aria-describedby="nuevo-ingreso-numero-ayuda" value={form.numero_documento} onChange={(e) => setForm({ ...form, numero_documento: e.target.value })} />
              </label>
              <small id="nuevo-ingreso-numero-ayuda" className="ayuda">Si ese documento ya está en borrador, se abre el mismo para seguir escaneando.</small>
            </div>
            <label>
              <span className="etiqueta-campo">Fecha<Obligatorio /></span>
              <input type="date" required value={form.fecha} onChange={(e) => setForm({ ...form, fecha: e.target.value })} />
            </label>
            {credito && (
              <label className="campo-ancho">
                <span className="etiqueta-campo">
                  Vence el<Obligatorio />
                  {plazo !== null && <span className="chip plazo-proveedor">Plazo del proveedor: {plazo} días</span>}
                </span>
                <input type="date" required aria-invalid={!!errores.vence_el} value={venceEl} onChange={(e) => setVenceEscrito(e.target.value)} />
                {errores.vence_el
                  ? <small className="ayuda error">{errores.vence_el}</small>
                  : <small className="ayuda">{venceEscrito === null && plazo !== null ? `Fecha + ${plazo} días del proveedor; corríjalo con el del documento.` : 'El que trae el documento.'}</small>}
              </label>
            )}
          </div>
        </DialogoSeccion>
    </Dialogo>
  )
}
