import { useId, useState, type ReactNode } from 'react'
import BotonFila from '../../componentes/BotonFila'
import { VacioFiltros } from '../../componentes/BarraFiltros'
import ResumenCompacto from '../../componentes/ResumenCompacto'
import { fechaCorta } from '../../componentes/fechas'
import { pesos } from '../../componentes/numeros'
import BarrasHorizontales, { type FilaBarra } from '../../componentes/graficos/BarrasHorizontales'
import Columnas from '../../componentes/graficos/Columnas'
import type { BloquesDevoluciones, FilaDevolucion, GrupoDevolucion, InformeDevoluciones, ResumenDevoluciones } from '../../api/tipos'
import { TextoVariacion } from './Comparativo'
import './comparativo.css'
import './devoluciones.css'

/**
 * S-149 (RF-07, RF-29, RF-30): informe «Devoluciones» del contable. Solo lectura y solo en pantalla: todas las cifras, tasas y
 * variaciones las calcula el servidor (DevolucionesService); aquí solo se muestran. El valor devuelto lleva IVA, como se vendió.
 * Sin márgenes ni costos (el margen estimado es solo del panel del admin, regla 16).
 */

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']
const etiquetaMes = (mes: string) => `${MESES[Number(mes.slice(5, 7)) - 1]} ${mes.slice(2, 4)}`
const NOMBRE_CALIDAD: Record<string, string> = { fino: 'Fino', generico: 'Genérico', sin_calidad: 'Sin calidad' }
const NOMBRE_PAGO = { contado: 'Contado', credito: 'Crédito' } as const

const porcentaje = (t: number | null) => (t === null ? '—' : `${t.toLocaleString('es-CO', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} %`)
const unidades = (n: number) => `${n.toLocaleString('es-CO')} ${n === 1 ? 'unidad' : 'unidades'}`

/** Cifras de arriba: lo devuelto, la tasa con su denominador a la vista, contado (salió de caja) y crédito (bajó cartera). */
export function ResumenDevoluciones({ resumen: r, filtrado }: { resumen: ResumenDevoluciones | null; filtrado: boolean }) {
  const sufijo = filtrado ? ' (lo filtrado)' : ''
  return (
    <div className="resumen-recuperado resumen-devoluciones" data-informe="devoluciones">
      <ResumenCompacto clave="resumen-devoluciones" etiqueta="Resumen de devoluciones" indicadores={[
        { etiqueta: `Valor devuelto${sufijo}`, valor: r ? pesos(r.valor) : '—', subtitulo: r ? `${r.devoluciones.toLocaleString('es-CO')} ${r.devoluciones === 1 ? 'devolución' : 'devoluciones'} · ${unidades(r.unidades)}` : undefined, titulo: r ? `${r.devoluciones.toLocaleString('es-CO')} ${r.devoluciones === 1 ? 'devolución' : 'devoluciones'} · ${unidades(r.unidades)} · con IVA` : undefined, tono: 'rojo', icono: 'devolucion', principal: true },
        { etiqueta: `Tasa de devolución${sufijo}`, valor: r ? porcentaje(r.tasa) : '—', subtitulo: r ? (r.tasa === null ? 'Sin ventas en el período' : `Sobre ${pesos(r.vendido)} vendido`) : undefined, titulo: r && r.tasa !== null ? `Sobre ${pesos(r.vendido)} vendido en el período` : undefined, tono: 'amarillo', icono: 'panel' },
        { etiqueta: 'De contado (salió de caja)', valor: r ? pesos(r.valor_contado) : '—', subtitulo: 'Resta del efectivo del día', tono: 'azul', icono: 'caja' },
        { etiqueta: 'A crédito (bajó cartera)', valor: r ? pesos(r.valor_credito) : '—', subtitulo: 'Baja el saldo del cliente', tono: 'verde', icono: 'billetera' },
      ]}>
      {r && (
        <p className="ayuda devoluciones-variacion" role="status">
          <span>Contra {fechaCorta(r.anterior.desde)} – {fechaCorta(r.anterior.hasta)}: </span>
          <TextoVariacion v={r.variacion_valor} />
          <span> · tasa anterior {porcentaje(r.anterior.tasa)}{r.variacion_tasa_puntos !== null && ` (${r.variacion_tasa_puntos > 0 ? '+' : r.variacion_tasa_puntos < 0 ? '−' : ''}${Math.abs(r.variacion_tasa_puntos).toLocaleString('es-CO', { minimumFractionDigits: 1 })} puntos)`}</span>
        </p>
      )}
      </ResumenCompacto>
    </div>
  )
}

