import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { useDebounce } from '../hooks/useDebounce'
import { hoyEnBogota } from '../utilidades/periodos'
import { ATAJOS, atajoDe, rangoAtajo, type AtajoPeriodo } from '../utilidades/atajosPeriodo'
import Icono from './Icono'

/**
 * S-89: barra de filtros común del módulo contable. Buscador con lupa y limpiar (retardo de 300 ms),
 * atajos de período (con Desde/Hasta en "Personalizado"), los controles propios de la pantalla
 * (`children`), el contador de filtros activos y "Limpiar filtros" (solo si hay alguno). Se envuelve
 * en varias líneas; campos de 44 px; etiquetas visibles.
 */
export default function BarraFiltros({ busqueda, periodo, activos, onLimpiar, children, clase }: {
  busqueda?: { valor: string; onCambio: (v: string) => void; placeholder: string; etiqueta?: string }
  /** `fechasLibres` (Cartera): arranca en «Personalizado», deja vaciar Desde y Hasta y no topa «Hasta» en hoy. */
  periodo?: { desde: string; hasta: string; onCambio: (desde: string, hasta: string) => void; fechasLibres?: boolean; atajos?: typeof ATAJOS; etiqueta?: string; agruparRango?: boolean }
  activos: number
  onLimpiar: () => void
  children?: ReactNode
  /** Clase extra de la barra (p. ej. `barra-compras`, S-91). */
  clase?: string
}) {
  const id = useId()
  // H-17, B-08: en un celular los filtros se pliegan tras «Filtros (N)» y el buscador queda a la vista (el botón solo se ve a 639 px o menos).
  const [desplegada, setDesplegada] = useState(false)
  const hayResto = !!periodo || children != null
  return (
    <div className={clase ? `barra-filtros ${clase}` : 'barra-filtros'} role="search">
      {busqueda && <Buscador id={`${id}-q`} {...busqueda} />}
      {hayResto && (
        <button type="button" className="barra-filtros-boton secundario" aria-expanded={desplegada} aria-controls={`${id}-resto`} onClick={() => setDesplegada((v) => !v)}>
          <span>{activos > 0 ? `Filtros (${activos})` : 'Filtros'}</span>
          <Icono nombre="chevron" />
        </button>
      )}
      <div id={`${id}-resto`} className={desplegada ? 'barra-filtros-resto abierta' : 'barra-filtros-resto'}>
        {periodo && <Periodo id={`${id}-periodo`} {...periodo} />}
        {children}
        {activos > 0 && (
          <div className="barra-filtros-limpiar">
            <span className="ayuda" aria-live="polite">{activos === 1 ? '1 filtro activo' : `${activos} filtros activos`}</span>
            <button type="button" className="secundario boton-44" onClick={onLimpiar}>Limpiar filtros</button>
          </div>
        )}
      </div>
    </div>
  )
}

/** El buscador suelto, para pantallas que lo quieren en otra posición de la barra (p. ej. después de los selects). */
export function Buscador({ id: idProp, valor, onCambio, placeholder, etiqueta = 'Buscar', maxLength }: { id?: string; valor: string; onCambio: (v: string) => void; placeholder: string; etiqueta?: string; maxLength?: number }) {
  const propio = useId()
  const id = idProp ?? propio
  const [texto, setTexto] = useState(valor)
  const retardado = useDebounce(texto.trim(), 300)
  const ultimo = useRef(valor)
  // Si el filtro cambia desde afuera (Limpiar filtros, atrás), el campo lo sigue.
  // Un cambio desde afuera deja el valor retardado (300 ms) desactualizado un momento: ese resto no debe reescribir el filtro.
  const obsoleto = useRef<string | null>(null)
  useEffect(() => { if (valor !== ultimo.current) { obsoleto.current = retardado; ultimo.current = valor; setTexto(valor) } }, [valor, retardado])
  useEffect(() => {
    if (obsoleto.current !== null) {
      if (retardado === obsoleto.current) return
      obsoleto.current = null
    }
    if (retardado !== ultimo.current) { ultimo.current = retardado; onCambio(retardado) }
  }, [retardado, onCambio])

  return (
    <label className="barra-filtros-campo barra-filtros-busqueda" htmlFor={id}>
      <span className="etiqueta-campo">{etiqueta}</span>
      <span className="campo-unico">
        <Icono nombre="buscar" />
        <input id={id} type="search" autoComplete="off" maxLength={maxLength} placeholder={placeholder} value={texto} onChange={(e) => setTexto(e.target.value)} />
        {texto && (
          <button type="button" className="busca-limpiar" aria-label="Limpiar la búsqueda" onClick={() => { setTexto(''); ultimo.current = ''; onCambio('') }}>
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden><path d="M6 6l12 12M18 6L6 18" /></svg>
          </button>
        )}
      </span>
    </label>
  )
}

