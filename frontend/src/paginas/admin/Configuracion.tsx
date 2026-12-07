import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { AvisoPagina } from '../../componentes/AvisoPagina'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api, mensajeError } from '../../api/cliente'
import CampoStockMinimo from '../../componentes/CampoStockMinimo'
import { aValorMinimo, errorStockMinimo } from '../../utilidades/stockMinimo'
import CampoMoneda from '../../componentes/CampoMoneda'
import { formatoNumero, leerNumero, pesos } from '../../componentes/numeros'
import { TituloOculto } from '../../componentes/TituloOculto'
import { CLAVE_CUADRE, useCuadrePorRegistro } from '../../hooks/useCatalogos'
import { formatearFecha } from '../../utilidades/fechas'

/** RF-22 (S-28), S-45 y RF-25 (S-51): parámetros que fija el administrador. Cada cambio queda auditado. */
export default function Configuracion() {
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
  const sinCambios = (actual == null ? '' : String(actual)) === valor.trim()

  return (
    <div className="pila">
      <TituloOculto>Configuración</TituloOculto>
      <section className="tarjeta-pagina">
        <h2>Stock mínimo general</h2>
        <form
          className="formulario campo-configuracion"
          onSubmit={(e) => { e.preventDefault(); setGuardado(false); guardar.mutate() }}
        >
          <CampoStockMinimo
            id="stock-minimo-general"
            etiqueta="Stock mínimo general"
            ayuda="Se aplica a los productos que no tengan uno propio. 0 o vacío = sin mínimo general."
            valor={valor}
            onCambio={(v) => { setValor(v); setGuardado(false) }}
          />
          {general.isError && <div className="aviso error">{mensajeError(general.error)}</div>}
          {guardar.isError && <AvisoPagina tono="error">{mensajeError(guardar.error)}</AvisoPagina>}
          {guardado && <AvisoPagina tono="ok">{"Guardado. El informe Bajo mínimo ya usa el nuevo valor."}</AvisoPagina>}
          <div className="acciones acciones-izquierda">
            <button className="primario boton-44" disabled={general.isLoading || guardar.isPending || sinCambios || errorStockMinimo(valor) !== null}>Guardar</button>
            <Link to="/admin/auditoria?tabla=configuraciones">Ver cambios anteriores</Link>
          </div>
        </form>
      </section>
      <DiasSinMovimiento />
      <MetaVentaDiaria />
      <BaseCaja />
      <CuadrePorRegistro />
    </div>
  )
}

/** S-45 e: días sin venta para que el panel considere estancada una referencia (30 a 730; 120 por defecto). */
const DIAS_MIN = 30
const DIAS_MAX = 730

function errorDias(texto: string): string | null {
  const t = texto.trim()
  if (t === '') return 'Escriba los días.'
  if (!/^\d+$/.test(t)) return 'Use un número entero de días.'
  const n = Number(t)
  return n < DIAS_MIN || n > DIAS_MAX ? `Entre ${DIAS_MIN} y ${DIAS_MAX} días.` : null
}

function DiasSinMovimiento() {
  const qc = useQueryClient()
  const actual = useQuery({
    queryKey: ['configuracion', 'dias-sin-movimiento'],
    queryFn: async () => (await api.get<{ valor: number }>('/configuracion/dias-sin-movimiento')).data.valor,
  })
  const [valor, setValor] = useState('')
  const [guardado, setGuardado] = useState(false)
  useEffect(() => {
    if (actual.data !== undefined) setValor(String(actual.data))
  }, [actual.data])

  const guardar = useMutation({
    mutationFn: async () => (await api.put<{ valor: number }>('/configuracion/dias-sin-movimiento', { valor: Number(valor.trim()) })).data.valor,
    onSuccess: (v) => {
      qc.setQueryData(['configuracion', 'dias-sin-movimiento'], v)
      qc.invalidateQueries({ queryKey: ['panel', 'sin-movimiento'] })
      setGuardado(true)
    },
  })
  const error = errorDias(valor)
  const sinCambios = actual.data !== undefined && String(actual.data) === valor.trim()

  return (
    <section className="tarjeta-pagina" id="panel-gestion">
      <h2>Panel de gestión</h2>
      <form className="formulario campo-configuracion" onSubmit={(e) => { e.preventDefault(); setGuardado(false); guardar.mutate() }}>
        <label htmlFor="dias-sin-movimiento">Días sin movimiento</label>
        <input
          id="dias-sin-movimiento"
          type="number"
          min={DIAS_MIN}
          max={DIAS_MAX}
          step="1"
          inputMode="numeric"
          value={valor}
          aria-invalid={error !== null}
          aria-describedby="dias-sin-movimiento-ayuda"
          onChange={(e) => { setValor(e.target.value); setGuardado(false) }}
        />
        <p id="dias-sin-movimiento-ayuda" className={error ? 'ayuda error' : 'ayuda'}>
          {error ?? `Una referencia con existencia que no se vende en estos días se considera estancada. Entre ${DIAS_MIN} y ${DIAS_MAX}; 120 por defecto.`}
        </p>
        {actual.isError && <div className="aviso error">{mensajeError(actual.error)}</div>}
        {guardar.isError && <AvisoPagina tono="error">{mensajeError(guardar.error)}</AvisoPagina>}
        {guardado && <AvisoPagina tono="ok">{"Guardado. El stock estancado del panel ya usa el nuevo valor."}</AvisoPagina>}
        <div className="acciones acciones-izquierda">
          <button className="primario boton-44" disabled={actual.isLoading || guardar.isPending || sinCambios || error !== null}>Guardar</button>
          <Link to="/admin/auditoria?tabla=configuraciones">Ver cambios anteriores</Link>
        </div>
      </form>
    </section>
  )
}

