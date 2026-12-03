import { memo, useRef, useState, type KeyboardEvent } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { api, mensajeError } from '../../../api/cliente'
import { type VentaAbierta } from '../../../api/tipos'
import { useAviso } from '../../../componentes/Avisos'
import { CLAVE_ABIERTAS } from '../../../hooks/useVentasAbiertas'
import ConfirmarEnFila from './ConfirmarEnFila'
import Dialogo, { DialogoSeccion } from '../../../componentes/Dialogo'
import ListaEleccion, { type FilaEleccion } from '../../../componentes/ListaEleccion'
import { useAngosta } from '../../../hooks/useAngosta'
import { esDeDiaAnterior } from '../../../hooks/useVentasAbiertas'
import { formatearFecha, formatearFechaHora } from '../../../utilidades/fechas'
import { pesos } from '../../../componentes/numeros'
import BotonCancelar from '../../../componentes/BotonCancelar'
import BotonFila from '../../../componentes/BotonFila'
import type { Borrador } from './tipos'
const textoBorrador = (b: Borrador) => (b.forma_pago === 'credito' ? `Nueva · Crédito · ${b.credito.cliente.nombre}` : 'Nueva · Contado')

/** S-40: máximo de fichas de venta visibles en la barra (las demás, en "Ver todas"). */
const MAX_FICHAS = 5

/** "#6 · Contado · 0 ítems" (select angosto y listado). */
const textoOpcion = (v: VentaAbierta) =>
  `#${v.id} · ${v.forma_pago === 'credito' ? `Crédito · ${v.cliente?.nombre ?? '—'}` : 'Contado'} · ${v.items_count} ${v.items_count === 1 ? 'ítem' : 'ítems'}`

/**
 * S-40: barra compacta de ventas abiertas. Hasta 5 fichas: la activa primero y luego las que tienen
 * ítems, de la más reciente a la más antigua. Las vacías (salvo la activa) van en una sola ficha
 * "Vacías (N)" y "Ver todas (N)" abre el listado con búsqueda. A <= 480 px es un select. Flechas,
 * Inicio y Fin recorren las fichas; al elegir, el foco vuelve al lector (lo hace onElegir).
 * Una venta de un día anterior CON ítems vigentes lleva un punto de aviso con la fecha en el title.
 * S-46: el borrador en uso aparece como ficha activa "Nueva · …"; "Vacías (N)" queda como defensa
 * (las ventas ya nacen con su primer ítem y las vacías se descartan solas).
 * Memoizada: solo se vuelve a pintar cuando cambian las ventas abiertas o la activa, no en cada
 * render del escaneo (onElegir es estable).
 */
