import { createPortal } from 'react-dom'
import { useQuery } from '@tanstack/react-query'
import ErrorCarga from '../../componentes/ErrorCarga'
import { Alerta } from '../../componentes/CentroAlertas'
import { api } from '../../api/cliente'
import { infoPagina, type EstadoCuentaInforme as Estado } from '../../api/tipos'
import BarraFiltros, {CampoFiltro, TextoResultados, VacioFiltros } from '../../componentes/BarraFiltros'
import { rangoAtajo } from '../../utilidades/atajosPeriodo'
import Paginacion from '../../componentes/Paginacion'
import CeldaMovimiento, { CifraMovimiento } from '../../componentes/cartera/CeldaMovimiento'
import { fechaCorta } from '../../componentes/fechas'
import { pesos } from '../../componentes/numeros'
import { useFiltrosUrl } from '../../hooks/useFiltrosUrl'
import '../../componentes/cartera.css'

/**
 * RF-18 (5) y S-89: estado de cuenta de un cliente o proveedor por período, con saldo anterior y
 * corrido. El tipo de movimiento y la búsqueda solo ocultan filas: el saldo corrido y los totales del
 * período incluyen todos los movimientos. Filtros en la URL con prefijo `ec_` (convive con los de la
 * cuenta). Por defecto, los últimos 90 días.
 */
export default function EstadoCuenta({ ruta, hueco, deCliente = false }: {
  ruta: string
  /** S-124: la cuenta de un cliente usa la misma jerarquía que el mostrador; la de proveedor no cambia. */
  deCliente?: boolean
  /** Fila de la cuenta donde van los filtros, junto al selector de sección (S-124). */
  hueco: HTMLDivElement | null
}) {
  const porDefecto = rangoAtajo('ultimos_90')
  const { filtros: f, fijar, pagina, irA, activos, limpiar } = useFiltrosUrl({ desde: porDefecto.desde, hasta: porDefecto.hasta, tipo: 'todos', q: '' }, 'ec_')
  const params = { desde: f.desde, hasta: f.hasta, tipo: f.tipo === 'todos' ? undefined : f.tipo, q: f.q || undefined }

  const { data, isFetching, isError, refetch } = useQuery({
    queryKey: ['estado-cuenta', ruta, params, pagina],
    // S-124: el cliente, 25 por página como las demás listas de cartera.
    queryFn: async () => (await api.get<Estado>(ruta, { params: { ...params, page: pagina, por_pagina: deCliente ? 25 : 50 } })).data,
    // Solo los datos previos de la misma cuenta.
    placeholderData: (previo, consultaPrevia) => (consultaPrevia?.queryKey[1] === ruta ? previo : undefined),
  })
  const info = data ? infoPagina(data) : null

  return (
    <div className="flujo">
      {hueco && createPortal(
      <BarraFiltros
        busqueda={{ valor: f.q, onCambio: (q) => fijar({ q }), placeholder: 'Detalle o número de documento' }}
        periodo={{ desde: f.desde, hasta: f.hasta, onCambio: (desde, hasta) => fijar({ desde, hasta }) }}
        activos={activos}
        onLimpiar={limpiar}
        clase="barra-lista barra-contable"
      >
        <CampoFiltro etiqueta="Tipo de movimiento">
          <select value={f.tipo} onChange={(e) => fijar({ tipo: e.target.value })}>
            <option value="todos">Todos</option>
            <option value="cargos">Solo cargos</option>
            <option value="abonos">Solo abonos o pagos</option>
          </select>
        </CampoFiltro>
      </BarraFiltros>, hueco)}
      {data?.filtrado && <p className="aviso info" role="note">Filtro activo: el saldo mostrado incluye todos los movimientos.</p>}
      {info && <TextoResultados mostrando={data!.data.length} total={info.total} de="movimientos" />}
      {isError && !data && <ErrorCarga onReintentar={() => void refetch()} />}
      <div key={deCliente ? pagina : undefined} role="region" aria-label="Estado de cuenta (desplazable)" tabIndex={0} className="tabla-desplazable tabla-viva llena">
        <table aria-busy={isFetching} className={deCliente ? 'tabla-estado' : undefined}>
          <thead>
            {deCliente
              ? <tr><th>Fecha</th><th>Movimiento</th><th>Vence</th><th className="cifra">Cargo (IVA incl.)</th><th className="cifra">Abono</th><th className="cifra">Saldo</th></tr>
              : <tr><th>Fecha</th><th>Detalle</th><th>Vence</th><th className="cifra">Cargo</th><th className="cifra">Abono o pago</th><th className="cifra">Saldo</th></tr>}
          </thead>
          <tbody>
            {data && !(deCliente && pagina > 1) && (
              <tr className="fila-anterior">
                <td>{fechaCorta(data.desde)}</td><td>Saldo anterior</td><td />
                <td className={deCliente ? 'cifra mov-atenuado' : undefined}>{deCliente && '—'}</td>
                <td className={deCliente ? 'cifra mov-atenuado' : undefined}>{deCliente && '—'}</td>
                <td className={deCliente ? 'cifra mov-saldo' : 'cifra'}>{deCliente ? <strong>{pesos(data.saldo_anterior)}</strong> : pesos(data.saldo_anterior)}</td>
              </tr>
            )}
            {data?.data.map((m, i) => deCliente && m.movimiento ? (
              <tr key={`${m.tipo}-${m.venta_id ?? m.abono_id}-${i}`} className={m.movimiento.anulado ? 'movimiento-anulado' : undefined}>
                <td>{fechaCorta(m.fecha)}</td>
                <td><CeldaMovimiento m={m.movimiento} /></td>
                <td>{m.vence_el ? fechaCorta(m.vence_el) : <span className="mov-atenuado">—</span>}</td>
                <td className="cifra"><CifraMovimiento valor={m.cargo} /></td>
                <td className="cifra"><CifraMovimiento valor={m.abono} abono tachado={m.movimiento.anulado} /></td>
                <td className="cifra mov-saldo"><strong>{pesos(m.saldo)}</strong></td>
              </tr>
            ) : (
              <tr key={`${m.tipo}-${m.venta_id ?? m.ingreso_id ?? m.abono_id ?? m.pago_id}-${i}`}>
                <td>{fechaCorta(m.fecha)}</td>
                <td>{m.detalle}</td>
                <td>{m.vence_el ? fechaCorta(m.vence_el) : ''}</td>
                <td className="cifra">{Number(m.cargo) ? pesos(m.cargo) : ''}</td>
                <td className="cifra">{Number(m.abono) ? pesos(m.abono) : ''}</td>
                <td className="cifra">{pesos(m.saldo)}</td>
              </tr>
            ))}
            {data && data.data.length === 0 && (
              <tr><td colSpan={6} className="vacio"><VacioFiltros hayFiltros={!!data.filtrado} sinFiltros="Sin movimientos en el período." onLimpiar={limpiar} /></td></tr>
            )}
            {data && (
              <tr className="fila-total">
                <td colSpan={3}>Totales del período (todos los movimientos)</td>
                <td className="cifra">{pesos(data.totales.cargo)}</td>
                <td className="cifra">{pesos(data.totales.abono)}</td>
                <td className="cifra">{pesos(data.totales.saldo_final)}</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <Paginacion pagina={data} onCambiar={irA} numeros={deCliente} de={deCliente ? 'movimiento' : undefined} />
    </div>
  )
}