/** RF-25 (S-51): meta de venta diaria (pesos enteros). La caja compara el total del día contra ella. */
function MetaVentaDiaria() {
  const qc = useQueryClient()
  const actual = useQuery({
    queryKey: ['configuracion', 'meta-venta'],
    queryFn: async () => (await api.get<{ valor: string }>('/configuracion/meta-venta')).data.valor,
  })
  const [valor, setValor] = useState('')
  const [guardado, setGuardado] = useState(false)
  useEffect(() => {
    if (actual.data !== undefined) setValor(formatoNumero(Math.round(Number(actual.data))))
  }, [actual.data])

  const n = leerNumero(valor)
  const error = valor.trim() === '' ? 'Escriba la meta.' : n === null || Number.isNaN(n) || !Number.isInteger(n) ? 'Use pesos enteros.' : null
  const sinCambios = actual.data !== undefined && n !== null && Number(actual.data) === n
  const guardar = useMutation({
    mutationFn: async () => (await api.put<{ valor: string }>('/configuracion/meta-venta', { valor: n })).data.valor,
    onSuccess: (v) => {
      qc.setQueryData(['configuracion', 'meta-venta'], v)
      qc.invalidateQueries({ queryKey: ['caja'] })
      setGuardado(true)
    },
  })

  return (
    <section className="tarjeta-pagina" id="meta-venta">
      <h2>Meta de venta diaria</h2>
      <form className="formulario campo-configuracion" onSubmit={(e) => { e.preventDefault(); setGuardado(false); guardar.mutate() }}>
        <label htmlFor="meta-venta-valor">Meta diaria (pesos)</label>
        <CampoMoneda entero id="meta-venta-valor" value={valor} aria-invalid={error !== null} aria-describedby="meta-venta-ayuda" onChange={(e) => { setValor(e.target.value); setGuardado(false) }} />
        <p id="meta-venta-ayuda" className={error ? 'ayuda error' : 'ayuda'}>
          {error ?? `${pesos(n ?? 0)}. La caja compara contra ella el total del día (ventas de contado y a crédito y otros ingresos; sin recaudo de cartera).`}
        </p>
        {actual.isError && <div className="aviso error">{mensajeError(actual.error)}</div>}
        {guardar.isError && <AvisoPagina tono="error">{mensajeError(guardar.error)}</AvisoPagina>}
        {guardado && <AvisoPagina tono="ok">{"Guardado."}</AvisoPagina>}
        <div className="acciones acciones-izquierda">
          <button className="primario boton-44" disabled={actual.isLoading || guardar.isPending || sinCambios || error !== null}>Guardar</button>
          <Link to="/admin/auditoria?tabla=configuraciones">Ver cambios anteriores</Link>
        </div>
      </form>
    </section>
  )
}

