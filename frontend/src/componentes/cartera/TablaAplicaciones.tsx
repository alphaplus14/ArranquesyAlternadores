import { useState } from 'react'
import { pesos } from '../numeros'
import { formatearFecha } from '../../utilidades/fechas'
import { centavos, nombreDocumento, numeroDe } from '../../utilidades/aplicaciones'
import { fechaCorta } from '../fechas'
import type { VentaCartera } from '../../api/tipos'
import CampoMoneda from '../CampoMoneda'
import Icono from '../Icono'

export type OrdenFacturas = 'antiguas' | 'nuevas'

/** Desde cuántas facturas se ofrecen el buscador y el filtro de vencidas. */
const MUCHAS = 6

/**
 * S-141 (presentación, sobre S-140 y S-67): facturas y remisiones con saldo para repartir un recibo (o
 * un saldo a favor). Una línea por fila, sin scroll horizontal: casilla | Documento | Fecha | Vence
 * (rojo si ya venció) | Pendiente | Aplicar (campo de dinero es-CO). Encabezado fijo y UN solo scroll
 * vertical (el de esta lista). `aplicar` guarda el texto de cada factura marcada; el servidor vuelve a
 * validar todo. Ninguna factura nace marcada: la cajera elige.
 */
export default function TablaAplicaciones({ ventas, aplicar, orden, onOrden, onCambio, onMarcar, onTodas, deshabilitado, ocultarOrden }: {
  /** Facturas con saldo, ya en el orden elegido. */
  ventas: VentaCartera[]
  aplicar: Record<number, string>
  orden: OrdenFacturas
  onOrden: (orden: OrdenFacturas) => void
  onCambio: (ventaId: number, texto: string) => void
  onMarcar: (ventaId: number, marcada: boolean) => void
  /** «Seleccionar todas»: marca (o desmarca) las visibles, en este orden, hasta agotar lo que haya por aplicar. */
  onTodas: (ids: number[], marcar: boolean) => void
  deshabilitado?: boolean
  /** S-144: el selector de orden va fuera de la tabla (en «Registrar abono» es «Distribuir en orden»). */
  ocultarOrden?: boolean
}) {
  const [q, setQ] = useState('')
  const [soloVencidas, setSoloVencidas] = useState(false)
  const muchas = ventas.length > MUCHAS
  const termino = q.trim().replace(/^#\s*/, '').toLowerCase()
  const visibles = ventas.filter((v) => (
    (!soloVencidas || v.estado === 'vencida')
    && (termino === '' || String(v.id).startsWith(termino) || (v.factura_contapyme ?? '').toLowerCase().includes(termino))
  ))
  // Marcada si hay alguna visible elegida: pulsarla otra vez las desmarca todas.
  const todasMarcadas = visibles.some((v) => aplicar[v.id] !== undefined)

  return (
    <div className="aplicaciones">
      {(muchas || !ocultarOrden) && <div className="aplicaciones-barra">
        {muchas && (
          <>
            <label className="busca aplicaciones-busca">
              <Icono nombre="buscar" />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar por venta o factura" aria-label="Buscar la factura por número de venta o de factura" />
            </label>
            <label className="casilla">
              <input type="checkbox" checked={soloVencidas} onChange={(e) => setSoloVencidas(e.target.checked)} /> Solo vencidas
            </label>
          </>
        )}
        {!ocultarOrden && (
          <label className="aplicaciones-orden">
            <span className="solo-lector">Orden de las facturas</span>
            <select value={orden} onChange={(e) => onOrden(e.target.value as OrdenFacturas)} aria-label="Orden de las facturas">
              <option value="antiguas">Más antiguas primero</option>
              <option value="nuevas">Más nuevas primero</option>
            </select>
          </label>
        )}
      </div>}

      {/* S-144: único elemento con scroll de la modal; enfocable con el teclado y con nombre. */}
      <div className={visibles.length >= 2 ? 'aplicaciones-lista varias' : 'aplicaciones-lista'} tabIndex={0} role="region" aria-label="Facturas y remisiones con saldo">
        <table className="tabla-aplicaciones">
          <caption className="solo-lector">Facturas y remisiones con saldo</caption>
          <thead>
            <tr>
              <th scope="col" className="col-marca">
                <input
                  type="checkbox"
                  checked={todasMarcadas}
                  disabled={deshabilitado || visibles.length === 0}
                  onChange={(e) => onTodas(visibles.map((v) => v.id), e.target.checked)}
                  aria-label="Seleccionar todas las facturas visibles"
                />
              </th>
              <th scope="col">Documento</th>
              <th scope="col" className="col-fecha">Fecha</th>
              <th scope="col" className="col-vence">Vence</th>
              <th scope="col" className="col-numero">Pendiente</th>
              <th scope="col" className="col-numero col-aplicar">Aplicar</th>
            </tr>
          </thead>
          <tbody>
            {visibles.length === 0 && <tr><td colSpan={6} className="vacio">Ninguna factura coincide.</td></tr>}
            {visibles.map((v) => {
              const marcada = aplicar[v.id] !== undefined
              const n = numeroDe(aplicar[v.id])
              const supera = n !== null && centavos(n) > centavos(Number(v.pendiente))
              const invalido = marcada && aplicar[v.id].trim() !== '' && (n === null || n <= 0)
              const nombre = nombreDocumento(v)
              return (
                <tr key={v.id} className={marcada ? 'fila-aplicada' : undefined}>
                  <td className="col-marca">
                    <input type="checkbox" checked={marcada} disabled={deshabilitado} onChange={(e) => onMarcar(v.id, e.target.checked)} aria-label={`Aplicar a ${nombre}`} />
                  </td>
                  <td className="col-documento" title={nombre}><strong className="nombre-fila">{nombre}</strong></td>
                  <td className="col-fecha">{formatearFecha(v.cerrada_at)}</td>
                  <td className={v.estado === 'vencida' ? 'col-vence vencida' : 'col-vence'}>
                    <span className="solo-estrecho">Vence </span>{v.vence_el ? fechaCorta(v.vence_el) : '—'}
                  </td>
                  <td className="col-numero col-pendiente"><span className="solo-estrecho">Pendiente </span><strong>{pesos(v.pendiente)}</strong></td>
                  <td className="col-numero col-aplicar">
                    <CampoMoneda
                      value={aplicar[v.id] ?? ''}
                      disabled={!marcada || deshabilitado}
                      placeholder={marcada ? '' : '—'}
                      aria-label={`Valor a aplicar a ${nombre}`}
                      aria-invalid={supera || invalido}
                      title={supera ? `Supera lo pendiente (${pesos(v.pendiente)})` : undefined}
                      onChange={(e) => onCambio(v.id, e.target.value)}
                    />
                    {supera && <small className="ayuda error" role="alert">Máx. {pesos(v.pendiente)}</small>}
                    {invalido && !supera && <small className="ayuda error" role="alert">Mayor que 0</small>}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}
