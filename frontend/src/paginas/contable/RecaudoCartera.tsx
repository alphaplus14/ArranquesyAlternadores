import { VacioFiltros } from '../../componentes/BarraFiltros'
import NombreTitular from '../../componentes/NombreTitular'
import ResumenCompacto from '../../componentes/ResumenCompacto'
import { fechaCorta } from '../../componentes/fechas'
import { pesos } from '../../componentes/numeros'
import type { FilaRecaudoCartera, PaginaInforme, TotalesRecaudoCartera } from '../../api/tipos'
import './tablas-informe.css'

/**
 * S-146 (RF-29, RF-30; abonos de RF-15 y S-140, Henry de S-105, recaudo SAS de S-76): resumen y tabla del informe «Recaudo de
 * cartera». Solo lectura. El «Abono» es un pago real de un cliente y SÍ baja su cartera; el «Recaudo SAS» es una anotación
 * de un cobro de Contapyme: no crea ventas ni abonos ni mueve cartera. Los dos subtotales se ven siempre aparte.
 */

const NOMBRE_ORIGEN = { abono: 'Abono', sas: 'Recaudo SAS' } as const
const NOMBRE_TIPO = { factura: 'Factura', remision: 'Remisión' } as const

export function ResumenRecaudo({ totales: t, filtrado }: { totales: TotalesRecaudoCartera | null; filtrado: boolean }) {
  const maximo = Math.max(1, ...(t?.por_cuenta ?? []).map((c) => Number(c.total)))
  const n = (c: number, uno: string, varios: string) => `${c.toLocaleString('es-CO')} ${c === 1 ? uno : varios}`
  return (
    <div className="resumen-recuperado" data-informe="recaudo-cartera">
      <ResumenCompacto clave="resumen-recaudo-cartera" etiqueta="Resumen del recaudo de cartera" indicadores={[
        { etiqueta: filtrado ? 'Abonos de clientes (lo filtrado)' : 'Abonos de clientes', valor: t ? pesos(t.abonos) : '—', subtitulo: t ? `${n(t.cantidad_abonos, 'abono', 'abonos')} · afecta la cartera` : undefined, tono: 'azul', icono: 'billetera' },
        { etiqueta: filtrado ? 'Recaudo SAS anotado (lo filtrado)' : 'Recaudo SAS (anotado)', valor: t ? pesos(t.recaudo_sas) : '—', subtitulo: t ? `${n(t.cantidad_recaudo_sas, 'anotación', 'anotaciones')} · no afecta la cartera` : undefined, tono: 'amarillo', icono: 'caja' },
        { etiqueta: filtrado ? 'Total recaudado (lo filtrado)' : 'Total recaudado', valor: t ? pesos(t.total_recaudado) : '—', subtitulo: 'Abonos + recaudo SAS', tono: 'verde', icono: 'billetera', principal: true },
        ...(t && t.cantidad_anulados > 0 ? [{ etiqueta: 'Anulado (aparte)', valor: pesos(t.total_anulado), subtitulo: n(t.cantidad_anulados, 'registro', 'registros'), tono: 'rojo' as const, icono: 'agotados' as const }] : []),
      ]}>
      {t && t.por_cuenta.length > 0 && (
        <ul className="recuperado-por-cuenta" aria-label="Recaudado por cuenta">
          {t.por_cuenta.map((c) => (
            <li key={c.cuenta_id}>
              <span className="recuperado-cuenta-nombre">{c.cuenta}</span>
              <span className="recuperado-cuenta-barra" aria-hidden><span style={{ width: `${Math.round((Number(c.total) / maximo) * 100)}%` }} /></span>
              <strong>{pesos(c.total)}</strong>
              <small>{Number(c.recaudo_sas) > 0 ? `Abonos ${pesos(c.abonos)} · SAS ${pesos(c.recaudo_sas)}` : n(c.cantidad, 'registro', 'registros')}</small>
            </li>
          ))}
        </ul>
      )}
      </ResumenCompacto>
    </div>
  )
}