/** S-98 / S-143: base fija de caja (pesos enteros): con ella abre la caja de cada día. */
function BaseCaja() {
  const qc = useQueryClient()
  const cuadre = useCuadrePorRegistro() // S-157: con el cuadre por registro el texto no habla de «efectivo esperado»
  const actual = useQuery({
    queryKey: ['configuracion', 'base-caja'],
    queryFn: async () => (await api.get<{ valor: string }>('/configuracion/base-caja')).data.valor,
  })
  const [valor, setValor] = useState('')
  const [guardado, setGuardado] = useState(false)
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

  return (
    <section className="tarjeta-pagina" id="base-caja">
      <h2>Base de caja</h2>
      <form className="formulario campo-configuracion" onSubmit={(e) => { e.preventDefault(); setGuardado(false); guardar.mutate() }}>
        <label htmlFor="base-caja-valor">Base fija (pesos)</label>
        <CampoMoneda entero id="base-caja-valor" value={valor} aria-invalid={error !== null} aria-describedby="base-caja-ayuda" onChange={(e) => { setValor(e.target.value); setGuardado(false) }} />
        <p id="base-caja-ayuda" className={error ? 'ayuda error' : 'ayuda'}>
          {error ?? `${pesos(n ?? 0)}. Es la apertura de la caja de cada día, sin importar lo que quedó del día anterior: ${cuadre.data?.activo_hoy ? 'en el cajón debe haber esta base más el saldo en caja del día' : 'el efectivo esperado es esta base más el efectivo neto del día'}. Un cambio vale para los días sin cerrar y no reescribe los cierres anteriores.`}
        </p>
        {actual.isError && <div className="aviso error">{mensajeError(actual.error)}</div>}
        {guardar.isError && <AvisoPagina tono="error">{mensajeError(guardar.error)}</AvisoPagina>}
        {guardado && <AvisoPagina tono="ok">{"Guardado."}</AvisoPagina>}
        <div className="acciones acciones-izquierda">
          <button className="primario boton-44" disabled={actual.isLoading || guardar.isPending || sinCambios || error !== null}>Guardar</button>
          <Link to="/admin/auditoria?tabla=configuraciones">Ver cambios anteriores</Link>
        </div>
      </form>
    </section>
  )
}


/**
 * S-157 (provisional, por confirmar con el dueño, Frank y el contador): vigencia del cuadre por registro. Desde esa fecha la
 * venta de contado no toca la caja y los ingresos se registran a mano; los días anteriores no cambian.
 */
function CuadrePorRegistro() {
  const qc = useQueryClient()
  const actual = useCuadrePorRegistro()
  const [fecha, setFecha] = useState('')
  const [guardado, setGuardado] = useState(false)
  useEffect(() => {
    if (actual.data) setFecha(actual.data.desde ?? '')
  }, [actual.data])

  const hoy = actual.data?.hoy
  const yaRige = actual.data?.desde != null && hoy != null && actual.data.desde <= hoy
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

  return (
    <section className="tarjeta-pagina" id="cuadre-por-registro">
      <h2>Cuadre de caja por registro</h2>
      <p className="ayuda">
        Provisional, por confirmar con el dueño, Frank y el contador. <strong>Desde la fecha de vigencia</strong>: cerrar una venta de contado
        ya no pide forma de pago ni mueve el efectivo ni las cuentas (sigue contando para el índice y la meta del día); los ingresos se
        registran en la Caja («Ingreso rápido») y el cierre muestra el «Resultado del día». <strong>Lo anterior no se toca</strong>: los días
        previos a la fecha y los cierres ya hechos se calculan igual que hoy. Los gastos pagados por transferencia no se registran en la caja.
      </p>
      <form className="formulario campo-configuracion" onSubmit={(e) => { e.preventDefault(); setGuardado(false); guardar.mutate() }}>
        <label htmlFor="cuadre-desde">Rige desde (vacía = desactivado)</label>
        <input id="cuadre-desde" type="date" value={fecha} min={hoy} disabled={yaRige} aria-invalid={error !== null} onChange={(e) => { setFecha(e.target.value); setGuardado(false) }} />
        {yaRige && actual.data?.desde && (
          <p className="ayuda" role="status">Rige desde el {formatearFecha(actual.data.desde)}. Ya no se puede cambiar ni desactivar: movería días ya cuadrados.</p>
        )}
        {!yaRige && actual.data?.desde && <p className="ayuda" role="status">Empezará a regir el {formatearFecha(actual.data.desde)}; hasta entonces todo sigue como siempre.</p>}
        {error && <p className="ayuda error">{error}</p>}
        {actual.isError && <div className="aviso error">{mensajeError(actual.error)}</div>}
        {guardar.isError && <AvisoPagina tono="error">{mensajeError(guardar.error)}</AvisoPagina>}
        {guardado && <AvisoPagina tono="ok">{"Guardado."}</AvisoPagina>}
        <div className="acciones acciones-izquierda">
          <button className="primario boton-44" disabled={actual.isLoading || guardar.isPending || sinCambios || error !== null || yaRige}>Guardar</button>
          <Link to="/admin/auditoria?tabla=configuraciones">Ver cambios anteriores</Link>
        </div>
      </form>
    </section>
  )
}