export function TablaDevoluciones({ datos, filtrado, onLimpiar }: { datos: InformeDevoluciones; filtrado: boolean; onLimpiar: () => void }) {
  const t = datos.totales
  return (
    <table className="tabla-devoluciones">
      <thead>
        <tr>
          <th>Fecha</th><th>Venta N.º</th><th>Fecha de la venta</th><th className="cifra">Días</th><th>Cliente</th><th>Referencia</th><th>Proveedor</th>
          <th className="cifra">Cantidad</th><th className="cifra">Valor (con IVA)</th><th>Pago</th><th>Motivo</th><th>Registrado por</th>
        </tr>
      </thead>
      <tbody>
        {datos.data.map((f: FilaDevolucion) => (
          <tr key={`${f.reverso_id}-${f.referencia?.id ?? 'valor'}-${f.valor}`}>
            <td>{fechaCorta(f.fecha)}</td>
            <td>#{f.venta_id}</td>
            <td>{fechaCorta(f.fecha_venta)}</td>
            <td className="cifra">{f.dias}</td>
            <td>{f.cliente ?? 'Contado'}</td>
            <td>
              {f.referencia
                ? <><strong>{f.referencia.codigo}</strong><small className="bloque">{f.referencia.descripcion}{f.referencia.calidad ? ` · ${NOMBRE_CALIDAD[f.referencia.calidad]}` : ''}</small></>
                : <span className="suave">Venta a crédito por valor (anulada)</span>}
            </td>
            <td>{f.proveedor ?? '—'}</td>
            <td className="cifra">{f.referencia ? f.cantidad : '—'}</td>
            <td className="cifra">{pesos(f.valor)}</td>
            <td><span className={`chip pago-${f.forma_pago}`}>{NOMBRE_PAGO[f.forma_pago]}</span></td>
            <td>{f.motivo}</td>
            <td>{f.usuario ?? '—'}</td>
          </tr>
        ))}
        {datos.data.length === 0 && (
          <tr><td colSpan={12} className="vacio"><VacioFiltros hayFiltros={filtrado} sinFiltros="No hay devoluciones en este período" onLimpiar={onLimpiar} /></td></tr>
        )}
        {datos.data.length > 0 && (
          <tr className="fila-total">
            <td colSpan={7}>{filtrado ? 'Total de lo filtrado' : 'Total del período'} · {t.devoluciones} {t.devoluciones === 1 ? 'devolución' : 'devoluciones'}</td>
            <td className="cifra">{t.unidades.toLocaleString('es-CO')}</td>
            <td className="cifra">{pesos(t.valor)}</td>
            <td colSpan={3} />
          </tr>
        )}
      </tbody>
    </table>
  )
}

/** Bloque de análisis: título, gráfico y la misma tabla de datos plegable del Comparativo (botón estándar, no un enlace). */
function BloqueAnalisis({ titulo, ayuda, children, tabla }: { titulo: string; ayuda?: string; children: ReactNode; tabla: { cabeza: string[]; filas: string[][] } }) {
  const id = useId()
  const [visible, setVisible] = useState(false)
  const idTabla = `${id}-tabla`
  return (
    <section className="panel comp-bloque" aria-labelledby={id}>
      <div className="comp-bloque-cabeza"><h2 id={id}>{titulo}</h2></div>
      {ayuda && <p className="ayuda">{ayuda}</p>}
      <div className="comp-contenido">{children}</div>
      <div className="comp-tabla-accion">
        <BotonFila
          variante="tabla"
          etiqueta={visible ? 'Ocultar tabla' : 'Ver datos en tabla'}
          descripcion={`${visible ? 'Ocultar' : 'Ver'} la tabla de datos de ${titulo}`}
          expandido={visible}
          controla={idTabla}
          onClick={() => setVisible((v) => !v)}
        />
      </div>
      <div className="comp-tabla" id={idTabla} hidden={!visible} role="region" aria-label={`Datos de ${titulo}`} tabIndex={0}>
        <table>
          <caption className="solo-lector">{titulo}: datos del gráfico</caption>
          <thead><tr>{tabla.cabeza.map((c) => <th key={c} scope="col">{c}</th>)}</tr></thead>
          <tbody>{tabla.filas.map((f, i) => <tr key={i}>{f.map((c, j) => (j === 0 ? <th key={j} scope="row">{c}</th> : <td key={j} className="col-numero">{c}</td>))}</tr>)}</tbody>
        </table>
      </div>
    </section>
  )
}

const barra = (id: string | number, etiqueta: string, valor: string, texto: string, detalle?: string): FilaBarra => ({ id, etiqueta, valor: Number(valor), texto, detalle })

/** Barras por grupo con su tasa respecto a lo vendido del mismo grupo (proveedor, calidad, categoría). */
function BloqueGrupo({ titulo, ayuda, grupos, nombre }: { titulo: string; ayuda: string; grupos: GrupoDevolucion[]; nombre: (g: GrupoDevolucion) => string }) {
  return (
    <BloqueAnalisis
      titulo={titulo}
      ayuda={ayuda}
      tabla={{ cabeza: ['', 'Unidades', 'Devuelto', 'Vendido', 'Tasa'], filas: grupos.map((g) => [nombre(g), String(g.unidades), pesos(g.valor), pesos(g.vendido), porcentaje(g.tasa)]) }}
    >
      <BarrasHorizontales
        resumen={`${titulo}: valor devuelto y tasa`}
        vacio="Sin devoluciones en este período."
        filas={grupos.map((g) => barra(g.clave, nombre(g), g.valor, `${pesos(g.valor)} · ${porcentaje(g.tasa)}`, `${unidades(g.unidades)} · vendido ${pesos(g.vendido)}`))}
      />
    </BloqueAnalisis>
  )
}

