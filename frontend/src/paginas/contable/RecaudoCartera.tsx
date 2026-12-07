import { VacioFiltros } from '../../componentes/BarraFiltros'
import NombreTitular from '../../componentes/NombreTitular'
import ResumenCompacto from '../../componentes/ResumenCompacto'
import { fechaCorta } from '../../componentes/fechas'
import { pesos } from '../../componentes/numeros'
import type { FilaRecaudoCartera, PaginaInforme, TotalesRecaudoCartera } from '../../api/tipos'
import './recaudo-cartera.css'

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
  // «Saldo a favor» solo se muestra si hay alguno. El total cubre TODO lo filtrado, así que la columna no salta al paginar.
  const conSaldo = Number(t.saldo_a_favor) !== 0 || datos.data.some((f) => Number(f.saldo_a_favor ?? 0) !== 0)
  const columnas = conSaldo ? 9 : 8
  return (
    <table className={conSaldo ? 'tabla-recaudo-cartera con-saldo' : 'tabla-recaudo-cartera'}>
      <colgroup>
        <col className="c-fecha" /><col className="c-origen" /><col className="c-cliente" /><col className="c-documento" /><col className="c-cuenta" />
        <col className="c-valor" /><col className="c-aplicado" />{conSaldo && <col className="c-saldo" />}<col className="c-usuario" />
      </colgroup>
      <thead>
        <tr>
          <th>Fecha</th><th>Origen</th><th>Cliente o tercero</th><th>Documento(s)</th><th>Cuenta</th>
          <th className="cifra">Valor</th><th className="cifra">Aplicado a facturas</th>{conSaldo && <th className="cifra">Saldo a favor</th>}<th>Registrado por</th>
        </tr>
      </thead>
      <tbody>
        {datos.data.map((f) => (
          <tr key={f.clave} className={f.anulado ? 'reversado' : undefined}>
            <td>{fechaCorta(f.fecha)}</td>
            <td>
              <span className={`chip origen-${f.origen}`}>{NOMBRE_ORIGEN[f.origen]}</span>
              {f.anulado && <small className="bloque">Anulado{f.motivo_anulacion ? `: «${f.motivo_anulacion}»` : ''}</small>}
            </td>
            <td>{f.cliente ? <><NombreTitular nombre={f.cliente.nombre} />{f.cliente.documento && <small className="bloque recorte" title={f.cliente.documento}>{f.cliente.documento}</small>}</> : '—'}</td>
            <td className="col-documento">{documentos(f)}</td>
            <td>
              <span className="recorte" title={f.cuenta?.nombre}>{f.cuenta?.nombre ?? '—'}</span>
              {/* La referencia y la nota van bajo la cuenta, sin columna propia, y solo si la fila las trae. */}
              {f.referencia && <small className="bloque recorte tenue" title={`Referencia: ${f.referencia}`}>{f.referencia}</small>}
              {f.nota && <small className="bloque recorte tenue" title={f.nota}>{f.nota}</small>}
            </td>
            <td className="cifra">{pesos(f.valor)}</td>
            <td className="cifra">{f.aplicado === null ? '—' : pesos(f.aplicado)}</td>
            {conSaldo && <td className="cifra">{f.saldo_a_favor === null ? '—' : Number(f.saldo_a_favor) > 0 ? pesos(f.saldo_a_favor) : '—'}</td>}
            <td className="col-usuario"><span className="recorte" title={f.usuario?.name}>{f.usuario?.name ?? '—'}</span></td>
          </tr>
        ))}
        {datos.data.length === 0 && (
          <tr><td colSpan={columnas} className="vacio"><VacioFiltros hayFiltros={filtrado} sinFiltros="No hay recaudos en este período" onLimpiar={onLimpiar} /></td></tr>
        )}
        {datos.data.length > 0 && (
          <>
            <tr className="fila-total">
              <td colSpan={5}>{filtrado ? 'Total recaudado de lo filtrado' : 'Total recaudado'}</td>
              <td className="cifra">{pesos(t.total_recaudado)}</td>
              <td className="cifra">{pesos(t.aplicado_a_facturas)}</td>
              {conSaldo && <td className="cifra">{pesos(t.saldo_a_favor)}</td>}
              <td />
            </tr>
            <tr className="fila-total fila-subtotal">
              <td colSpan={5}>Abonos de clientes ({t.cantidad_abonos}) · Recaudo SAS anotado ({t.cantidad_recaudo_sas})</td>
              {/* Dos montos: bajan de línea entre sí, nunca dentro de un monto. */}
              <td className="cifra suma"><span>{pesos(t.abonos)}</span> <span>+ {pesos(t.recaudo_sas)}</span></td>
              <td colSpan={columnas - 6}>{t.cantidad_anulados > 0 ? `Anulados aparte: ${t.cantidad_anulados} por ${pesos(t.total_anulado)}` : ''}</td>
            </tr>
          </>
        )}
      </tbody>
    </table>
  )
}

/** Abono: el recibo y sus documentos («N documentos» si son varios); SAS: el número de Contapyme como texto. El título trae el valor completo. */
function documentos(f: FilaRecaudoCartera) {
  const linea = (texto: string) => <span className="recorte" title={texto}>{texto}</span>
  if (f.origen === 'sas') {
    const d = f.documento_contapyme
    return d ? linea(`${NOMBRE_TIPO[d.tipo]} ${d.numero}`) : '—'
  }
  const recibo = f.recibo_id ? `Recibo #${f.recibo_id}` : null
  const rotulo = (d: FilaRecaudoCartera['documentos'][number]) => `${d.tipo ? NOMBRE_TIPO[d.tipo] : 'Venta'} ${d.numero ?? `#${d.venta_id}`}`
  if (f.documentos.length === 0) return linea(recibo ?? 'General')
  if (f.documentos.length === 1) return <>{recibo && <small className="bloque recorte" title={recibo}>{recibo}</small>}{linea(rotulo(f.documentos[0]))}</>
  const resumen = `${recibo ? `${recibo} · ` : ''}${f.documentos.length} documentos`
  return (
    <details className="recaudo-documentos">
      <summary title={`${resumen}: ${f.documentos.map(rotulo).join(', ')}`}>{resumen}</summary>
      <ul>{f.documentos.map((d) => <li key={d.venta_id}>{rotulo(d)}: {pesos(d.valor)}</li>)}</ul>
    </details>
  )
}