export default memo(function BarraVentasAbiertas({ ventas, activa, borrador, conUsuario, onElegir, onConfirmandoDescartar }: {
  ventas: VentaAbierta[]
  activa: number | null
  borrador: Borrador | null
  conUsuario: boolean
  onElegir: (id: number) => void
  /** S-156: avisa si la confirmación de «Descartar» está abierta (la pantalla no le roba el foco al escáner). */
  onConfirmandoDescartar?: (abierta: boolean) => void
}) {
  const qc = useQueryClient()
  const avisos = useAviso()
  const [confirmando, setConfirmando] = useState(false)
  const confirmar = (abierta: boolean) => { setConfirmando(abierta); onConfirmandoDescartar?.(abierta) }
  // S-156 (ajusta S-46, provisional): descarta a mano las vacías propias; no borra nada (cambio de estado auditado).
  const descartar = useMutation({
    mutationFn: async () => (await api.post<{ descartadas: number }>('/ventas/descartar-vacias')).data,
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: CLAVE_ABIERTAS })
      qc.invalidateQueries({ queryKey: ['ventas'] })
      confirmar(false)
      avisos.mostrar('ok', r.descartadas === 1 ? '1 venta vacía descartada' : `${r.descartadas} ventas vacías descartadas`)
    },
    onError: (e) => { confirmar(false); avisos.mostrar('error', mensajeError(e)) },
  })
  const muyAngosta = useAngosta(480)
  const botones = useRef<Array<HTMLButtonElement | null>>([])
  const [listado, setListado] = useState<'todas' | 'vacias' | null>(null)

  const actual = ventas.find((v) => v.id === activa)
  const conItems = ventas.filter((v) => v.id !== activa && v.items_count > 0).sort((a, b) => b.id - a.id)
  const vacias = ventas.filter((v) => v.id !== activa && v.items_count === 0)
  const espacio = MAX_FICHAS - (actual || borrador ? 1 : 0) - (vacias.length > 0 ? 1 : 0)
  const visibles = [...(actual ? [actual] : []), ...conItems.slice(0, Math.max(espacio, 0))]
  const conBorrador = borrador ? 1 : 0

  if (muyAngosta) {
    return (
      <label className="ventas-abiertas-select">Venta abierta
        <select value={activa ?? ''} onChange={(e) => onElegir(Number(e.target.value))}>
          {activa === null && <option value="">{borrador ? textoBorrador(borrador) : 'Elija una venta'}</option>}
          {[...ventas].sort((a, b) => b.id - a.id).map((v) => <option key={v.id} value={v.id}>{textoOpcion(v)}</option>)}
        </select>
      </label>
    )
  }

  // «Ver todas» ya no va entre las fichas (vive en el encabezado, con su propio Tab): el recorrido con flechas es solo de las fichas.
  const total = conBorrador + visibles.length + (vacias.length > 0 ? 1 : 0)
  const mover = (e: KeyboardEvent<HTMLButtonElement>, i: number) => {
    const destino = { ArrowRight: i + 1, ArrowDown: i + 1, ArrowLeft: i - 1, ArrowUp: i - 1, Home: 0, End: total - 1 }[e.key]
    if (destino === undefined) return
    e.preventDefault()
    botones.current[(destino + total) % total]?.focus()
  }
  const indiceActiva = 0
  const propsBoton = (i: number) => ({
    ref: (b: HTMLButtonElement | null) => { botones.current[i] = b },
    tabIndex: i === indiceActiva ? 0 : -1,
    onKeyDown: (e: KeyboardEvent<HTMLButtonElement>) => mover(e, i),
  })

  return (
    <div className="ventas-abiertas" role="group" aria-label={`Ventas abiertas (${ventas.length})`}>
      <div className="ventas-abiertas-cabeza">
        <span className="ventas-abiertas-titulo">Ventas abiertas <span className="chip ventas-abiertas-conteo" aria-hidden>{ventas.length}</span></span>
        <BotonFila
          variante="lista"
          etiqueta={`Ver todas (${ventas.length})`}
          descripcion={`Ver todas (${ventas.length})`}
          title="Buscar por número o cliente"
          onClick={() => setListado('todas')}
        />
      </div>
      <div className="ventas-abiertas-fichas">
        {borrador && (
          <button type="button" className="ficha-venta activa ficha-borrador" aria-current="true" {...propsBoton(0)}>
            <span className="ficha-venta-linea">
              <strong><span className="ficha-check" aria-hidden>✓</span>Nueva</strong>
              <span className={borrador.forma_pago === 'credito' ? 'chip credito' : 'chip'}>{borrador.forma_pago === 'credito' ? 'Crédito' : 'Contado'}</span>
            </span>
            <span className="ficha-venta-linea ficha-venta-detalle">
              <span className="ficha-venta-cliente">{borrador.forma_pago === 'credito' ? borrador.credito.cliente.nombre : 'Mostrador'}</span>
              <span className="ficha-venta-cifras">Sin ítems</span>
            </span>
          </button>
        )}
        {visibles.map((v, i) => (
          <button
            key={v.id}
            type="button"
            className={v.id === activa ? 'ficha-venta activa' : 'ficha-venta'}
            aria-current={v.id === activa ? 'true' : undefined}
            onClick={() => onElegir(v.id)}
            {...propsBoton(i + conBorrador)}
          >
            <span className="ficha-venta-linea">
              <strong>
                {v.id === activa && <span className="ficha-check" aria-hidden>✓</span>}
                #{v.id}
                {esDeDiaAnterior(v) && v.items_count > 0 && <span className="punto-alerta" title={`Abierta el ${formatearFecha(v.created_at)}`}><span className="solo-lector">, abierta el {formatearFecha(v.created_at)}</span></span>}
              </strong>
              <span className={v.forma_pago === 'credito' ? 'chip credito' : 'chip'}>{v.forma_pago === 'credito' ? 'Crédito' : 'Contado'}</span>
            </span>
            <span className="ficha-venta-linea ficha-venta-detalle">
              <span className="ficha-venta-cliente">{v.forma_pago === 'credito' ? (v.cliente?.nombre ?? '—') : 'Mostrador'}{conUsuario ? ` · ${v.usuario?.name}` : ''}</span>
              <span className="ficha-venta-cifras">{v.items_count} · <strong>{pesos(v.total)}</strong></span>
            </span>
          </button>
        ))}
        {vacias.length > 0 && (
          <div className="ficha-vacias">
            <button type="button" className="ficha-venta ficha-resumen" onClick={() => setListado('vacias')} {...propsBoton(conBorrador + visibles.length)}>
              <strong>Vacías ({vacias.length})</strong>
              <small>Sin ítems todavía</small>
            </button>
            <span className="ficha-vacias-descartar">
              <ConfirmarEnFila
                confirmando={confirmando}
                pendiente={descartar.isPending}
                nombre={`¿Descartar ${vacias.length} ${vacias.length === 1 ? 'venta vacía' : 'ventas vacías'}?`}
                pregunta={<>¿Descartar {vacias.length}?</>}
                onCancelar={() => confirmar(false)}
                onConfirmar={() => descartar.mutate()}
                boton={<button type="button" className="secundario compacto" aria-label={vacias.length === 1 ? 'Descartar la venta vacía' : `Descartar las ${vacias.length} ventas vacías`} onClick={() => confirmar(true)}>Descartar</button>}
              />
            </span>
          </div>
        )}
      </div>

      {listado && (
        <ListadoVentasAbiertas
          ventas={listado === 'vacias' ? vacias : ventas}
          titulo={listado === 'vacias' ? `Ventas abiertas sin ítems (${vacias.length})` : `Ventas abiertas (${ventas.length})`}
          activa={activa}
          conUsuario={conUsuario}
          onElegir={(id) => { setListado(null); onElegir(id) }}
          onCerrar={() => setListado(null)}
        />
      )}
    </div>
  )
})