export function AnalisisDevoluciones({ bloques: b }: { bloques: BloquesDevoluciones }) {
  const vacio = b.por_motivo.length === 0
  return (
    <div className="comp-bloques devoluciones-bloques">
      {vacio && <p className="vacio">No hay devoluciones en este período: los análisis aparecen cuando las hay.</p>}
      <BloqueAnalisis
        titulo="Devoluciones por motivo"
        tabla={{ cabeza: ['Motivo', 'Devoluciones', 'Unidades', 'Valor'], filas: b.por_motivo.map((m) => [m.motivo, String(m.devoluciones), String(m.unidades), pesos(m.valor)]) }}
      >
        <BarrasHorizontales
          resumen="Valor devuelto por motivo"
          vacio="Sin devoluciones en este período."
          filas={b.por_motivo.map((m) => barra(m.motivo, m.motivo, m.valor, pesos(m.valor), `${m.devoluciones} ${m.devoluciones === 1 ? 'devolución' : 'devoluciones'}`))}
        />
      </BloqueAnalisis>

      <BloqueAnalisis
        titulo="Referencias más devueltas"
        ayuda="Las 5 con más unidades devueltas y el resto en «Otros»."
        tabla={{ cabeza: ['Referencia', 'Unidades', 'Valor'], filas: b.referencias.map((r) => [`${r.codigo} · ${r.descripcion}`, String(r.unidades), pesos(r.valor)]) }}
      >
        <BarrasHorizontales
          resumen="Unidades devueltas por referencia"
          vacio="Sin devoluciones en este período."
          filas={b.referencias.map((r) => ({ id: r.codigo, etiqueta: r.codigo, detalle: r.descripcion, valor: r.unidades, texto: `${unidades(r.unidades)} · ${pesos(r.valor)}` }))}
        />
      </BloqueAnalisis>

      <BloqueGrupo titulo="Por proveedor" ayuda="Tasa = devuelto de ese proveedor ÷ vendido de ese proveedor en el período." grupos={b.por_proveedor} nombre={(g) => g.nombre} />
      <BloqueGrupo titulo="Por calidad" ayuda="Fino contra genérico, con su tasa sobre lo vendido de esa calidad." grupos={b.por_calidad} nombre={(g) => NOMBRE_CALIDAD[String(g.clave)] ?? g.nombre} />
      <BloqueGrupo titulo="Por categoría" ayuda="Tasa sobre lo vendido de la categoría." grupos={b.por_categoria} nombre={(g) => g.nombre} />

      <BloqueAnalisis
        titulo="Evolución de la tasa de devolución"
        ayuda={`Últimos 6 meses. Tiempo promedio entre la venta y la devolución en el período: ${b.dias_promedio === null ? '—' : `${b.dias_promedio.toLocaleString('es-CO', { maximumFractionDigits: 1 })} días`}.`}
        tabla={{ cabeza: ['Mes', 'Tasa', 'Devuelto', 'Vendido', 'Días promedio'], filas: b.evolucion.map((m) => [etiquetaMes(m.mes), porcentaje(m.tasa), pesos(m.valor), pesos(m.vendido), m.dias_promedio === null ? '—' : String(m.dias_promedio)]) }}
      >
        <Columnas
          resumen="Tasa de devolución por mes, últimos 6 meses"
          columnas={b.evolucion.map((m) => ({
            etiqueta: etiquetaMes(m.mes),
            valor: m.tasa ?? 0,
            texto: porcentaje(m.tasa),
            detalle: `${etiquetaMes(m.mes)}: tasa ${porcentaje(m.tasa)}, devuelto ${pesos(m.valor)} de ${pesos(m.vendido)} vendido`,
          }))}
        />
      </BloqueAnalisis>

      <BloqueAnalisis
        titulo="Devoluciones por mostrador"
        ayuda="Solo conteo y valor de lo registrado por cada usuario."
        tabla={{ cabeza: ['Usuario', 'Devoluciones', 'Valor'], filas: b.por_usuario.map((u) => [u.usuario, String(u.devoluciones), pesos(u.valor)]) }}
      >
        <BarrasHorizontales
          resumen="Valor devuelto por usuario"
          vacio="Sin devoluciones en este período."
          filas={b.por_usuario.map((u) => barra(u.usuario, u.usuario, u.valor, pesos(u.valor), `${u.devoluciones} ${u.devoluciones === 1 ? 'devolución' : 'devoluciones'}`))}
        />
      </BloqueAnalisis>

      {b.sin_atribuir.devoluciones > 0 && (
        <p className="ayuda">Anulaciones de ventas a crédito por valor (sin referencia): {b.sin_atribuir.devoluciones} por {pesos(b.sin_atribuir.valor)}. Cuentan en el total, el motivo y el usuario, pero no en referencia, proveedor, calidad ni categoría.</p>
      )}
    </div>
  )
}