export function TablaRecaudoCartera({ datos, filtrado, onLimpiar }: { datos: PaginaInforme<FilaRecaudoCartera, TotalesRecaudoCartera>; filtrado: boolean; onLimpiar: () => void }) {
  const t = datos.totales
  return (
    <table className="tabla-informe tabla-recaudo-cartera">
      <colgroup><col className="c-titular" /><col className="c-documento" /><col className="c-cuenta" /><col className="c-valor" /></colgroup>
      <thead>
        <tr><th>Cliente</th><th>Documento</th><th>Cuenta</th><th className="cifra">Valor</th></tr>
      </thead>
      <tbody>
        {datos.data.map((f) => {
          const apoyo = [f.cliente?.documento, fechaCorta(f.fecha), f.usuario ? `Registró ${f.usuario.name}` : null].filter(Boolean).join(' · ')
          return (
            <tr key={f.clave} className={f.anulado ? 'reversado' : undefined}>
              <td>
                <span className="titular">
                  {f.cliente ? <NombreTitular nombre={f.cliente.nombre} /> : <span className="apoyo">Sin cliente</span>}
                  <span className={`chip origen-${f.origen}`}>{NOMBRE_ORIGEN[f.origen]}</span>
                </span>
                <small className="apoyo" title={apoyo}>{apoyo}</small>
                {f.anulado && <small className="apoyo">Anulado{f.motivo_anulacion ? `: «${f.motivo_anulacion}»` : ''}</small>}
              </td>
              <td>{documentos(f)}</td>
              <td>
                <span className="linea" title={f.cuenta?.nombre}>{f.cuenta?.nombre ?? '—'}</span>
                {f.referencia && <small className="apoyo" title={`Referencia: ${f.referencia}`}>{f.referencia}</small>}
                {f.nota && <small className="apoyo" title={f.nota}>{f.nota}</small>}
              </td>
              <td className="cifra valor">
                {pesos(f.valor)}
                {f.aplicado !== null && Number(f.aplicado) !== Number(f.valor) && <small className="apoyo">Aplicado {pesos(f.aplicado)}</small>}
                {Number(f.saldo_a_favor ?? 0) > 0 && <small className="apoyo">A favor {pesos(f.saldo_a_favor!)}</small>}
              </td>
            </tr>
          )
        })}
        {datos.data.length === 0 && (
          <tr><td colSpan={4} className="vacio"><VacioFiltros hayFiltros={filtrado} sinFiltros="No hay recaudos en este período" onLimpiar={onLimpiar} /></td></tr>
        )}
        {datos.data.length > 0 && (
          <>
            <tr className="fila-total">
              <td colSpan={3}>{filtrado ? 'Total recaudado de lo filtrado' : 'Total recaudado'}</td>
              <td className="cifra valor">
                {pesos(t.total_recaudado)}
                {/* Solo si no todo lo abonado fue a facturas. */}
                {Number(t.aplicado_a_facturas) !== Number(t.abonos) && <small className="apoyo">Aplicado {pesos(t.aplicado_a_facturas)}</small>}
                {Number(t.saldo_a_favor) > 0 && <small className="apoyo">A favor {pesos(t.saldo_a_favor)}</small>}
              </td>
            </tr>
            <tr className="fila-total fila-subtotal">
              <td colSpan={3}>
                Abonos de clientes ({t.cantidad_abonos}) · Recaudo SAS anotado ({t.cantidad_recaudo_sas})
                {t.cantidad_anulados > 0 && <small className="apoyo">Anulados aparte: {t.cantidad_anulados} por {pesos(t.total_anulado)}</small>}
              </td>
              {/* Dos montos: bajan de línea entre sí, nunca dentro de un monto. */}
              <td className="cifra valor suma"><span>{pesos(t.abonos)}</span> <span>+ {pesos(t.recaudo_sas)}</span></td>
            </tr>
          </>
        )}
      </tbody>
    </table>
  )
}

/** Abono: sus documentos y debajo el recibo («N documentos» si son varios); SAS: el número de Contapyme como texto. */
function documentos(f: FilaRecaudoCartera) {
  const linea = (texto: string) => <span className="linea" title={texto}>{texto}</span>
  if (f.origen === 'sas') {
    const d = f.documento_contapyme
    return d ? linea(`${NOMBRE_TIPO[d.tipo]} ${d.numero}`) : '—'
  }
  const rotulo = (d: FilaRecaudoCartera['documentos'][number]) => `${d.tipo ? NOMBRE_TIPO[d.tipo] : 'Venta'} ${d.numero ?? `#${d.venta_id}`}`
  const principal = f.documentos.length === 0 ? linea('General')
    : f.documentos.length === 1 ? linea(rotulo(f.documentos[0]))
      : (
        <details className="recaudo-documentos">
          <summary title={f.documentos.map(rotulo).join(', ')}>{f.documentos.length} documentos</summary>
          <ul>{f.documentos.map((d) => <li key={d.venta_id}>{rotulo(d)}: {pesos(d.valor)}</li>)}</ul>
        </details>
      )
  return <>{principal}{f.recibo_id && <small className="apoyo">Recibo #{f.recibo_id}</small>}</>
}