/** S-40: todas las ventas abiertas, con búsqueda por número o cliente, para cambiar de venta. */
function ListadoVentasAbiertas({ ventas, titulo, activa, conUsuario, onElegir, onCerrar }: {
  ventas: VentaAbierta[]
  titulo: string
  activa: number | null
  conUsuario: boolean
  onElegir: (id: number) => void
  onCerrar: () => void
}) {
  const [q, setQ] = useState('')
  const t = q.trim().replace(/^#\s*/, '').toLowerCase()
  const filas: FilaEleccion[] = [...ventas]
    .sort((a, b) => b.id - a.id)
    .filter((v) => t === '' || String(v.id).startsWith(t) || (v.cliente?.nombre ?? 'mostrador').toLowerCase().includes(t))
    .map((v) => ({
      id: v.id,
      titulo: `#${v.id}${v.id === activa ? ' (actual)' : ''}`,
      meta: [v.forma_pago === 'credito' ? `Crédito · ${v.cliente?.nombre ?? '—'}` : 'Contado', `${v.items_count} ${v.items_count === 1 ? 'ítem' : 'ítems'}`, pesos(v.total), conUsuario ? v.usuario?.name : null].filter(Boolean).join(' · '),
      detalle: `Abierta el ${formatearFechaHora(v.created_at)}`,
      onElegir: () => onElegir(v.id),
    }))

  return (
    <Dialogo
      titulo={titulo}
      descripcion="Elija la venta para seguir escaneando."
      variante="ancha"
      confirmarSalida={false}
      onCerrar={onCerrar}
      pie={<BotonCancelar className="secundario boton-44">Cerrar</BotonCancelar>}
    >
      <DialogoSeccion>
        <input autoFocus placeholder="N.º de venta o cliente" aria-label="Buscar venta por número o cliente" value={q} onChange={(e) => setQ(e.target.value)} />
        <ListaEleccion filas={filas} pendiente={false} vacio="Ninguna venta abierta coincide." />
      </DialogoSeccion>
    </Dialogo>
  )
}