/**
 * El selector de período (atajos + «Personalizado» con Desde y Hasta). `atajos` cambia la lista (Vencimientos mira
 * hacia adelante y tiene «Todos»); `futuro` deja elegir fechas posteriores a hoy. Se exporta para poder
 * ponerlo en otra posición de la barra, como `Buscador`.
 */
export function Periodo({ id, desde, hasta, onCambio, atajos = ATAJOS, futuro = false, fechasLibres = false, etiqueta = 'Período', agruparRango = false }: { id: string; desde: string; hasta: string; onCambio: (desde: string, hasta: string) => void; atajos?: typeof ATAJOS; futuro?: boolean; fechasLibres?: boolean; etiqueta?: string; agruparRango?: boolean }) {
  const [personal, setPersonal] = useState(() => fechasLibres || atajoDe(desde, hasta, atajos) === 'personalizado')
  const atajo = personal ? 'personalizado' : atajoDe(desde, hasta, atajos)
  const errorRango = desde && hasta && desde > hasta ? '«Desde» no puede ser posterior a «Hasta».' : null
  const hoy = hoyEnBogota()
  return (
    <>
      <label className="barra-filtros-campo" htmlFor={id}>
        <span className="etiqueta-campo">{etiqueta}</span>
        <select
          id={id}
          value={atajo}
          onChange={(e) => {
            const v = e.target.value as AtajoPeriodo
            if (v === 'personalizado') { setPersonal(true); return }
            setPersonal(false)
            const r = rangoAtajo(v)
            onCambio(r.desde, r.hasta)
          }}
        >
          {atajos.map((a) => <option key={a.valor} value={a.valor}>{a.texto}</option>)}
          <option value="personalizado">Personalizado</option>
        </select>
      </label>
      {atajo === 'personalizado' && (
        <span className={agruparRango ? 'barra-filtros-rango' : 'barra-filtros-rango-suelto'} role={agruparRango ? 'group' : undefined} aria-label={agruparRango ? 'Rango de fechas' : undefined}>
          <label className="barra-filtros-campo">
            <span className="etiqueta-campo">Desde</span>
            <input type="date" max={hasta || (fechasLibres || futuro ? undefined : hoy)} value={desde} onChange={(e) => (e.target.value || fechasLibres) && onCambio(e.target.value, hasta)} />
          </label>
          <label className="barra-filtros-campo">
            <span className="etiqueta-campo">Hasta</span>
            <input type="date" min={desde || undefined} max={fechasLibres || futuro ? undefined : hoy} value={hasta} onChange={(e) => (e.target.value || fechasLibres) && onCambio(desde, e.target.value)} />
            {errorRango && <span className="ayuda error" role="alert">{errorRango}</span>}
          </label>
        </span>
      )}
    </>
  )
}

/**
 * Un select con etiqueta visible, del alto de la barra. En una barra `barra-uniforme` (Informes) todos los campos
 * crecen para llenar la línea: `ancho="grande"` les da más peso (texto largo: proveedor, cliente) y `ancho="fijo"`
 * conserva su ancho y queda pegado al borde derecho (tipo de documento).
 */
export function CampoFiltro({ etiqueta, children, ancho }: { etiqueta: string; children: ReactNode; ancho?: 'grande' | 'fijo' }) {
  return (
    <label className={ancho ? `barra-filtros-campo barra-campo-${ancho}` : 'barra-filtros-campo'}>
      <span className="etiqueta-campo">{etiqueta}</span>
      {children}
    </label>
  )
}

/**
 * "Mostrando N de M". El total visible es el del paginador, así que aquí solo se anuncia al lector de pantalla;
 * `visible` es para la tabla sin paginador o cuando M no es el total del paginador.
 */
export function TextoResultados({ mostrando, total, de = 'resultados', visible = false }: { mostrando: number; total: number; de?: string; visible?: boolean }) {
  return <p className={visible ? 'ayuda barra-filtros-resultados' : 'solo-lector'} aria-live="polite">{`Mostrando ${mostrando.toLocaleString('es-CO')} de ${total.toLocaleString('es-CO')} ${de}.`}</p>
}

/** Estado vacío: con filtros activos ofrece limpiarlos. */
export function VacioFiltros({ hayFiltros, sinFiltros, onLimpiar }: { hayFiltros: boolean; sinFiltros: string; onLimpiar: () => void }) {
  if (!hayFiltros) return <>{sinFiltros}</>
  return (
    <span className="vacio-filtros">
      Nada coincide con estos filtros.{' '}
      <button type="button" className="enlace" onClick={onLimpiar}>Limpiar filtros</button>
    </span>
  )
}
